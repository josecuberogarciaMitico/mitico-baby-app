-- 26/12/2026 (Jose): «al final de temporada guarda un resumen para cargar en la siguiente y
-- mantener esa continuidad, sobre todo de Ocio». El cierre de temporada borra los reportes y
-- los alumnos de intensivos; antes de borrarlos se guarda por alumno y curso un resumen pequeño:
-- nivel con el que empezó y terminó, habilidades conseguidas y en progreso (con la última nota
-- del entrenador) y el último reto que recibió la familia. La IA lo lee en la temporada siguiente.
-- Regla de «conseguida» = la de la app: «Lo consigue» las 2 últimas veces, en días distintos,
-- en su nivel final. Solo coordinación (RPC); RLS sin políticas.

create table if not exists public.resumen_temporada_alumno (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  modalidad text not null check (modalidad in ('OCIO', 'BABY', 'INTENSIVOS')),
  resumen jsonb not null,
  created_at timestamptz not null default now(),
  unique (alumno_id, temporada_id, modalidad)
);
alter table public.resumen_temporada_alumno enable row level security;
revoke all on table public.resumen_temporada_alumno from anon, authenticated;

create or replace function public.guardar_resumenes_temporada_app(p_temporada_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer := 0;
begin
  if not public.es_coordinador_jefe_app() then
    raise exception 'No tienes permiso para guardar los resúmenes de temporada.';
  end if;
  if p_temporada_id is null then
    raise exception 'Falta la temporada.';
  end if;

  with r as (
    select r.alumno_id, m.codigo as modalidad, r.fecha, n.codigo as nivel, r.evaluacion_tecnica, r.notas_habilidades, r.created_at
      from public.reportes r
      join public.modalidades m on m.id = r.modalidad_id
      left join public.niveles n on n.id = r.nivel_id
     where m.codigo in ('OCIO', 'BABY', 'INTENSIVOS')
  ), por as (
    select alumno_id, modalidad, count(*) as n_reportes, min(fecha) as desde, max(fecha) as hasta,
           (array_agg(nivel order by fecha, created_at) filter (where nivel is not null))[1] as nivel_inicio,
           (array_agg(nivel order by fecha desc, created_at desc) filter (where nivel is not null))[1] as nivel_final
      from r group by 1, 2
  ), val as (
    select distinct on (r.alumno_id, r.modalidad, e.key, r.fecha)
           r.alumno_id, r.modalidad, e.key as hab, r.fecha, e.value #>> '{}' as v,
           nullif(trim(r.notas_habilidades ->> e.key), '') as nota
      from r
      join por p on p.alumno_id = r.alumno_id and p.modalidad = r.modalidad and r.nivel = p.nivel_final
      cross join lateral jsonb_each(coalesce(r.evaluacion_tecnica, '{}'::jsonb)) e
     where e.value #>> '{}' in ('Necesita mejorar', 'En desarrollo', 'Correcto', 'Consolidado')
     order by r.alumno_id, r.modalidad, e.key, r.fecha, r.created_at desc
  ), hab as (
    select alumno_id, modalidad, hab,
           (array_agg(v order by fecha desc))[1:2] as ult,
           (array_agg(nota order by fecha desc) filter (where nota is not null))[1] as nota
      from val group by 1, 2, 3
  ), reto as (
    select distinct on (v.alumno_id, case when v.origen = 'INTENSIVO' then 'INTENSIVOS' else coalesce(i.modalidad, 'OCIO') end)
           v.alumno_id,
           case when v.origen = 'INTENSIVO' then 'INTENSIVOS' else coalesce(i.modalidad, 'OCIO') end as modalidad,
           coalesce(v.informe -> 'reto', i.mensaje -> 'reto') as reto
      from public.informes_familia_enviados v
      left join public.informes_familia_temporada i on i.id = v.informe_temporada_id
     where i.temporada_id = p_temporada_id
        or (v.origen = 'INTENSIVO' and v.enviado_at >= (select t.fecha_inicio from public.temporadas t where t.id = p_temporada_id))
     order by 1, 2, v.enviado_at desc
  )
  insert into public.resumen_temporada_alumno (alumno_id, temporada_id, modalidad, resumen)
  select p.alumno_id, p_temporada_id, p.modalidad,
         jsonb_strip_nulls(jsonb_build_object(
           'nivel_inicio', p.nivel_inicio,
           'nivel_final', p.nivel_final,
           'reportes', p.n_reportes,
           'desde', p.desde,
           'hasta', p.hasta,
           'conseguidas', coalesce((select jsonb_agg(h.hab order by h.hab) from hab h
                                     where h.alumno_id = p.alumno_id and h.modalidad = p.modalidad
                                       and h.ult = array['Consolidado', 'Consolidado']), '[]'::jsonb),
           'en_progreso', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('habilidad', h.hab, 'ultima', h.ult[1], 'nota', h.nota)) order by h.hab)
                                     from hab h
                                    where h.alumno_id = p.alumno_id and h.modalidad = p.modalidad
                                      and h.ult is distinct from array['Consolidado', 'Consolidado']), '[]'::jsonb),
           'ultimo_reto', (select t.reto from reto t where t.alumno_id = p.alumno_id and t.modalidad = p.modalidad)
         ))
    from por p
    join public.alumnos a on a.id = p.alumno_id
  on conflict (alumno_id, temporada_id, modalidad) do update
     set resumen = excluded.resumen, created_at = now();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.guardar_resumenes_temporada_app(uuid) from public, anon;
