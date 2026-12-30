-- 29/12/2026 · Lista automática de AimHarder por turno (fase 1). NO APLICAR sin el visto bueno de Jose.
--
-- Problema: para saber quién está en un turno se preguntaba niño a niño
-- (~640 consultas/día) y tardaba horas. AimHarder ya deja leer un turno entero
-- con una sola consulta: GET /calendar/{fecha}/schedules/{id}/bookings.
--
-- Qué hace:
--  1. Lee cada turno de los próximos 7 días: cada 15 min (hoy y 3 días más),
--     cada 30 min el resto, y cada 3 h de noche (22:00-8:00).
--  2. Mete a cada niño con plaza en su sesión Baby u Ocio, sin grupo («Sin colocar»).
--     Baby: crea la sesión si falta. Ocio: solo sesiones ya preparadas (preparar el
--     día las borra y rehace, así que la pantalla de Ocio lee la lista por su cuenta).
--  3. La lista de espera se guarda aparte: no entra en la sesión hasta tener plaza.
--  4. Cancelado sin grupo publicado: sale solo. Con grupo publicado, asistencia o
--     reporte: no se toca; avisa el aviso de cancelados de siempre.
--  5. Cada reserva se aplica UNA vez por sesión: si Jose quita o mueve a un niño,
--     no vuelve a entrar.
--
-- Interruptor: aimharder_sync.config, clave 'lista_automatica':
--   'off'  no hace lecturas por turno (los listados usan los datos guardados)
--   'leer' lee los turnos, pero no toca ninguna sesión   <- así queda al aplicar
--   'on'   lee y además mete/saca niños
-- Para encenderla:
--   update aimharder_sync.config set valor = 'on' where clave = 'lista_automatica';
--
-- Rollback: 20261229_aimharder_lista_por_turno_rollback.sql

begin;

-- Freno: si alguna función que se sustituye ya no es la revisada, no se aplica nada.
do $guard$
declare v record;
begin
  for v in
    select * from (values
      ('aimharder_sync.tick()', '7118814b06787eec15783754a1bfa0a2'),
      ('aimharder_sync.planificar()', '5af9ce59ac9fe6d175b0582e3a30fb92'),
      ('aimharder_sync.asistentes_clase(date,bigint)', '567386d887690fb3efa3447b16ad28b0'),
      ('public.aimharder_asistentes_app(date,bigint)', '45e7c800e899beb44d9e41e09ba06a2f'),
      ('public.cancelados_aimharder_app(date,date)', '6153b4be781bf117561871cd8cbaef93'),
      ('public.repaso_cancelados_aimharder_app(date,date)', '97ea7601a308c5687e7b4347e3592cf2')
    ) t(funcion, huella)
  loop
    if (select md5(prosrc) from pg_proc where oid = to_regprocedure(v.funcion)) is distinct from v.huella then
      raise exception 'La función % ha cambiado desde el 29/12/2026: revisar esta migración antes de aplicarla.', v.funcion;
    end if;
  end loop;
end $guard$;

-- ---------------------------------------------------------------- datos nuevos
alter table aimharder_sync.reservas add column if not exists nombre text;   -- nombre que da la lectura del turno (cliente aún sin ficha en la copia)
alter table aimharder_sync.invitados add column if not exists estado text;  -- confirmed | waiting_list

create table if not exists aimharder_sync.turno_lectura (
  schedule_id bigint not null,
  fecha date not null,
  leido_at timestamptz,
  pending_request_id bigint,
  lanzado_at timestamptz,
  intentos integer not null default 0,
  ultimo_error text,
  primary key (schedule_id, fecha)
);

create table if not exists aimharder_sync.reserva_aplicada (
  sesion_id uuid not null references public.sesiones(id) on delete cascade,
  clave text not null,               -- 'c:<reserva>' cliente · 'g:<reserva>' invitado
  alumno_id uuid references public.alumnos(id) on delete cascade,
  creado_at timestamptz not null default now(),
  primary key (sesion_id, clave)
);

create table if not exists aimharder_sync.cambio_auto (
  id bigint generated always as identity primary key,
  sesion_id uuid not null references public.sesiones(id) on delete cascade,
  alumno_id uuid references public.alumnos(id) on delete set null,
  alumno text not null,
  accion text not null check (accion in ('ENTRA', 'SALE')),
  hecho_at timestamptz not null default now()
);
create index if not exists cambio_auto_sesion_idx on aimharder_sync.cambio_auto (sesion_id);
create index if not exists reserva_aplicada_alumno_idx on aimharder_sync.reserva_aplicada (alumno_id);
create index if not exists cambio_auto_alumno_idx on aimharder_sync.cambio_auto (alumno_id);

alter table aimharder_sync.turno_lectura enable row level security;
alter table aimharder_sync.reserva_aplicada enable row level security;
alter table aimharder_sync.cambio_auto enable row level security;
revoke all on aimharder_sync.turno_lectura, aimharder_sync.reserva_aplicada, aimharder_sync.cambio_auto from public, anon, authenticated, service_role;
grant select on aimharder_sync.turno_lectura, aimharder_sync.reserva_aplicada, aimharder_sync.cambio_auto to service_role;

insert into aimharder_sync.config (clave, valor)
select 'lista_automatica', 'leer'
where not exists (select 1 from aimharder_sync.config where clave = 'lista_automatica');

create or replace function aimharder_sync.lista_automatica_modo()
returns text language sql stable set search_path to 'aimharder_sync', 'pg_temp'
as $function$
  select coalesce((select valor from aimharder_sync.config where clave = 'lista_automatica'), 'off');
$function$;

-- Hora de fin real del turno. AimHarder a veces trae mal la duración (el Baby especial
-- «9:30 a 11:30» viene con 60 min): si el nombre dice otra hora, manda el nombre.
-- Mismo criterio que babyClassHours() en la app.
create or replace function aimharder_sync.hora_fin_turno(p_nombre text, p_hora text, p_min integer)
returns text language plpgsql immutable set search_path to 'aimharder_sync', 'pg_temp'
as $function$
declare m text[]; v_ini int; v_fin int; v_real int; v_dur text := aimharder_sync.hora_fin(p_hora, p_min);
begin
  if p_hora !~ '^\d{1,2}:\d{2}' then return v_dur; end if;
  m := regexp_match(upper(coalesce(p_nombre, '')), '(\d{1,2})(?::(\d{2}))?\s*(?:AL|A|-|–|—)\s*(\d{1,2})(?::(\d{2}))?');
  if m is null then return v_dur; end if;
  v_real := split_part(p_hora, ':', 1)::int * 60 + left(split_part(p_hora, ':', 2), 2)::int;
  v_ini := m[1]::int * 60 + coalesce(m[2], '0')::int;
  v_fin := m[3]::int * 60 + coalesce(m[4], '0')::int;
  if abs(v_ini - v_real) > 5 or v_fin <= v_ini or v_fin >= 1440 then return v_dur; end if;
  if v_dur is not null and abs(v_fin - (split_part(v_dur, ':', 1)::int * 60 + split_part(v_dur, ':', 2)::int)) <= 10 then return v_dur; end if;
  return to_char(make_interval(mins => v_fin), 'HH24:MI');
