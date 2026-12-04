-- 04/12/2026 (Jose): marcas que Jose pone a mano a cada chat de la bandeja WhatsApp.
--   · tipo_manual: mover el chat a Familias / Entrenadores / Otros (null = automático
--     según el teléfono de las fichas).
--   · fijado: arriba del todo.
--   · archivado_at: archivado; si la persona vuelve a escribir después, reaparece.
--   · no_leido: «Marcar como no leído» (se quita al abrir el chat).
--   · nombre: nombre con el que Jose guarda el chat (como un contacto).
-- Igual que las otras tablas de WhatsApp: RLS activa, sin políticas y sin permisos
-- para anon/authenticated. Solo la Edge Function mitico-whatsapp (service_role).

create table if not exists public.whatsapp_chats_ajustes (
  telefono text primary key,
  tipo_manual text check (tipo_manual in ('familia', 'entrenador', 'otro')),
  fijado boolean not null default false,
  archivado_at timestamptz,
  no_leido boolean not null default false,
  nombre text check (nombre is null or char_length(nombre) <= 80),
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_chats_ajustes enable row level security;
revoke all on table public.whatsapp_chats_ajustes from anon, authenticated;
