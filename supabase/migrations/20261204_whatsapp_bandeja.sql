-- 04/12/2026 (Jose): bandeja de WhatsApp de familias dentro de la app.
--   · El número de la empresa (WhatsApp Business) está conectado a YCloud
--     (coexistencia: el móvil sigue funcionando igual).
--   · YCloud avisa a la Edge Function mitico-whatsapp-webhook de cada mensaje:
--     los que escriben las familias, los que Jose contesta desde el móvil y los
--     estados (entregado, leído...). Se guardan aquí.
--   · La app solo lee y envía a través de la Edge Function mitico-whatsapp
--     (solo coordinador_jefe). Nada se envía solo: siempre al pulsar «Enviar».
-- Sin políticas a propósito: con RLS activa y sin políticas, nadie puede leer ni
-- escribir con la clave pública; solo las Edge Functions (service_role).

create table if not exists public.whatsapp_mensajes (
  id uuid primary key default gen_random_uuid(),
  -- Id de YCloud (para casar los cambios de estado) y wamid de WhatsApp.
  ycloud_id text unique,
  wamid text unique,
  -- Teléfono de la familia, solo dígitos con prefijo (34600111222).
  telefono text not null,
  -- Nombre que la familia tiene puesto en su WhatsApp (puede venir vacío).
  nombre_perfil text,
  -- entrante = lo escribe la familia · saliente = lo manda Mítico.
  direccion text not null check (direccion in ('entrante', 'saliente')),
  -- familia · movil (Jose desde WhatsApp Business) · app (desde la bandeja).
  origen text not null check (origen in ('familia', 'movil', 'app')),
  tipo text not null default 'text',
  texto text,
  estado text,
  error text,
  enviado_por uuid,
  enviado_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_mensajes_telefono_idx on public.whatsapp_mensajes (telefono, enviado_at desc);
create index if not exists whatsapp_mensajes_enviado_idx on public.whatsapp_mensajes (enviado_at desc);

-- Cuándo leyó Jose por última vez cada chat (para marcar «sin leer»).
create table if not exists public.whatsapp_chats_leidos (
  telefono text primary key,
  leido_at timestamptz not null default now()
);

alter table public.whatsapp_mensajes enable row level security;
alter table public.whatsapp_chats_leidos enable row level security;
revoke all on table public.whatsapp_mensajes from anon, authenticated;
revoke all on table public.whatsapp_chats_leidos from anon, authenticated;