end $function$;

-- ------------------------------------------------------------- leer los turnos
create or replace function aimharder_sync.turno_pendiente()
returns table (schedule_id bigint, fecha date)
language sql stable set search_path to 'aimharder_sync', 'pg_temp'
as $function$
  with ahora as (select now() at time zone 'Europe/Madrid' l)
  select c.schedule_id, c.fecha
  from aimharder_sync.clases c
  cross join ahora
  left join aimharder_sync.turno_lectura t on t.schedule_id = c.schedule_id and t.fecha = c.fecha
  where c.fecha between ahora.l::date and ahora.l::date + 7
    and not c.cancelada
    and c.hora ~ '^\d{1,2}:\d{2}'
    and aimharder_sync.modalidad_de(c.nombre) is not null
    and c.fecha + c.hora::time > ahora.l - interval '15 minutes'
    and t.pending_request_id is null
    and coalesce(t.leido_at, 'epoch'::timestamptz) < now() - case
          when extract(hour from ahora.l) not between 8 and 21 then interval '3 hours'
          when c.fecha <= ahora.l::date + 3 then interval '15 minutes'
          else interval '30 minutes' end
    -- tras un fallo, espera 5, 10… hasta 30 minutos
    and (coalesce(t.intentos, 0) = 0 or t.lanzado_at < now() - least(t.intentos, 6) * interval '5 minutes')
  order by t.leido_at nulls first, c.fecha, c.hora
  limit 1;
$function$;

-- Devuelve null si no había ningún turno que leer (o no toca): entonces sigue la cola de siempre.
create or replace function aimharder_sync.lanzar_turno()
returns text language plpgsql set search_path to 'aimharder_sync', 'pg_temp'
as $function$
declare t record; v_access text; v_req bigint;
begin
  if aimharder_sync.lista_automatica_modo() not in ('leer', 'on') then return null; end if;
  if exists (select 1 from aimharder_sync.turno_lectura where pending_request_id is not null) then return 'turno en curso'; end if;
  if exists (select 1 from aimharder_sync.barrido where pending_request_id is not null)
     or exists (select 1 from aimharder_sync.cola where pending_request_id is not null)
     or exists (select 1 from aimharder_sync.calendario where pending_request_id is not null) then
    return 'hay una consulta en curso';
  end if;
  select * into t from aimharder_sync.turno_pendiente();
  if not found then return null; end if;
  if not aimharder_sync.presupuesto_urgente_ok() then return 'presupuesto agotado'; end if;
  if not aimharder_sync.mantener_token(true) then return 'esperando token'; end if;
  select access_token into v_access from aimharder_sync.aimharder_api_tokens where id = 1;
  v_req := aimharder_sync.lanzar_get(
    'https://api.aimharder.com/calendar/' || to_char(t.fecha, 'YYYY-MM-DD') || '/schedules/' || t.schedule_id || '/bookings',
    'GET /calendar/{fecha}/schedules/{id}/bookings', v_access);
  insert into aimharder_sync.turno_lectura (schedule_id, fecha, pending_request_id, lanzado_at)
  values (t.schedule_id, t.fecha, v_req, now())
  on conflict (schedule_id, fecha) do update set pending_request_id = excluded.pending_request_id, lanzado_at = now();
  return 'lanzado turno';
end $function$;

create or replace function aimharder_sync.procesar_turno(p_schedule_id bigint, p_fecha date, p_data jsonb)
returns integer language plpgsql set search_path to 'aimharder_sync', 'pg_temp'
as $function$
declare c record; e jsonb; v_n int := 0; v_res timestamp; v_can timestamp;
begin
  -- Una respuesta rara nunca puede parecer «no hay nadie».
  if p_data is null or jsonb_typeof(p_data) <> 'array' then raise exception 'respuesta sin lista de reservas'; end if;
  select * into c from aimharder_sync.clases where schedule_id = p_schedule_id and fecha = p_fecha;
  if not found then raise exception 'turno desconocido'; end if;

  for e in select * from jsonb_array_elements(p_data) loop
    v_res := case when (e->>'booking_date') ~ '^\d{4}-\d{2}-\d{2}' then (e->>'booking_date')::timestamp end;
    v_can := case when (e->>'cancellation_date') ~ '^\d{4}-\d{2}-\d{2}' then (e->>'cancellation_date')::timestamp end;
    if e->>'type' = 'client' and (e->>'client_id') ~ '^\d+$' then
      insert into aimharder_sync.reservas (rvid, cid, dia, hora, class_id, clase, estado, reservada_at, cancelada_at, visto_at, nombre)
      values ((e->>'id')::bigint, (e->>'client_id')::bigint, c.fecha, c.hora, c.class_id, c.nombre, e->>'state', v_res, v_can, now(),
        nullif(regexp_replace(trim(concat_ws(' ', e->>'name', e->>'first_surname', e->>'second_surname')), '\s+', ' ', 'g'), ''))
      on conflict (rvid) do update set dia = excluded.dia, hora = excluded.hora, class_id = excluded.class_id, clase = excluded.clase,
        estado = excluded.estado, reservada_at = excluded.reservada_at, cancelada_at = excluded.cancelada_at, visto_at = now(), nombre = excluded.nombre;
      v_n := v_n + 1;
    elsif e->>'type' = 'guest' and (e->>'guest_id') ~ '^\d+$' then
      -- El nombre partido y el teléfono los pone el repaso de invitados: aquí no se pisan.
      insert into aimharder_sync.invitados (guest_booking_id, dia, hora, actividad, nombre, apellido1, apellido2, cancelada_at, estado, visto_at)
      values ((e->>'guest_id')::bigint, c.fecha, c.hora, c.nombre, e->>'name', e->>'first_surname', e->>'second_surname', v_can, e->>'state', now())
      on conflict (guest_booking_id) do update set dia = excluded.dia, hora = excluded.hora, actividad = excluded.actividad,
        cancelada_at = excluded.cancelada_at, estado = excluded.estado, visto_at = now();
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $function$;