grant execute on function public.guardar_resumenes_temporada_app(uuid) to authenticated;

-- El cierre guarda los resúmenes justo antes de borrar (misma función de siempre + 1 línea).
CREATE OR REPLACE FUNCTION public.cerrar_temporada_seguro_v2_app(p_confirmacion text)
 RETURNS TABLE(temporada_cerrada text, alumnos_conservados integer, alumnos_eliminados integer, filas_operativas_eliminadas integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_temporada text;
  v_temporada_id uuid;
  v_total bigint := 0;
  v_activos bigint := 0;
begin
  if not public.es_coordinador_jefe_app() then
    raise exception 'No tienes permiso para cerrar la temporada.';
  end if;

  select t.id, t.nombre
    into v_temporada_id, v_temporada
  from public.temporadas t
  where t.activa = true
  order by t.created_at desc
  limit 1;

  if v_temporada is null then
    raise exception 'No hay una temporada activa que cerrar.';
  end if;

  select
    count(*),
    count(*) filter (where c.activo_temporada)
  into v_total, v_activos
  from public.obtener_cierre_temporada_alumnos_app() c;

  if v_total = 0 then
    raise exception
      'Cierre bloqueado: la temporada % no tiene alumnos. Si estás arrancando temporada, no debes cerrarla; activa la temporada y carga la semilla.',
      v_temporada;
  end if;

  if v_activos = 0 then
    raise exception
      'Cierre bloqueado por seguridad: hay % alumnos pero ninguno tiene asistencia o reporte en %. Esto parece una temporada recién iniciada o una semilla recién cargada. No la cierres.',
      v_total, v_temporada;
  end if;

  perform public.guardar_snapshot_analisis_temporada_app(v_temporada_id);
  -- 26/12/2026 (Jose): resumen por alumno para la temporada siguiente.
  perform public.guardar_resumenes_temporada_app(v_temporada_id);

  update public.alumnos a
  set semilla_temporada_origen = coalesce(
    nullif(trim(a.semilla_temporada_origen), ''),
    v_temporada
  )
  where exists (
    select 1
    from public.obtener_cierre_temporada_alumnos_app() c
    where c.alumno_id = a.id
      and c.conservar_siguiente
  );

  return query
  select *
  from public.cerrar_temporada_definitivo_app(p_confirmacion);
end;
$function$;

-- La biblioteca de la ficha muestra también los resúmenes de temporadas cerradas.
create or replace function public.obtener_biblioteca_informes_alumno_app(p_alumno_id uuid)
returns table (
  id uuid,
  estado text,          -- 'ENVIADO', 'SIN_COPIA' (solo el texto guardado) o 'RESUMEN' (temporada cerrada)
  origen text,          -- 'TEMPORADA' o 'INTENSIVO'
  titulo text,
  fecha timestamptz,
  texto text,
  texto_exacto boolean,
  tiene_pdf boolean,
  informe jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso.';
  end if;
  return query
    select v.id, 'ENVIADO'::text, v.origen, v.titulo, v.enviado_at, v.texto, v.texto_exacto,
           v.pdf_ruta is not null, v.informe
      from public.informes_familia_enviados v
     where v.alumno_id = p_alumno_id
    union all
    select i.id, 'SIN_COPIA'::text, 'TEMPORADA'::text,
           (case when i.modalidad = 'BABY' then 'Mítico Baby' else 'Mítico Ocio' end) || ' · ' || initcap(lower(i.tipo)) || coalesce(' ' || t.nombre, ''),
           i.updated_at, i.texto, false, false, null::jsonb
      from public.informes_familia_temporada i
      left join public.temporadas t on t.id = i.temporada_id
     where i.alumno_id = p_alumno_id and i.aprobado and i.texto is not null
       and not exists (select 1 from public.informes_familia_enviados v where v.informe_temporada_id = i.id)
    union all
    select ia.id, 'SIN_COPIA'::text, 'INTENSIVO'::text, coalesce(n.nombre, 'Intensivo'),
           ia.texto_familia_at, ia.texto_familia, false, false, null::jsonb
      from public.intensivo_alumnos ia
      left join public.intensivos n on n.id = ia.intensivo_id
     where ia.alumno_id = p_alumno_id and ia.texto_familia is not null
       and ia.mensaje_familia like '%"aprobado":true%'
       and not exists (select 1 from public.informes_familia_enviados v where v.intensivo_alumno_id = ia.id)
    union all
    -- 26/12 (2): resumen de cada temporada cerrada (estado 'RESUMEN'; el resumen va en «informe»).
    select r.id, 'RESUMEN'::text, (case when r.modalidad = 'INTENSIVOS' then 'INTENSIVO' else 'TEMPORADA' end)::text,
           'Resumen de ' || (case r.modalidad when 'BABY' then 'Mítico Baby' when 'INTENSIVOS' then 'intensivos' else 'Mítico Ocio' end)
             || coalesce(' · temporada ' || t.nombre, ''),
           r.created_at, null::text, true, false, r.resumen
      from public.resumen_temporada_alumno r
      left join public.temporadas t on t.id = r.temporada_id
     where r.alumno_id = p_alumno_id
    order by 5 desc nulls last;
end;
$$;
revoke all on function public.obtener_biblioteca_informes_alumno_app(uuid) from public, anon;
grant execute on function public.obtener_biblioteca_informes_alumno_app(uuid) to authenticated;
