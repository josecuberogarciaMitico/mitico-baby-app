-- 30/12/2026 · Invitados: por qué vienen, y mensajes del centro. Lo pide Jose (30/12).
-- Va DESPUÉS de 20261230c_aimharder_turnos_ocio.sql.
-- AimHarder no da la nota de la reserva (comprobado en /guests, /bookings y /calendar): el motivo se deduce de sus reservas.
--  1. motivo_invitado: qué clase canceló o a cuál suele venir.
--  2. es_mensaje: «ojooo Jose ver esto», «para que si cancela…» no son niños. No cuentan ni entran en el turno; salen como 'avisos'.
--  3. lista_automatica_app añade motivo, avisos y si un cancelado sigue dentro del turno.
-- Rollback: 20261230d_aimharder_invitados_rollback.sql

begin;

create or replace function aimharder_sync.es_mensaje(p_nombre text)
returns boolean language sql immutable set search_path to 'aimharder_sync', 'pg_temp'
as $function$
  select coalesce(p_nombre, '') ~* '(^|\s)o+j+o{2,}(\s|$)|^\s*ojo\s|\mver esto\M|^\s*para que\s';
$function$;

create or replace function aimharder_sync.motivo_invitado(p_nombre text, p_fecha date, p_hora text, p_modalidad text)
returns text language sql stable set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
  with cli as (  -- solo si el nombre señala a un único cliente
    select min(c.cid) cid from aimharder_sync.clientes c
    where aimharder_sync.invitado_coincide(p_nombre, concat_ws(' ', c.nombre, c.apellido1, c.apellido2))
    having count(*) = 1
  ), res as (
    select r.dia, r.hora, r.cancelada_at, aimharder_sync.modalidad_de(r.clase) m
    from aimharder_sync.reservas r join cli using (cid)
    where r.dia between p_fecha - 35 and p_fecha + 21 and aimharder_sync.modalidad_de(r.clase) in ('BABY', 'OCIO', 'INTENSIVOS')
      and r.estado is distinct from 'waiting_list'
  ), cancelada as (  -- la clase cancelada más cercana, si no volvió a reservarla
    select x.* from res x
    where x.cancelada_at is not null and not (x.dia = p_fecha and x.hora = p_hora and x.m = p_modalidad)
      and not exists (select 1 from res y where y.cancelada_at is null and y.dia = x.dia and y.hora = x.hora)
    order by abs(x.dia - p_fecha), x.dia, x.hora limit 1
  ), habitual as (  -- al menos dos veces el mismo día y hora
    select x.m, extract(isodow from x.dia)::int d, x.hora, count(distinct x.dia) n
    from res x where x.cancelada_at is null group by 1, 2, 3
    having count(distinct x.dia) >= 2 order by n desc, max(x.dia) desc limit 1
  )
  select nullif(concat_ws(' · ',
    (select 'Canceló ' || initcap(m) || ' ' || (array['lun','mar','mié','jue','vie','sáb','dom'])[extract(isodow from dia)::int]
            || ' ' || to_char(dia, 'DD/MM') || ' ' || hora from cancelada),
    (select case when m = p_modalidad and d = extract(isodow from p_fecha)::int and hora = p_hora then 'Suele venir a este turno'
                 else 'Suele venir a ' || initcap(m) || ' ' || (array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'])[d] || ' ' || hora end
     from habitual)), '');
$function$;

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
      and not (i.cancelada_at is null and i.estado is not distinct from 'waiting_list')
      and not aimharder_sync.es_mensaje(i.nombre)),  -- 30/12: un mensaje del centro no es un niño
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