create or replace function aimharder_sync.recoger_turno()
returns void language plpgsql set search_path to 'aimharder_sync', 'pg_temp'
as $function$
declare q record; r record;
begin
  select * into q from aimharder_sync.turno_lectura where pending_request_id is not null order by lanzado_at limit 1 for update;
  if not found then return; end if;
  select * into r from net._http_response where id = q.pending_request_id;
  if not found then
    if q.lanzado_at < now() - interval '10 minutes' then
      update aimharder_sync.turno_lectura set pending_request_id = null, intentos = intentos + 1, ultimo_error = 'sin respuesta'
      where schedule_id = q.schedule_id and fecha = q.fecha;
    end if;
    return;
  end if;

  begin
    if r.status_code = 200 then
      perform aimharder_sync.procesar_turno(q.schedule_id, q.fecha, r.content::jsonb->'data');
      update aimharder_sync.turno_lectura set pending_request_id = null, leido_at = now(), intentos = 0, ultimo_error = null
      where schedule_id = q.schedule_id and fecha = q.fecha;
    else
      if r.status_code in (401, 410) then
        update aimharder_sync.aimharder_api_tokens set access_expires_at = now() where id = 1;
      end if;
      update aimharder_sync.turno_lectura set pending_request_id = null, intentos = intentos + 1,
        ultimo_error = coalesce('HTTP ' || r.status_code, 'sin respuesta')
      where schedule_id = q.schedule_id and fecha = q.fecha;
    end if;
  exception when others then
    update aimharder_sync.turno_lectura set pending_request_id = null, intentos = intentos + 1, ultimo_error = left(sqlerrm, 200)
    where schedule_id = q.schedule_id and fecha = q.fecha;
  end;
  delete from net._http_response where id = q.pending_request_id;

  -- Meter/sacar niños va aparte: si falla, la lectura no se pierde.
  if aimharder_sync.lista_automatica_modo() = 'on'
     and exists (select 1 from aimharder_sync.turno_lectura
                 where schedule_id = q.schedule_id and fecha = q.fecha and leido_at = now()) then
    begin
      perform aimharder_sync.aplicar_turno(q.schedule_id, q.fecha);
    exception when others then
      update aimharder_sync.turno_lectura set ultimo_error = left('al aplicar: ' || sqlerrm, 200)
      where schedule_id = q.schedule_id and fecha = q.fecha;
    end;
  end if;
end $function$;

-- ---------------------------------------------- meter y sacar niños del turno
-- Ficha del niño con el MISMO criterio que «Volcar listado»: conocido -> su ficha y nivel;
-- desconocido -> ficha oculta pendiente de Alta/Test.
create or replace function aimharder_sync.meter_en_sesion(p_sesion_id uuid, p_temporada_id uuid, p_modalidad text, p_cid bigint, p_nombre text)
returns uuid language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare a public.alumnos%rowtype; v_id uuid; v_nombre text := public.normalizar_nombre_app(p_nombre); v_conocido boolean := false; v_n int;
begin
  if p_cid is not null then
    select x.* into a from aimharder_sync.alumno_vinculo v join public.alumnos x on x.id = v.alumno_id where v.cid = p_cid;
  end if;
  if a.id is null then
    if length(v_nombre) < 5 or v_nombre ~ '[0-9]' or v_nombre !~ ' ' then return null; end if;
    select x.* into a from public.alumnos x where x.nombre_normalizado = v_nombre
    order by case when coalesce(x.activo, true) then 0 else 1 end, x.created_at desc limit 1;
  end if;

  if a.id is not null then
    v_id := a.id;
    v_conocido := not (not coalesce(a.activo, true) and a.estado_ficha = 'revisar' and a.semilla_temporada_origen is null);
  else
    insert into public.alumnos (nombre_completo, origen_nivel_estimado, estado_ficha, observacion_visible_entrenador, mostrar_observacion_entrenador, activo)
    values (v_nombre, 'Desconocido', 'revisar', 'Pendiente de Alta/Test. No generar grupo hasta validar.', false, false)
    returning id into v_id;
  end if;

  if v_conocido then
    update public.alumnos set activo = true where id = v_id and activo is distinct from true;
    insert into public.alumno_temporada_app (temporada_id, alumno_id, modalidad_codigo, origen, activo)
    values (p_temporada_id, v_id, p_modalidad, 'LISTADO_SEMILLA', true)
    on conflict (temporada_id, alumno_id, modalidad_codigo) do update set activo = true;
  end if;

  insert into public.sesion_alumnos_operativa (sesion_id, alumno_id, orden, estado_en_listado, nivel_usado_id, origen_nivel, observacion)
  values (p_sesion_id, v_id,
    (select coalesce(max(s.orden), 0) + 1 from public.sesion_alumnos_operativa s where s.sesion_id = p_sesion_id),
    case when v_conocido then 'CONOCIDO' else 'PENDIENTE_TEST' end,
    case when v_conocido then coalesce(a.nivel_actual_id, a.nivel_estimado_id) end,
    case when not v_conocido then 'PENDIENTE ALTAS/TEST'
         when a.nivel_actual_id is not null then 'Nivel actual / último validado'
         when a.nivel_estimado_id is not null then 'Nivel histórico / semilla'
         else 'Pendiente nivel · revisar ficha histórica' end,
    case when v_conocido then 'Añadido automáticamente desde AimHarder.'
         else 'Alumno no encontrado en semilla. Debe pasar por Altas/Test antes de entrar en grupos.' end)
  on conflict (sesion_id, alumno_id) do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into aimharder_sync.cambio_auto (sesion_id, alumno_id, alumno, accion)
    select p_sesion_id, x.id, x.nombre_completo, 'ENTRA' from public.alumnos x where x.id = v_id;
  end if;
  return v_id;
end $function$;

create or replace function aimharder_sync.aplicar_turno(p_schedule_id bigint, p_fecha date)
returns void language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare
  c record; b record; x record;
  v_mod text; v_mod_id uuid; v_ses uuid; v_sem uuid; v_temp uuid; v_alumno uuid;
  v_lunes date := p_fecha - (extract(isodow from p_fecha)::int - 1);
  v_fin text;
