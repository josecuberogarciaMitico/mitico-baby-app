-- 26/12/2026 (Jose): «que Claude tenga en cuenta los informes enviados y que yo pueda consultarlos
-- cuando lo necesite, en el texto original que se envió a las familias, y con posibilidad de volverlo
-- a generar exactamente igual al enviado».
--   · informes_familia_enviados: una fila por cada envío (cada PDF con enlace que se genera),
--     con el texto exacto, la foto completa de los datos del PDF y la ruta del PDF original.
--   · Los PDF enviados ya NO se borran (unos 65 KB cada uno). Los enlaces de las familias siguen
--     caducando igual que antes; solo se conserva el archivo para coordinación.
--   · Se rellena con los envíos que todavía existen (PDF en el almacén). El texto solo se marca
--     como exacto si no se cambió después de ese envío.
--   · Biblioteca por alumno (solo coordinación, solo lectura).
-- Solo service_role escribe la tabla (función mitico-evaluacion-familia). RLS sin políticas.

create table if not exists public.informes_familia_enviados (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  origen text not null check (origen in ('TEMPORADA', 'INTENSIVO')),
  informe_temporada_id uuid references public.informes_familia_temporada(id) on delete set null,
  intensivo_alumno_id uuid references public.intensivo_alumnos(id) on delete set null,
  titulo text not null default '',
  enviado_at timestamptz not null default now(),
  texto text,
  texto_exacto boolean not null default false,
  informe jsonb,
  pdf_ruta text,
  enlace_codigo text,
  created_at timestamptz not null default now()
);
create index if not exists informes_familia_enviados_alumno_idx on public.informes_familia_enviados (alumno_id, enviado_at);
create unique index if not exists informes_familia_enviados_ruta_idx on public.informes_familia_enviados (pdf_ruta) where pdf_ruta is not null;

alter table public.informes_familia_enviados enable row level security;
revoke all on table public.informes_familia_enviados from anon, authenticated;

-- Relleno con los envíos que aún tienen su PDF en el almacén.
insert into public.informes_familia_enviados
  (alumno_id, origen, informe_temporada_id, intensivo_alumno_id, titulo, enviado_at, texto, texto_exacto, pdf_ruta, enlace_codigo)
select i.alumno_id, 'TEMPORADA', i.id,
       null,
       (case when i.modalidad = 'BABY' then 'Mítico Baby' else 'Mítico Ocio' end) || ' · ' || initcap(lower(i.tipo)) || coalesce(' ' || t.nombre, ''),
       e.created_at,
       case when i.updated_at <= e.created_at + interval '1 minute' then i.texto end,
       i.updated_at <= e.created_at + interval '1 minute',
       e.ruta, e.codigo
  from public.informes_familia_enlaces e
  join public.informes_familia_temporada i on i.id = e.informe_temporada_id
  left join public.temporadas t on t.id = i.temporada_id
  join storage.objects o on o.bucket_id = 'evaluaciones-familia' and o.name = e.ruta
on conflict do nothing;

insert into public.informes_familia_enviados
  (alumno_id, origen, informe_temporada_id, intensivo_alumno_id, titulo, enviado_at, texto, texto_exacto, pdf_ruta, enlace_codigo)
select ia.alumno_id, 'INTENSIVO', null, ia.id,
       coalesce(n.nombre, 'Intensivo'),
       e.created_at,
       case when ia.texto_familia_at <= e.created_at + interval '1 minute' then ia.texto_familia end,
       coalesce(ia.texto_familia_at <= e.created_at + interval '1 minute', false),
       e.ruta, e.codigo
  from public.informes_familia_enlaces e
  join public.intensivo_alumnos ia on ia.id = e.intensivo_alumno_id
  left join public.intensivos n on n.id = ia.intensivo_id
  join storage.objects o on o.bucket_id = 'evaluaciones-familia' and o.name = e.ruta
on conflict do nothing;

-- La limpieza diaria ya no borra los PDF enviados (archivados).
create or replace function public.informes_familia_pdf_huerfanos(p_limite int default 100)
returns table (ruta text)
language sql
security definer
set search_path = public, storage, pg_temp
as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'evaluaciones-familia'
     and o.created_at < now() - interval '30 days'
     and not exists (select 1 from public.informes_familia_enlaces e where e.ruta = o.name)
     and not exists (select 1 from public.informes_familia_enviados v where v.pdf_ruta = o.name)
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 500));
$$;
revoke all on function public.informes_familia_pdf_huerfanos(int) from public, anon, authenticated;

-- Biblioteca de un alumno: cada envío con su texto exacto y, aparte, los informes aprobados
-- de los que no hay copia del envío (anteriores a esta biblioteca): se marcan como «SIN_COPIA».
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