create or replace function aimharder_sync.meter_en_sesion(p_sesion_id uuid, p_temporada_id uuid, p_modalidad text, p_cid bigint, p_nombre text)
returns uuid language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare a public.alumnos%rowtype; v_id uuid; v_nombre text := public.normalizar_nombre_app(p_nombre); v_conocido boolean := false; v_n int;
begin
  if p_cid is null and aimharder_sync.es_mensaje(p_nombre) then return null; end if;  -- 30/12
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
        'sesionId', (select s.id from public.sesiones s join public.modalidades m on m.id = s.modalidad_id
                     where s.fecha = c.fecha and s.hora_inicio = c.hora::time and s.estado <> 'Cancelado'
                       and upper(trim(m.codigo)) = aimharder_sync.modalidad_de(c.nombre)
                     order by case when exists (select 1 from public.grupos g where g.sesion_id = s.id and not coalesce(g.cancelado, false)) then 0 else 1 end, s.created_at
                     limit 1),
        'leidoAt', t.leido_at, 'error', t.ultimo_error,
        'apuntados', (select count(*) from aimharder_sync.asistentes_clase(c.fecha, c.schedule_id) a where a.activo),
        -- Quién está apuntado, para verlo en Entrenamientos sin cargar el listado.
        'ninos', coalesce((
          select jsonb_agg(jsonb_build_object('nombre', a.nombre, 'invitado', a.invitado,
                   'motivo', case when a.invitado then aimharder_sync.motivo_invitado(a.nombre, c.fecha, c.hora, aimharder_sync.modalidad_de(c.nombre)) end,
                   'nuevo', not exists (
                     select 1 from public.alumnos al
                     where coalesce(al.activo, true)
                       and (al.id = (select v.alumno_id from aimharder_sync.alumno_vinculo v where v.cid = a.cid)
                         or al.nombre_normalizado = public.normalizar_nombre_app(a.nombre))),
                   -- ¿Está ya dentro del turno de la app? (mismo criterio que al meterlo)
                   'dentro', exists (
                     select 1 from public.sesion_alumnos_operativa sa
                     join public.sesiones o on o.id = sa.sesion_id
                     join public.modalidades mo on mo.id = o.modalidad_id
                     join public.alumnos al on al.id = sa.alumno_id
                     where o.fecha = c.fecha and o.hora_inicio = c.hora::time and o.estado <> 'Cancelado'
                       and upper(trim(mo.codigo)) = aimharder_sync.modalidad_de(c.nombre)
                       and (al.id = (select v.alumno_id from aimharder_sync.alumno_vinculo v where v.cid = a.cid)
                         or al.nombre_normalizado = public.normalizar_nombre_app(a.nombre)
                         or (a.invitado and aimharder_sync.invitado_coincide(a.nombre, al.nombre_completo))))) order by a.nombre)
          from aimharder_sync.asistentes_clase(c.fecha, c.schedule_id) a where a.activo), '[]'::jsonb),
        -- Cancelados que no han vuelto a reservar ni están ahora en lista de espera.
        'cancelados', coalesce((
          select jsonb_agg(jsonb_build_object('nombre', a.nombre, 'invitado', a.invitado,
                   'dentro', exists (
                     select 1 from public.sesion_alumnos_operativa sa
                     join public.sesiones o on o.id = sa.sesion_id
                     join public.modalidades mo on mo.id = o.modalidad_id
                     join public.alumnos al on al.id = sa.alumno_id
                     where o.fecha = c.fecha and o.hora_inicio = c.hora::time and o.estado <> 'Cancelado'
                       and upper(trim(mo.codigo)) = aimharder_sync.modalidad_de(c.nombre)
                       and (al.id = (select v.alumno_id from aimharder_sync.alumno_vinculo v where v.cid = a.cid)
                         or al.nombre_normalizado = public.normalizar_nombre_app(a.nombre)
                         or (a.invitado and aimharder_sync.invitado_coincide(a.nombre, al.nombre_completo)))),
                   'cuando', to_char(greatest(
                   (select max(r.cancelada_at) from aimharder_sync.reservas r
                    where r.cid = a.cid and r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id),
                   (select max(i.cancelada_at) from aimharder_sync.invitados i
                    where i.dia = c.fecha and i.hora = c.hora
                      and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)
                      and public.normalizar_nombre_app(concat_ws(' ', i.nombre, i.apellido1, i.apellido2)) = public.normalizar_nombre_app(a.nombre))
                 ), 'YYYY-MM-DD"T"HH24:MI')) order by a.nombre)
          from aimharder_sync.asistentes_clase(c.fecha, c.schedule_id) a
          where not a.activo
            and not exists (select 1 from aimharder_sync.reservas r
                            where r.cid = a.cid and r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id
                              and r.cancelada_at is null and r.estado = 'waiting_list')
            and not exists (select 1 from aimharder_sync.invitados i
                            where i.dia = c.fecha and i.hora = c.hora and i.cancelada_at is null and i.estado = 'waiting_list'
                              and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)
                              and public.normalizar_nombre_app(concat_ws(' ', i.nombre, i.apellido1, i.apellido2)) = public.normalizar_nombre_app(a.nombre))), '[]'::jsonb),
        -- Mensajes del centro apuntados como si fueran un invitado.
        'avisos', coalesce((
          select jsonb_agg(i.nombre order by i.guest_booking_id)
          from aimharder_sync.invitados i
          where i.dia = c.fecha and i.hora = c.hora and i.cancelada_at is null and aimharder_sync.es_mensaje(i.nombre)
            and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)), '[]'::jsonb),
        'espera', coalesce((
          select jsonb_agg(jsonb_build_object('nombre', w.nombre, 'invitado', w.invitado,
                   'motivo', case when w.invitado then aimharder_sync.motivo_invitado(w.nombre, c.fecha, c.hora, aimharder_sync.modalidad_de(c.nombre)) end,
                   'desde', to_char(w.desde, 'YYYY-MM-DD"T"HH24:MI'),
                   'puestoEn', aimharder_sync.espera_puesta_en(w.cid, w.nombre, c.fecha, c.hora, aimharder_sync.modalidad_de(c.nombre))) order by w.desde nulls last, w.nombre)
          from (
            select coalesce(al.nombre_completo, r.nombre, concat_ws(' ', cl.nombre, cl.apellido1, cl.apellido2)) nombre, false invitado, r.reservada_at desde, r.cid
            from aimharder_sync.reservas r
            left join aimharder_sync.clientes cl on cl.cid = r.cid
            left join aimharder_sync.alumno_vinculo v on v.cid = r.cid
            left join public.alumnos al on al.id = v.alumno_id
            where r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id and r.cancelada_at is null and r.estado = 'waiting_list'
            union all
            select concat_ws(' ', i.nombre, i.apellido1, i.apellido2), true, null, null
            from aimharder_sync.invitados i
            where i.dia = c.fecha and i.hora = c.hora and i.cancelada_at is null and i.estado = 'waiting_list'
              and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)
              and not aimharder_sync.es_mensaje(i.nombre)
          ) w), '[]'::jsonb)
      ) order by c.fecha, c.hora, c.nombre)
      from aimharder_sync.clases c
      left join aimharder_sync.turno_lectura t on t.schedule_id = c.schedule_id and t.fecha = c.fecha
      where c.fecha between v_desde and v_hasta and not c.cancelada and c.hora ~ '^\d{1,2}:\d{2}'
        and c.fecha + c.hora::time > now() at time zone 'Europe/Madrid'
        -- Intensivos solo cuando se pide una semana (Entrenamientos): Paco sigue con Baby y Ocio.
        and (aimharder_sync.modalidad_de(c.nombre) in ('BABY', 'OCIO')
          or (p_desde is not null and aimharder_sync.modalidad_de(c.nombre) = 'INTENSIVOS'))), '[]'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'alumno', k.alumno, 'accion', k.accion, 'hechoAt', k.hecho_at,
               'fecha', to_char(s.fecha, 'YYYY-MM-DD'), 'hora', to_char(s.hora_inicio, 'HH24:MI'), 'modalidad', upper(m.codigo)) order by k.id desc)
      from aimharder_sync.cambio_auto k
      join public.sesiones s on s.id = k.sesion_id
      join public.modalidades m on m.id = s.modalidad_id
      where s.fecha >= v_hoy and k.hecho_at > now() - interval '24 hours'), '[]'::jsonb));
end $function$;

revoke all on function aimharder_sync.es_mensaje(text), aimharder_sync.motivo_invitado(text, date, text, text) from public, anon, authenticated;

commit;