begin
  select * into c from aimharder_sync.clases where schedule_id = p_schedule_id and fecha = p_fecha;
  if not found or c.cancelada then return; end if;
  v_mod := aimharder_sync.modalidad_de(c.nombre);
  if v_mod is null or v_mod not in ('BABY', 'OCIO') then return; end if;            -- Intensivos lleva su propio listado
  if c.fecha + c.hora::time <= now() at time zone 'Europe/Madrid' then return; end if;  -- empezado: manda la pista

  select id into v_mod_id from public.modalidades where upper(trim(codigo)) = v_mod and coalesce(activa, true) limit 1;
  select id into v_temp from public.temporadas where activa and p_fecha between fecha_inicio and fecha_fin order by fecha_inicio desc limit 1;
  if v_mod_id is null or v_temp is null then return; end if;

  select s.id into v_ses from public.sesiones s
  where s.fecha = p_fecha and s.hora_inicio = c.hora::time and s.modalidad_id = v_mod_id and s.estado <> 'Cancelado'
  order by case when exists (select 1 from public.grupos g where g.sesion_id = s.id and not coalesce(g.cancelado, false)) then 0 else 1 end, s.created_at
  limit 1;

  if v_ses is null then
    if v_mod <> 'BABY' then return; end if;
    if exists (select 1 from public.sesiones s where s.fecha = p_fecha and s.hora_inicio = c.hora::time and s.modalidad_id = v_mod_id) then return; end if;
    if not exists (select 1 from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a where a.activo) then return; end if;
    v_fin := aimharder_sync.hora_fin_turno(c.nombre, c.hora, c.duracion_min);
    if v_fin is null then raise exception 'sin hora de fin clara'; end if;
    insert into public.semanas (temporada_id, fecha_inicio, fecha_fin, nombre, estado)
    values (v_temp, v_lunes, v_lunes + 6, 'Semana ' || to_char(v_lunes, 'DD/MM') || ' - ' || to_char(v_lunes + 6, 'DD/MM'), 'En preparación')
    on conflict (temporada_id, fecha_inicio, fecha_fin) do nothing;
    select id into v_sem from public.semanas where temporada_id = v_temp and fecha_inicio = v_lunes and fecha_fin = v_lunes + 6;
    insert into public.sesiones (semana_id, modalidad_id, fecha, hora_inicio, hora_fin, lugar, tipo_sesion, estado)
    values (v_sem, v_mod_id, p_fecha, c.hora::time, v_fin::time, 'Madrid SnowZone', 'SEMANAL', 'Borrador')
    returning id into v_ses;
  end if;

  -- 1) Cancelados: salen solos si no están en un grupo publicado ni tienen asistencia/reporte.
  for x in
    select k.* from aimharder_sync.cancelados_nucleo(p_fecha, p_fecha) k
    where k.sesion_id = v_ses and not k.grupo_publicado and not k.protegido
  loop
    delete from public.grupo_reporte_responsable_app rr using public.grupos g
      where rr.grupo_id = g.id and g.sesion_id = v_ses and rr.alumno_id = x.alumno_id;
    delete from public.grupo_alumnos ga using public.grupos g
      where ga.grupo_id = g.id and g.sesion_id = v_ses and ga.alumno_id = x.alumno_id;
    delete from public.sesion_alumnos_operativa where id = x.sesion_alumno_id;
    insert into aimharder_sync.cambio_auto (sesion_id, alumno_id, alumno, accion) values (v_ses, x.alumno_id, x.alumno, 'SALE');
  end loop;
  -- Fuera de la sesión, una reserva cancelada deja de estar aplicada: si se reactiva, el niño vuelve a entrar.
  delete from aimharder_sync.reserva_aplicada ra
  where ra.sesion_id = v_ses
    and not exists (select 1 from public.sesion_alumnos_operativa s where s.sesion_id = v_ses and s.alumno_id = ra.alumno_id)
    and (exists (select 1 from aimharder_sync.reservas r where ra.clave = 'c:' || r.rvid and r.cancelada_at is not null)
      or exists (select 1 from aimharder_sync.invitados i where ra.clave = 'g:' || i.guest_booking_id and i.cancelada_at is not null));

  -- 2) Con plaza y todavía sin aplicar. Primero clientes, luego invitados.
  for b in
    select * from (
      select 'c:' || r.rvid clave, r.cid, false invitado, r.reservada_at,
        coalesce(nullif(regexp_replace(trim(concat_ws(' ', cl.nombre, cl.apellido1, cl.apellido2)), '\s+', ' ', 'g'), ''), r.nombre) nombre
      from aimharder_sync.reservas r left join aimharder_sync.clientes cl on cl.cid = r.cid
      where r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id
        and r.cancelada_at is null and r.estado is distinct from 'waiting_list'
      union all
      select 'g:' || i.guest_booking_id, null, true, null,
        regexp_replace(trim(concat_ws(' ', i.nombre, i.apellido1, i.apellido2)), '\s+', ' ', 'g')
      from aimharder_sync.invitados i
      where i.dia = c.fecha and i.hora = c.hora
        and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)
        and i.cancelada_at is null and i.estado is distinct from 'waiting_list'
    ) q
    where coalesce(q.nombre, '') <> ''
      and not exists (select 1 from aimharder_sync.reserva_aplicada ra where ra.sesion_id = v_ses and ra.clave = q.clave)
    order by q.invitado, q.reservada_at nulls last, q.nombre
  loop
    begin
      -- ¿Ya está en esta sesión? (el invitado puede venir con el nombre incompleto)
      select s.alumno_id into v_alumno
      from public.sesion_alumnos_operativa s join public.alumnos a on a.id = s.alumno_id
      where s.sesion_id = v_ses
        and (s.alumno_id = (select v.alumno_id from aimharder_sync.alumno_vinculo v where v.cid = b.cid)
          or a.nombre_normalizado = public.normalizar_nombre_app(b.nombre)
          or (b.invitado and aimharder_sync.invitado_coincide(b.nombre, a.nombre_completo)))
      limit 1;

      if v_alumno is null then
        -- ¿Jose lo ha pasado a otro turno esta semana? (está allí sin ninguna reserva de AimHarder)
        if exists (
          select 1
          from public.sesion_alumnos_operativa s
          join public.sesiones o on o.id = s.sesion_id
          join public.modalidades m on m.id = o.modalidad_id
          join public.alumnos a on a.id = s.alumno_id
          left join aimharder_sync.alumno_vinculo v on v.alumno_id = s.alumno_id
          where o.id <> v_ses and o.fecha between v_lunes and v_lunes + 6 and upper(m.codigo) in ('BABY', 'OCIO')
            and ((b.cid is not null and v.cid = b.cid) or a.nombre_normalizado = public.normalizar_nombre_app(b.nombre))
            and not exists (select 1 from aimharder_sync.reservas r
                            where r.cid = coalesce(v.cid, b.cid) and r.dia = o.fecha and r.hora = to_char(o.hora_inicio, 'HH24:MI')
                              and aimharder_sync.modalidad_de(r.clase) = upper(m.codigo))
            and not exists (select 1 from aimharder_sync.invitados i
                            where i.dia = o.fecha and i.hora = to_char(o.hora_inicio, 'HH24:MI')
                              and aimharder_sync.modalidad_de(i.actividad) = upper(m.codigo)
                              and aimharder_sync.invitado_coincide(concat_ws(' ', i.nombre, i.apellido1, i.apellido2), a.nombre_completo))
        ) then
          continue;
        end if;
        v_alumno := aimharder_sync.meter_en_sesion(v_ses, v_temp, v_mod, b.cid, b.nombre);
      end if;

      if v_alumno is not null then
        insert into aimharder_sync.reserva_aplicada (sesion_id, clave, alumno_id) values (v_ses, b.clave, v_alumno) on conflict do nothing;
      end if;
    exception when others then
      raise warning 'aimharder_sync.aplicar_turno % %: % (%)', p_fecha, c.hora, sqlerrm, b.clave;
    end;
  end loop;
