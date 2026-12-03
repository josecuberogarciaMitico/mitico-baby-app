select cron.unschedule('informes_familia_limpiar');
drop function if exists public.informes_familia_pdf_huerfanos(int);
alter table public.informes_familia_enlaces drop column if exists abierto_at;
