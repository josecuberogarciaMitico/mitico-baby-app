-- 04/12/2026 (Jose): las respuestas automáticas de WhatsApp esperan 4 minutos
-- (antes 40 s), más natural. Ya no esperan dentro del webhook (el plan gratis
-- corta a los 150 s): un cron cada minuto llama a mitico-whatsapp-webhook con el
-- secreto interno, solo si están encendidas y hay mensajes de familias de los
-- últimos 20 minutos.
-- whatsapp_auto_decisiones: cada decisión una sola vez por mensaje
-- (mensaje_ycloud_id único), para no contestar dos veces si dos vueltas del cron
-- coinciden. respuesta null = no contestó (se lo dejó a Jose).
-- Nuevo caso «llegamos tarde» (atasco, 10 minutos tarde...) con su texto fijo.
-- Igual que las otras tablas de WhatsApp: RLS activa, sin políticas y sin permisos
-- para anon/authenticated. Solo las Edge Functions (service_role).

alter table public.whatsapp_auto_config add column if not exists texto_tarde text not null
  default 'No os preocupéis familia, os espero yo en la entrada.'
  check (char_length(texto_tarde) between 1 and 600);

create table if not exists public.whatsapp_auto_decisiones (
  id uuid primary key default gen_random_uuid(),
  telefono text not null,
  mensaje_ycloud_id text not null unique,
  mensaje text not null check (char_length(mensaje) <= 2000),
  respuesta text check (respuesta is null or char_length(respuesta) <= 700),
  enviado boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_auto_decisiones_telefono_idx on public.whatsapp_auto_decisiones (telefono, created_at desc);

alter table public.whatsapp_auto_decisiones enable row level security;
revoke all on table public.whatsapp_auto_decisiones from anon, authenticated;

select cron.unschedule('whatsapp_auto_tick') where exists (select 1 from cron.job where jobname = 'whatsapp_auto_tick');
select cron.schedule(
  'whatsapp_auto_tick',
  '* * * * *',
  $cron$
    select net.http_post(
      url := 'https://natxwawulodkoauqkwqz.supabase.co/functions/v1/mitico-whatsapp-webhook',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-mitico-cron-secret', (select valor from public.push_internal_config_app where clave = 'report_reminder_cron_secret')
      ),
      body := '{"action":"auto_tick"}'::jsonb,
      timeout_milliseconds := 60000
    )
    where exists (select 1 from public.whatsapp_auto_config where activo)
      and exists (
        select 1 from public.whatsapp_mensajes
        where direccion = 'entrante' and origen = 'familia'
          and enviado_at between now() - interval '20 minutes' and now() - interval '4 minutes'
      );
  $cron$
);
