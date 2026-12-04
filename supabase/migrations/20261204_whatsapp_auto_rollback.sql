-- Deshace 20261204_whatsapp_auto.sql. Antes de volver a la restricción antigua,
-- las respuestas automáticas ya enviadas pasan a contar como 'app'.
drop table if exists public.whatsapp_auto_config;
update public.whatsapp_mensajes set origen = 'app' where origen = 'auto';
alter table public.whatsapp_mensajes drop constraint if exists whatsapp_mensajes_origen_check;
alter table public.whatsapp_mensajes add constraint whatsapp_mensajes_origen_check check (origen in ('familia', 'movil', 'app'));
