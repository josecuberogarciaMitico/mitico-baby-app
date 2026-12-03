-- 03/12/2026 (Jose): informes para familias de Ocio (Navidad y final de temporada)
-- y de Baby (solo si la familia lo pide), con el mismo sistema que los Intensivos.
--   · Se guarda el texto revisado de cada informe: alumno + temporada + tipo.
--   · El de final de temporada «recuerda» el de Navidad (la IA lo lee para no repetir).
--   · Esta tabla NO la borra el cierre de temporada (que sí borra los reportes).
--   · Los PDF de estos informes se guardan hasta que acaba la temporada (fecha_fin).
-- Solo coordinación, siempre a través de las funciones de abajo (RLS sin políticas).

create table if not exists public.informes_familia_temporada (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  modalidad text not null check (modalidad in ('OCIO', 'BABY')),
  tipo text not null check (tipo in ('NAVIDAD', 'FINAL', 'PUNTUAL')),
  texto text,
  mensaje jsonb not null default '{}'::jsonb,
  aprobado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (alumno_id, temporada_id, tipo)
);

alter table public.informes_familia_temporada enable row level security;
revoke all on table public.informes_familia_temporada from anon, authenticated;

-- Enlaces cortos: ahora también de estos informes.
alter table public.informes_familia_enlaces
  add column if not exists informe_temporada_id uuid references public.informes_familia_temporada(id) on delete cascade;

create or replace function public.obtener_informes_familia_temporada_app(
  p_temporada_id uuid,
  p_alumno_id uuid default null
)
returns table (
  id uuid,
  alumno_id uuid,
  temporada_id uuid,
  modalidad text,
  tipo text,
  texto text,
  mensaje jsonb,
  aprobado boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso.';
  end if;
  return query
    select i.id, i.alumno_id, i.temporada_id, i.modalidad, i.tipo, i.texto, i.mensaje, i.aprobado, i.updated_at
      from public.informes_familia_temporada i
     where i.temporada_id = p_temporada_id
       and (p_alumno_id is null or i.alumno_id = p_alumno_id);
end;
$$;

create or replace function public.guardar_informe_familia_temporada_app(
  p_alumno_id uuid,
  p_temporada_id uuid,
  p_modalidad text,
  p_tipo text,
  p_texto text,
  p_mensaje jsonb,
  p_aprobado boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso.';
  end if;
  insert into public.informes_familia_temporada as i
         (alumno_id, temporada_id, modalidad, tipo, texto, mensaje, aprobado)
  values (p_alumno_id, p_temporada_id, upper(p_modalidad), upper(p_tipo),
          nullif(trim(coalesce(p_texto, '')), ''), coalesce(p_mensaje, '{}'::jsonb), coalesce(p_aprobado, false))
  on conflict (alumno_id, temporada_id, tipo) do update
     set modalidad = excluded.modalidad,
         texto = excluded.texto,
         mensaje = excluded.mensaje,
         aprobado = excluded.aprobado,
         updated_at = now()
  returning i.id into v_id;
  return v_id;
end;
$$;

revoke all on function public.obtener_informes_familia_temporada_app(uuid, uuid) from public, anon;
revoke all on function public.guardar_informe_familia_temporada_app(uuid, uuid, text, text, text, jsonb, boolean) from public, anon;
grant execute on function public.obtener_informes_familia_temporada_app(uuid, uuid) to authenticated;
grant execute on function public.guardar_informe_familia_temporada_app(uuid, uuid, text, text, text, jsonb, boolean) to authenticated;
