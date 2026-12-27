-- Deshace 20261226b: el cierre vuelve a ser exactamente el de antes (definición en vivo del 26/12,
-- md5 791de5b01d94844d8c6e7a641b6948d2) y se quitan la función y la tabla de resúmenes.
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

-- La biblioteca vuelve a la versión de app 291 (sin resúmenes).
create or replace function public.obtener_biblioteca_informes_alumno_app(p_alumno_id uuid)
returns table (
  id uuid,
  estado text,          -- 'ENVIADO' (hay copia del envío) o 'SIN_COPIA' (solo el texto guardado)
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
    order by 5 desc nulls last;
end;
$$;
revoke all on function public.obtener_biblioteca_informes_alumno_app(uuid) from public, anon;
grant execute on function public.obtener_biblioteca_informes_alumno_app(uuid) to authenticated;

drop function if exists public.guardar_resumenes_temporada_app(uuid);
drop table if exists public.resumen_temporada_alumno;
