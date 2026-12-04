-- 04/12/2026 (Jose): respuestas automáticas de la bandeja WhatsApp, solo para lo
-- repetitivo de familias con ficha: avisos de que el niño no viene y «gracias/ok».
--   · whatsapp_auto_config: una sola fila con el interruptor y los textos fijos de
--     Jose. La IA solo clasifica el mensaje; nunca escribe el texto.
--   · whatsapp_mensajes.origen admite 'auto' (lo que sale solo).
-- Empieza APAGADO: Jose lo enciende desde la bandeja.
-- Igual que las otras tablas de WhatsApp: RLS activa, sin políticas y sin permisos
-- para anon/authenticated. Solo las Edge Functions (service_role).

create table if not exists public.whatsapp_auto_config (
  id smallint primary key default 1 check (id = 1),
  activo boolean not null default false,
  texto_enfermo text not null default '¡Gracias por avisar! Que se mejore pronto {nino} 💪' check (char_length(texto_enfermo) between 1 and 600),
  texto_ausencia text not null default '¡Gracias por avisar! Lo tenemos en cuenta 😊' check (char_length(texto_ausencia) between 1 and 600),
  texto_gracias text not null default '¡A vosotros! 😊' check (char_length(texto_gracias) between 1 and 600),
  updated_at timestamptz not null default now()
);

insert into public.whatsapp_auto_config (id) values (1) on conflict (id) do nothing;

alter table public.whatsapp_auto_config enable row level security;
revoke all on table public.whatsapp_auto_config from anon, authenticated;

alter table public.whatsapp_mensajes drop constraint if exists whatsapp_mensajes_origen_check;
alter table public.whatsapp_mensajes add constraint whatsapp_mensajes_origen_check check (origen in ('familia', 'movil', 'app', 'auto'));
