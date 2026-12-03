-- Rollback de 20261203_informes_familia_temporada.sql
drop function if exists public.guardar_informe_familia_temporada_app(uuid, uuid, text, text, text, jsonb, boolean);
drop function if exists public.obtener_informes_familia_temporada_app(uuid, uuid);
alter table public.informes_familia_enlaces drop column if exists informe_temporada_id;
drop table if exists public.informes_familia_temporada;
