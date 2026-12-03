-- 03/12/2026 (Jose): los PDF de los informes para familias no se guardan para siempre.
--   · Cuando la familia abre su enlace por primera vez, el PDF caduca 7 días después.
--   · Si nunca lo abre, caduca a los 30 días de enviarlo.
--   · Una vez al día (04:17) la función mitico-evaluacion-familia («limpiar») borra
--     del almacén los PDF caducados y sus enlaces.
-- En la app se quedan el nivel final y el texto del informe (unos pocos KB).

alter table public.informes_familia_enlaces add column if not exists abierto_at timestamptz;

-- PDF antiguos sin enlace corto (enviados antes de la app 250) con más de 30 días.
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
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 500));
$$;
revoke all on function public.informes_familia_pdf_huerfanos(int) from public, anon, authenticated;

select cron.schedule(
  'informes_familia_limpiar',
  '17 4 * * *',
  $$
  select net.http_post(
    url := 'https://natxwawulodkoauqkwqz.supabase.co/functions/v1/mitico-evaluacion-familia',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-mitico-cron-secret', (select valor from public.push_internal_config_app where clave = 'report_reminder_cron_secret')
    ),
    body := '{"action":"limpiar"}'::jsonb
  );
  $$
);
