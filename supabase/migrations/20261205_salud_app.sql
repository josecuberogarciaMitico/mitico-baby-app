-- 05/12/2026 (Jose): panel «Salud de la app» (punto 6 de la auditoría app 271).
-- Deshacer: 20261205_salud_app_rollback.sql

create table if not exists public.salud_copias_app (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  estado text not null check (estado in ('ok', 'fallo')),
  tamano_bytes bigint check (tamano_bytes is null or tamano_bytes >= 0),
  detalle text check (detalle is null or char_length(detalle) <= 500),
  origen text not null default 'github_actions'
);
create index if not exists salud_copias_app_created_idx on public.salud_copias_app (created_at desc);
alter table public.salud_copias_app enable row level security;
revoke all on table public.salud_copias_app from anon, authenticated;
comment on table public.salud_copias_app is
  'Registro de copias de seguridad nocturnas (una fila por intento). La escribe el workflow de copia; la lee obtener_salud_app().';

create table if not exists public.salud_eventos_app (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  origen text not null check (char_length(origen) <= 80),
  tipo text not null check (char_length(tipo) <= 40),
  detalle text check (detalle is null or char_length(detalle) <= 500)
);
create index if not exists salud_eventos_app_created_idx on public.salud_eventos_app (created_at desc);
alter table public.salud_eventos_app enable row level security;
revoke all on table public.salud_eventos_app from anon, authenticated;
comment on table public.salud_eventos_app is
  'Eventos técnicos para el panel Salud de la app (p. ej. ia_fallo / ia_respaldo). Sin datos de familias ni claves. Escribe service_role.';

create or replace function public.obtener_salud_app()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb := '{}'::jsonb;
begin
  if not public.es_coordinador_jefe_app() then
    raise exception 'Acceso restringido a coordinador jefe.' using errcode = '42501';
  end if;

  v := v || jsonb_build_object('generado_at', now());

  v := v || jsonb_build_object('copias', jsonb_build_object(
    'ultima_ok', (select max(created_at) from public.salud_copias_app where estado = 'ok'),
    'ultimas', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.created_at desc)
      from (select created_at, estado, tamano_bytes, detalle
            from public.salud_copias_app order by created_at desc limit 5) c
    ), '[]'::jsonb)
  ));

  v := v || jsonb_build_object('tareas', coalesce((
    select jsonb_agg(jsonb_build_object(
      'nombre', j.jobname,
      'cada', j.schedule,
      'activa', j.active,
      'ultima', u.start_time,
      'ultimo_estado', u.status,
      'ejecuciones_24h', (select count(*) from cron.job_run_details d
                          where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'),
      'fallos_24h', (select count(*) from cron.job_run_details d
                     where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'
                       and d.status <> 'succeeded'),
      'fallos_7d', (select count(*) from cron.job_run_details d
                    where d.jobid = j.jobid and d.status <> 'succeeded'),
      'ultimo_fallo', f.start_time,
      'ultimo_fallo_motivo', left(f.return_message, 160)
    ) order by j.jobname)
    from cron.job j
    left join lateral (select d.start_time, d.status from cron.job_run_details d
                       where d.jobid = j.jobid order by d.start_time desc limit 1) u on true
    left join lateral (select d.start_time, d.return_message from cron.job_run_details d
                       where d.jobid = j.jobid and d.status <> 'succeeded'
                       order by d.start_time desc limit 1) f on true
  ), '[]'::jsonb));

  v := v || jsonb_build_object('llamadas', (
    select jsonb_build_object(
      'total', count(*),
      'errores', count(*) filter (where r.timed_out or r.error_msg is not null
                                    or r.status_code is null or r.status_code >= 400),
      'ultimo_error', max(r.created) filter (where r.timed_out or r.error_msg is not null
                                    or r.status_code is null or r.status_code >= 400),
      'desde', min(r.created)
    )
    from net._http_response r
    where r.created > now() - interval '24 hours'
  ));

  v := v || jsonb_build_object('aimharder', jsonb_build_object(
    'peticiones_1h', (select count(*) from aimharder_sync.aimharder_api_requests
                      where requested_at > now() - interval '1 hour'),
    'peticiones_24h', (select count(*) from aimharder_sync.aimharder_api_requests
                       where requested_at > now() - interval '24 hours'),
    'limite_1h', 60,
    'limite_24h', 850,
    'ultima_peticion', (select max(requested_at) from aimharder_sync.aimharder_api_requests),
    'barridos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tipo', b.tipo, 'estado', b.estado, 'ultimo_error', left(b.ultimo_error, 160),
        'terminado', b.finished_at, 'actualizado', b.updated_at) order by b.tipo)
      from aimharder_sync.barrido b
    ), '[]'::jsonb),
    'cola_pendientes', (select count(*) from aimharder_sync.cola),
    'cola_mas_antigua', (select min(solicitado_at) from aimharder_sync.cola)
  ));

  v := v || jsonb_build_object('avisos', jsonb_build_object(
    'push_enviadas', (select count(*) from public.push_notificaciones_log_app
                      where created_at > now() - interval '7 days' and estado = 'enviada'),
    'push_fallidas', (select count(*) from public.push_notificaciones_log_app
                      where created_at > now() - interval '7 days' and estado = 'fallida'),
    'push_sin_movil', (select count(*) from public.push_notificaciones_log_app
                       where created_at > now() - interval '7 days' and estado = 'sin_suscripcion'),
    'push_ultimo_fallo', (select max(created_at) from public.push_notificaciones_log_app
                          where estado = 'fallida' and created_at > now() - interval '7 days'),
    'paco_enviados', (select count(*) from public.paco_avisos
                      where created_at > now() - interval '7 days' and push_estado = 'enviada'),
    'paco_sin_enviar', (select count(*) from public.paco_avisos
                        where created_at > now() - interval '7 days'
                          and (push_estado is distinct from 'enviada' or error is not null)),
    'whatsapp_enviados', (select count(*) from public.whatsapp_mensajes
                          where created_at > now() - interval '7 days' and direccion = 'saliente'),
    'whatsapp_fallidos', (select count(*) from public.whatsapp_mensajes
                          where created_at > now() - interval '7 days' and direccion = 'saliente'
                            and (error is not null or estado = 'failed'))
  ));

  v := v || jsonb_build_object('ia', jsonb_build_object(
    'eventos_24h', (select count(*) from public.salud_eventos_app
                    where created_at > now() - interval '24 hours' and tipo like 'ia\_%'),
    'ultimos', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at desc)
      from (select created_at, origen, tipo, left(detalle, 160) as detalle
            from public.salud_eventos_app where tipo like 'ia\_%'
            order by created_at desc limit 5) e
    ), '[]'::jsonb),
    'alguna_vez', exists (select 1 from public.salud_eventos_app where tipo like 'ia\_%')
  ));

  return v;
end;
$$;

revoke all on function public.obtener_salud_app() from public, anon;
grant execute on function public.obtener_salud_app() to authenticated;
comment on function public.obtener_salud_app() is
  'Resumen de solo lectura para el panel Salud de la app. Solo coordinador jefe.';
