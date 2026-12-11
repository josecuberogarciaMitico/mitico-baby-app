-- 11/12/2026 (Jose): gestionar las copias de seguridad desde «Salud de la app».
-- La copia nocturna ahora también se guarda en Google Drive; cada fila del
-- registro guarda el enlace a su archivo y a la carpeta de copias.
--
-- 1) Dos columnas nuevas (opcionales) en salud_copias_app. No cambia ningún dato.
-- 2) obtener_copias_app(): lista de las últimas copias con sus enlaces, solo
--    para el coordinador jefe. Solo lectura.
-- No toca obtener_salud_app().
-- Deshacer: supabase/rollback/20261211_copias_drive_app_rollback.sql

alter table public.salud_copias_app
  add column if not exists enlace text check (enlace is null or (char_length(enlace) <= 500 and enlace ~ '^https://')),
  add column if not exists enlace_carpeta text check (enlace_carpeta is null or (char_length(enlace_carpeta) <= 500 and enlace_carpeta ~ '^https://'));

create or replace function public.obtener_copias_app()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_coordinador_jefe_app() then
    raise exception 'Acceso restringido a coordinador jefe.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'generado_at', now(),
    'carpeta', (select c.enlace_carpeta from public.salud_copias_app c
                where c.enlace_carpeta is not null order by c.created_at desc limit 1),
    'copias', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (select c.created_at, c.estado, c.tamano_bytes, c.detalle, c.enlace
            from public.salud_copias_app c
            order by c.created_at desc
            limit 40) x
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.obtener_copias_app() from public, anon;
grant execute on function public.obtener_copias_app() to authenticated;
