-- Deshace 20261204_whatsapp_auto_espera.sql (volver además a desplegar el webhook anterior, que esperaba 40 s).
select cron.unschedule('whatsapp_auto_tick') where exists (select 1 from cron.job where jobname = 'whatsapp_auto_tick');
drop table if exists public.whatsapp_auto_decisiones;
alter table public.whatsapp_auto_config drop column if exists texto_tarde;
