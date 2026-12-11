-- 11/12/2026 (Jose): quitar la copia de seguridad semanal antigua (botón de
-- Temporadas que descargaba/restauraba un JSON). La sustituye la copia nocturna
-- automática y cifrada (.github/workflows/copia-seguridad-nocturna.yml).
--
-- Borra solo las 6 funciones de ese sistema. Ninguna otra función, tarea
-- automática ni Edge Function las usa, y la app deja de llamarlas en esta misma
-- versión. No borra ninguna tabla ni ningún dato.
-- Deshacer: supabase/rollback/20261211_quitar_copia_semanal_antigua_rollback.sql

drop function if exists public.restaurar_backup_operativa_v2_app(jsonb, text);
drop function if exists public.restaurar_filas_jsonb_operativa_v2_app(regclass, jsonb);
drop function if exists public.validar_backup_operativa_v2_app(jsonb);
drop function if exists public.obtener_backup_operativa_v2_app(date);
drop function if exists public.restaurar_backup_semanal_app(jsonb, text);
drop function if exists public.obtener_backup_semanal_app(date);