end $function$;

-- Mismo cálculo de cancelados de siempre, sin la comprobación de usuario, para poder
-- usarlo también desde la tarea automática. La función de la app lo llama.
CREATE OR REPLACE FUNCTION aimharder_sync.cancelados_nucleo(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(sesion_id uuid, sesion_alumno_id uuid, fecha date, hora_inicio text, modalidad text, alumno_id uuid, alumno text, cancelada_at timestamp without time zone, visto_at timestamp with time zone, grupo_id uuid, grupo text, grupo_publicado boolean, protegido boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  return query
  with ses as (
    select s.id, s.fecha, to_char(s.hora_inicio, 'HH24:MI') hora, m.nombre modalidad
    from public.sesiones s
    join public.modalidades m on m.id = s.modalidad_id
    where s.fecha between coalesce(p_desde, current_date) and coalesce(p_hasta, current_date + 13)
  ), apuntados as (
    select x.id sesion_alumno_id, x.sesion_id, x.alumno_id, ses.fecha, ses.hora, ses.modalidad,
           a.nombre_completo,
           -- sin enlace con AimHarder: vale la reserva con la que entró
           coalesce(v.cid, (select max(r.cid) from aimharder_sync.reserva_aplicada ra
                            join aimharder_sync.reservas r on ra.clave = 'c:' || r.rvid
                            where ra.sesion_id = x.sesion_id and ra.alumno_id = x.alumno_id)) cid
    from ses
    join public.sesion_alumnos_operativa x on x.sesion_id = ses.id
    join public.alumnos a on a.id = x.alumno_id
    left join aimharder_sync.alumno_vinculo v on v.alumno_id = x.alumno_id
    where not exists (
      select 1 from public.aimharder_cancelados_ignorados_app i
      where i.sesion_id = x.sesion_id and i.alumno_id = x.alumno_id
    )
  ), activo as (
    select p.sesion_alumno_id,
      exists (
        select 1 from aimharder_sync.reservas r2
        where r2.cid = p.cid and r2.dia = p.fecha and r2.hora = p.hora and r2.cancelada_at is null
          and aimharder_sync.modalidad_de(r2.clase) = upper(p.modalidad)
      )
      or exists (
        select 1 from aimharder_sync.invitados i
        where i.dia = p.fecha and i.hora = p.hora and i.cancelada_at is null
          and aimharder_sync.modalidad_de(i.actividad) = upper(p.modalidad)
          and aimharder_sync.invitado_coincide(concat_ws(' ', i.nombre, i.apellido1, i.apellido2), p.nombre_completo)
      ) as tiene_activo
    from apuntados p
  ), canc as (
    select p.*, c.cancelada_at, c.visto_at
    from apuntados p
    join activo ac on ac.sesion_alumno_id = p.sesion_alumno_id and not ac.tiene_activo
    cross join lateral (
      select max(x.cancelada_at) cancelada_at, max(x.visto_at) visto_at
      from (
        select r.cancelada_at, r.visto_at
        from aimharder_sync.reservas r
        where r.cid = p.cid and r.dia = p.fecha and r.hora = p.hora and r.cancelada_at is not null
          and aimharder_sync.modalidad_de(r.clase) = upper(p.modalidad)
        union all
        select i.cancelada_at, i.visto_at
        from aimharder_sync.invitados i
        where i.dia = p.fecha and i.hora = p.hora and i.cancelada_at is not null
          and aimharder_sync.modalidad_de(i.actividad) = upper(p.modalidad)
          and aimharder_sync.invitado_coincide(concat_ws(' ', i.nombre, i.apellido1, i.apellido2), p.nombre_completo)
      ) x
    ) c
    where c.cancelada_at is not null
  )
  select c.sesion_id, c.sesion_alumno_id, c.fecha, c.hora, c.modalidad, c.alumno_id,
         coalesce(c.nombre_completo, 'Alumno'), c.cancelada_at, c.visto_at,
         g.id, g.nombre_grupo, coalesce(g.publicado, false),
         exists (select 1 from public.reportes rp join public.grupos gr on gr.id = rp.grupo_id
                 where gr.sesion_id = c.sesion_id and rp.alumno_id = c.alumno_id)
         or exists (select 1 from public.grupo_alumnos ga join public.grupos gr on gr.id = ga.grupo_id
                    where gr.sesion_id = c.sesion_id and ga.alumno_id = c.alumno_id
                      and lower(trim(coalesce(ga.estado_asistencia, 'Pendiente'))) in ('presente', 'ausente'))
  from canc c
  left join lateral (
    select gr.id, gr.nombre_grupo, gr.publicado
    from public.grupo_alumnos ga join public.grupos gr on gr.id = ga.grupo_id
    where gr.sesion_id = c.sesion_id and ga.alumno_id = c.alumno_id and not coalesce(gr.cancelado, false)
    order by gr.created_at
    limit 1
  ) g on true
  order by c.fecha, c.hora, c.modalidad, 7;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancelados_aimharder_app(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(sesion_id uuid, sesion_alumno_id uuid, fecha date, hora_inicio text, modalidad text, alumno_id uuid, alumno text, cancelada_at timestamp without time zone, visto_at timestamp with time zone, grupo_id uuid, grupo text, grupo_publicado boolean, protegido boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  if not (coalesce(auth.role(), '') = 'service_role' or public.es_coordinacion_operativa_app()) then
    raise exception 'No tienes permiso para ver los cancelados de AimHarder.';
  end if;

  return query select * from aimharder_sync.cancelados_nucleo(p_desde, p_hasta);
end;
$function$;

-- ------------------------------ funciones que ya existían (cambios marcados «29/12»)
CREATE OR REPLACE FUNCTION aimharder_sync.asistentes_clase(p_fecha date, p_schedule_id bigint)
 RETURNS TABLE(nombre text, invitado boolean, cid bigint, telefono text, fecha_nacimiento date, reservada_at timestamp without time zone, activo boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'aimharder_sync', 'pg_temp'
AS $function$
  with c as (select * from aimharder_sync.clases where schedule_id = p_schedule_id and fecha = p_fecha),
  r as (
    select r.cid, max(r.nombre) nombre_turno, bool_or(r.cancelada_at is null) activo, max(r.reservada_at) filter (where r.cancelada_at is null) reservada_at
    from aimharder_sync.reservas r, c
    where r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id
      and not (r.cancelada_at is null and r.estado is not distinct from 'waiting_list')  -- 29/12: en espera no es apuntado
    group by r.cid),
  g as (
    select regexp_replace(trim(concat_ws(' ', i.nombre, i.apellido1, i.apellido2)), '\s+', ' ', 'g') nombre,
      i.guest_booking_id, i.telefono, (i.cancelada_at is null) activo
    from aimharder_sync.invitados i, c
    where i.dia = c.fecha and i.hora = c.hora
      and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)
      and not (i.cancelada_at is null and i.estado is not distinct from 'waiting_list')),
  base as (
    select coalesce(
             (select a.nombre_completo from aimharder_sync.alumno_vinculo v join public.alumnos a on a.id = v.alumno_id where v.cid = r.cid),
             nullif(regexp_replace(trim(concat_ws(' ', cl.nombre, cl.apellido1, cl.apellido2)), '\s+', ' ', 'g'), ''), r.nombre_turno) nombre, false invitado, r.cid,
           coalesce(cl.telefono, cl.telefono_emergencia) telefono, cl.fecha_nacimiento, r.reservada_at, r.activo, 0 orden
    from r left join aimharder_sync.clientes cl on cl.cid = r.cid
    union all
    select g.nombre, true, null, g.telefono, null, null, g.activo, g.guest_booking_id from g),
  marcado as (
    select b.*, public.normalizar_nombre_app(b.nombre) clave,
           bool_or(b.activo) over w activo_nombre,
           max(b.cid) over w cid_cliente,
           max(b.telefono) filter (where not b.invitado) over w telefono_cliente,
           max(b.fecha_nacimiento) over w fnac_cliente
    from base b where b.nombre <> ''
    window w as (partition by public.normalizar_nombre_app(b.nombre)))
  select distinct on (clave) nombre, invitado, coalesce(cid, cid_cliente), coalesce(telefono_cliente, telefono),
         coalesce(fecha_nacimiento, fnac_cliente), reservada_at, activo_nombre
  from marcado
  order by clave, activo desc, invitado asc, orden desc;
$function$;

CREATE OR REPLACE FUNCTION public.aimharder_asistentes_app(p_fecha date, p_schedule_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'aimharder_sync', 'public', 'pg_temp'
AS $function$
declare c record; v_act jsonb; v_canc jsonb; v_sync timestamptz;
  v_cands bigint[]; v_conocidos bigint[]; v_pend int; v_pos int; v_hora int; v_espera int; v_eta int;
  v_leido timestamptz;
begin
  select * into c from aimharder_sync.clases where schedule_id = p_schedule_id and fecha = p_fecha;
  if not found then
    return jsonb_build_object('error', 'CLASS_NOT_FOUND');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'name', a.nombre, 'guest', a.invitado,
      'bookingAt', to_char(a.reservada_at, 'YYYY-MM-DD HH24:MI:SS'),
      'phone', a.telefono, 'birthDate', to_char(a.fecha_nacimiento, 'YYYY-MM-DD'),
      'clientId', a.cid::text) order by a.invitado, a.nombre), '[]'::jsonb)
    into v_act
  from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a where a.activo;

  select coalesce(jsonb_agg(a.nombre order by a.nombre), '[]'::jsonb) into v_canc
  from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a where not a.activo;

  -- 29/12: si el turno entero se ha leído hace poco, no hace falta preguntar niño a niño.
  select t.leido_at into v_leido from aimharder_sync.turno_lectura t
  where t.schedule_id = p_schedule_id and t.fecha = p_fecha and t.leido_at > now() - interval '4 hours';

  select min(cl.reservas_sync_at) into v_sync
  from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a join aimharder_sync.clientes cl on cl.cid = a.cid;

  v_sync := coalesce(v_leido, v_sync);

  if v_leido is null then
  select coalesce(array_agg(distinct a.cid), '{}') into v_conocidos
  from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a where a.cid is not null;
  select coalesce(array_agg(distinct x.cid), '{}') into v_cands
  from (
    select unnest(v_conocidos) cid
    union
    select h.cid from aimharder_sync.habituales_clase(p_fecha, p_schedule_id) h
  ) x
  join aimharder_sync.clientes cl on cl.cid = x.cid and cl.fecha_baja is null;

  if p_fecha >= current_date then
    insert into aimharder_sync.cola (cid, prioridad, motivo)
    select cl.cid, 10, 'app_refrescar_clase'
    from aimharder_sync.clientes cl
    where cl.cid = any(v_cands)
      and coalesce(cl.reservas_sync_at, 'epoch'::timestamptz) <
          now() - case when cl.cid = any(v_conocidos) then interval '10 minutes' else interval '1 hour' end
    on conflict (cid) do update set prioridad = greatest(aimharder_sync.cola.prioridad, 10);
  end if;

  update aimharder_sync.barrido set estado = 'en_curso', cursor = '', paginas = 0, clientes_leidos = 0, clientes_guardados = 0,
    started_at = now(), finished_at = null,
    id_from = case when tipo = 'invitados' then (select min(guest_booking_id) from aimharder_sync.invitados where dia >= current_date - 1) end,
    updated_at = now()
  where estado in ('completado','error') and coalesce(finished_at, updated_at) < now() - interval '30 minutes';

  select count(*), coalesce(max(pos), 0) into v_pend, v_pos
  from (
    select q.cid, row_number() over (order by q.prioridad desc, q.solicitado_at, q.cid) pos
    from aimharder_sync.cola q where q.prioridad >= 9
  ) o
  where o.cid = any(v_cands);

  select count(*) into v_hora from aimharder_sync.aimharder_api_requests where requested_at > now() - interval '1 hour';
  v_espera := 0;
  if v_pend > 0 and v_hora >= 80 then
    select greatest(0, ceil(extract(epoch from (max(requested_at) + interval '1 hour' - now())) / 60))::int into v_espera
    from (select requested_at from aimharder_sync.aimharder_api_requests
          where requested_at > now() - interval '1 hour' order by requested_at limit (v_hora - 79)) x;
  end if;
  v_eta := case when v_pend = 0 then 0 else v_espera + ceil(v_pos * 0.75)::int + 1 end;
  end if;

  return jsonb_build_object(
    'booking', jsonb_build_object(
      'id', c.schedule_id, 'date', to_char(c.fecha, 'YYYY-MM-DD'),
      'time', c.hora || coalesce(' - ' || aimharder_sync.hora_fin(c.hora, c.duracion_min), ''),
      'timeid', c.schedule_id::text, 'className', c.nombre, 'coachName', null,
      'ocupation', jsonb_array_length(v_act), 'limit', coalesce(c.limite, 0), 'waitlist', -1,
      'modalidad', aimharder_sync.modalidad_de(c.nombre), 'cancelled', c.cancelada),
    'attendees', v_act,
    'total', jsonb_array_length(v_act),
    'cancelledNames', v_canc,
    'reservasActualizadasAt', v_sync,
    'clientesRepasadosAt', (select finished_at from aimharder_sync.barrido where tipo = 'clientes'),
    'reservadasAimHarder', c.reservadas,
    'repaso', jsonb_build_object(
      'revisar', coalesce(array_length(v_cands, 1), 0),
      'pendientes', coalesce(v_pend, 0),
      'etaMin', coalesce(v_eta, 0))
  );
end $function$;

create or replace function public.repaso_cancelados_aimharder_app(p_desde date default null, p_hasta date default null)
returns table (
  sesion_id uuid,
  fecha date,
  hora_inicio text,
  modalidad text,
  ninos integer,
  sin_vincular integer,
  repaso_mas_antiguo timestamptz,
  invitados_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  if not (coalesce(auth.role(), '') = 'service_role' or public.es_coordinacion_operativa_app()) then
    raise exception 'No tienes permiso para ver el repaso de AimHarder.';
  end if;

  return query
  select s.id, s.fecha, to_char(s.hora_inicio, 'HH24:MI'), m.nombre,
         count(x.id)::integer,
         count(x.id) filter (where v.cid is null)::integer,
         -- 29/12: si el turno se lee entero, cuenta esa lectura.
         coalesce((select max(t.leido_at) from aimharder_sync.turno_lectura t
                   join aimharder_sync.clases k on k.schedule_id = t.schedule_id and k.fecha = t.fecha
                   where t.fecha = s.fecha and k.hora = to_char(s.hora_inicio, 'HH24:MI')
                     and aimharder_sync.modalidad_de(k.nombre) = upper(m.codigo)),
                  min(c.reservas_sync_at)),
         (select b.finished_at from aimharder_sync.barrido b where b.tipo = 'invitados')
  from public.sesiones s
  join public.modalidades m on m.id = s.modalidad_id
  join public.sesion_alumnos_operativa x on x.sesion_id = s.id
  left join aimharder_sync.alumno_vinculo v on v.alumno_id = x.alumno_id
  left join aimharder_sync.clientes c on c.cid = v.cid
  where s.fecha between coalesce(p_desde, current_date) and coalesce(p_hasta, current_date + 6)
  group by s.id, s.fecha, s.hora_inicio, m.nombre, m.codigo
  order by s.fecha, s.hora_inicio, m.nombre;
end;
$$;

CREATE OR REPLACE FUNCTION aimharder_sync.planificar()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'aimharder_sync', 'pg_temp'
AS $function$
declare v_local timestamp := now() at time zone 'Europe/Madrid'; v_h int := extract(hour from (now() at time zone 'Europe/Madrid'));
  -- 29/12: leyendo los turnos enteros, el repaso niño a niño puede ir mucho más despacio.
  v_turnos boolean := aimharder_sync.lista_automatica_modo() <> 'off';
begin
  insert into aimharder_sync.alumno_vinculo (alumno_id, cid, metodo)
  select m.id, m.cid, 'auto_nombre_fnac'
  from (
    select a.id, min(c.cid) cid, count(*) k
    from public.alumnos a
    join aimharder_sync.clientes c
      on public.normalizar_nombre_app(replace(c.nombre_norm,'-',' ')) = public.normalizar_nombre_app(replace(a.nombre_normalizado,'-',' '))
     and c.fecha_nacimiento = a.fecha_nacimiento
    where a.activo and not exists (select 1 from aimharder_sync.alumno_vinculo v where v.alumno_id = a.id)
    group by a.id
  ) m
  where m.k = 1 and not exists (select 1 from aimharder_sync.alumno_vinculo v where v.cid = m.cid)
  on conflict do nothing;

  insert into aimharder_sync.calendario (fecha)
  select d::date from generate_series(current_date - 7, current_date + 13, interval '1 day') d
  on conflict (fecha) do nothing;

  if v_h between 0 and 6 then
    insert into aimharder_sync.cola (cid, prioridad, motivo)
    select c.cid, 1, 'noche'
    from aimharder_sync.clientes c
    where c.fecha_baja is null
      and coalesce(c.reservas_sync_at, 'epoch'::timestamptz) < now() - case when v_turnos then interval '72 hours' else interval '20 hours' end
      and (exists (select 1 from aimharder_sync.alumno_vinculo v where v.cid = c.cid)
           or exists (select 1 from aimharder_sync.reservas r
                      where r.cid = c.cid and r.dia >= current_date - 45 and aimharder_sync.modalidad_de(r.clase) is not null)
           or (aimharder_sync.modalidad_de(c.ultima_clase) is not null and c.ultima_reserva >= current_date - 60)
           or (c.alta_aimharder >= current_date - 60 and c.fecha_nacimiento > current_date - interval '20 years'))
    on conflict (cid) do nothing;

    insert into aimharder_sync.cola (cid, prioridad, motivo)
    select c.cid, 0, 'noche_antiguos'
    from aimharder_sync.clientes c
    where c.fecha_baja is null
      and aimharder_sync.modalidad_de(c.ultima_clase) is not null
      and c.ultima_reserva >= current_date - 400
      and coalesce(c.reservas_sync_at, 'epoch'::timestamptz) < now() - case when v_turnos then interval '240 hours' else interval '96 hours' end
    on conflict (cid) do nothing;
  end if;

  if v_h between 8 and 21 then
    insert into aimharder_sync.cola (cid, prioridad, motivo)
    select c.cid, 2, 'dia_activos'
    from aimharder_sync.clientes c
    where not v_turnos
      and c.fecha_baja is null
      and coalesce(c.reservas_sync_at, 'epoch'::timestamptz) < now() - interval '6 hours'
      and (exists (select 1 from aimharder_sync.reservas r
                   where r.cid = c.cid and (r.dia >= current_date - 14 or r.reservada_at >= current_date - 30)
                     and aimharder_sync.modalidad_de(r.clase) is not null)
           or (c.alta_aimharder >= current_date - 14 and c.fecha_nacimiento > current_date - interval '20 years'))
    on conflict (cid) do update set prioridad = greatest(aimharder_sync.cola.prioridad, 2);

    update aimharder_sync.barrido set estado = 'en_curso', cursor = '', paginas = 0, clientes_leidos = 0, clientes_guardados = 0,
      started_at = now(), finished_at = null, id_from = null, updated_at = now()
    where tipo = 'clientes' and estado in ('completado','error') and coalesce(finished_at, updated_at) < now() - interval '3 hours';
    update aimharder_sync.barrido set estado = 'en_curso', cursor = '', paginas = 0, clientes_leidos = 0, clientes_guardados = 0,
      started_at = now(), finished_at = null,
      id_from = (select min(guest_booking_id) from aimharder_sync.invitados where dia >= current_date - 1),
      updated_at = now()
    where tipo = 'invitados' and estado in ('completado','error') and coalesce(finished_at, updated_at) < now() - interval '2 hours';
  end if;

  if v_h = 5 and extract(minute from v_local) = 0 then
    delete from aimharder_sync.reservas where dia < current_date - 60;
    delete from aimharder_sync.invitados where dia < current_date - 30;
    delete from aimharder_sync.clases where fecha < current_date - 60;
    delete from aimharder_sync.turno_lectura where fecha < current_date - 60;
    delete from aimharder_sync.calendario where fecha < current_date - 8 and pending_request_id is null;
    delete from aimharder_sync.aimharder_api_requests where requested_at < now() - interval '30 days';
    delete from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'aimharder_sync_tick') and end_time < now() - interval '7 days';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION aimharder_sync.tick()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'aimharder_sync', 'pg_temp'
AS $function$
declare
  v_planificar boolean := extract(minute from now())::int % 30 = 0 and extract(second from now()) < 30;
  v_local timestamp := now() at time zone 'Europe/Madrid';
  v_turno text;
begin
  if v_planificar and exists (
    select 1 from public.sesiones s
    where s.fecha = v_local::date
      and v_local between (s.fecha + s.hora_inicio) - interval '20 minutes'
                      and (s.fecha + s.hora_inicio) + interval '15 minutes'
  ) then
    v_planificar := false;
  end if;

  -- 26/11: fichas nuevas cada 10 minutos de 7:00 a 22:00.
  if extract(minute from now())::int % 10 = 0 and extract(second from now()) < 30
     and extract(hour from v_local) between 7 and 21 then
    update aimharder_sync.barrido set estado = 'en_curso', cursor = '', paginas = 0, clientes_leidos = 0, clientes_guardados = 0,
      started_at = now(), finished_at = null, ultimo_error = null,
      id_from = (select max(cid) from aimharder_sync.clientes), updated_at = now()
    where tipo = 'clientes_nuevos' and estado <> 'en_curso' and pending_request_id is null;
  end if;

  begin perform aimharder_sync.mantener_token(false); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  begin perform aimharder_sync.recoger_barrido('clientes_nuevos'); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  begin perform aimharder_sync.recoger_barrido('clientes'); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  begin perform aimharder_sync.recoger_barrido('invitados'); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  begin perform aimharder_sync.recoger_cola(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  -- 29/12: lista de cada turno.
  begin perform aimharder_sync.recoger_turno(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  begin perform aimharder_sync.recoger_calendario(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  if v_planificar then
    begin perform aimharder_sync.planificar(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
    -- 29/12: el repaso niño a niño de los apuntados solo hace falta si no se leen los turnos.
    if aimharder_sync.lista_automatica_modo() = 'off' then
      begin perform aimharder_sync.planificar_club(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
    end if;
  end if;
  -- 29/12: primero los turnos; si no toca ninguno, la cola de siempre.
  begin v_turno := aimharder_sync.lanzar_turno(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  if v_turno is not null then return; end if;
  begin perform aimharder_sync.lanzar_siguiente(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
end $function$;

-- ------------------------------------------------- lo que enseña la pantalla
create or replace function public.lista_automatica_app(p_desde date default null, p_hasta date default null)
returns jsonb language plpgsql stable security definer set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_desde date := coalesce(p_desde, v_hoy); v_hasta date := coalesce(p_hasta, v_hoy + 7);
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para ver la lista automática.';
  end if;
  return jsonb_build_object(
    'modo', aimharder_sync.lista_automatica_modo(),
    'ultimoCambio', coalesce((select max(id) from aimharder_sync.cambio_auto), 0),
    'turnos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'fecha', to_char(c.fecha, 'YYYY-MM-DD'), 'hora', c.hora, 'modalidad', aimharder_sync.modalidad_de(c.nombre),
        'leidoAt', t.leido_at, 'error', t.ultimo_error,
        'apuntados', (select count(*) from aimharder_sync.asistentes_clase(c.fecha, c.schedule_id) a where a.activo),
        'espera', coalesce((
          select jsonb_agg(jsonb_build_object('nombre', w.nombre, 'invitado', w.invitado,
                   'desde', to_char(w.desde, 'YYYY-MM-DD"T"HH24:MI')) order by w.desde nulls last, w.nombre)
          from (
            select coalesce(al.nombre_completo, r.nombre, concat_ws(' ', cl.nombre, cl.apellido1, cl.apellido2)) nombre, false invitado, r.reservada_at desde
            from aimharder_sync.reservas r
            left join aimharder_sync.clientes cl on cl.cid = r.cid
            left join aimharder_sync.alumno_vinculo v on v.cid = r.cid
            left join public.alumnos al on al.id = v.alumno_id
            where r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id and r.cancelada_at is null and r.estado = 'waiting_list'
            union all
            select concat_ws(' ', i.nombre, i.apellido1, i.apellido2), true, null
            from aimharder_sync.invitados i
            where i.dia = c.fecha and i.hora = c.hora and i.cancelada_at is null and i.estado = 'waiting_list'
              and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)
          ) w), '[]'::jsonb)
      ) order by c.fecha, c.hora, c.nombre)
      from aimharder_sync.clases c
      left join aimharder_sync.turno_lectura t on t.schedule_id = c.schedule_id and t.fecha = c.fecha
      where c.fecha between v_desde and v_hasta and not c.cancelada and c.hora ~ '^\d{1,2}:\d{2}'
        and c.fecha + c.hora::time > now() at time zone 'Europe/Madrid'
        and aimharder_sync.modalidad_de(c.nombre) in ('BABY', 'OCIO')), '[]'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'alumno', k.alumno, 'accion', k.accion, 'hechoAt', k.hecho_at,
               'fecha', to_char(s.fecha, 'YYYY-MM-DD'), 'hora', to_char(s.hora_inicio, 'HH24:MI'), 'modalidad', upper(m.codigo)) order by k.id desc)
      from aimharder_sync.cambio_auto k
      join public.sesiones s on s.id = k.sesion_id
      join public.modalidades m on m.id = s.modalidad_id
      where s.fecha >= v_hoy and k.hecho_at > now() - interval '24 hours'), '[]'::jsonb));
end $function$;

-- ------------------------------------------------------------------ permisos
revoke all on function
  aimharder_sync.lista_automatica_modo(), aimharder_sync.hora_fin_turno(text, text, integer), aimharder_sync.turno_pendiente(),
  aimharder_sync.lanzar_turno(), aimharder_sync.procesar_turno(bigint, date, jsonb), aimharder_sync.recoger_turno(),
  aimharder_sync.meter_en_sesion(uuid, uuid, text, bigint, text), aimharder_sync.aplicar_turno(bigint, date),
  aimharder_sync.cancelados_nucleo(date, date)
from public, anon, authenticated;
revoke all on function public.lista_automatica_app(date, date) from public, anon;
grant execute on function public.lista_automatica_app(date, date) to authenticated, service_role;

commit;
