-- Deshace 20261229_aimharder_lista_por_turno.sql: deja las seis funciones exactamente como
-- estaban el 29/12/2026 y quita lo nuevo. No borra niños ni sesiones ya creadas.
-- Antes de esto, publicar la versión anterior de la app (la nueva no tiene los botones).

begin;

CREATE OR REPLACE FUNCTION aimharder_sync.tick()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'aimharder_sync', 'pg_temp'
AS $function$
declare
  v_planificar boolean := extract(minute from now())::int % 30 = 0 and extract(second from now()) < 30;
  v_local timestamp := now() at time zone 'Europe/Madrid';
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
  begin perform aimharder_sync.recoger_calendario(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  if v_planificar then
    begin perform aimharder_sync.planificar(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
    begin perform aimharder_sync.planificar_club(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
  end if;
  begin perform aimharder_sync.lanzar_siguiente(); exception when others then raise warning 'aimharder_sync.tick: %', sqlerrm; end;
end $function$;

CREATE OR REPLACE FUNCTION aimharder_sync.planificar()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'aimharder_sync', 'pg_temp'
AS $function$
declare v_local timestamp := now() at time zone 'Europe/Madrid'; v_h int := extract(hour from (now() at time zone 'Europe/Madrid'));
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
      and coalesce(c.reservas_sync_at, 'epoch'::timestamptz) < now() - interval '20 hours'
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
      and coalesce(c.reservas_sync_at, 'epoch'::timestamptz) < now() - interval '96 hours'
    on conflict (cid) do nothing;
  end if;

  if v_h between 8 and 21 then
    insert into aimharder_sync.cola (cid, prioridad, motivo)
    select c.cid, 2, 'dia_activos'
    from aimharder_sync.clientes c
    where c.fecha_baja is null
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
    delete from aimharder_sync.calendario where fecha < current_date - 8 and pending_request_id is null;
    delete from aimharder_sync.aimharder_api_requests where requested_at < now() - interval '30 days';
    delete from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'aimharder_sync_tick') and end_time < now() - interval '7 days';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION aimharder_sync.asistentes_clase(p_fecha date, p_schedule_id bigint)
 RETURNS TABLE(nombre text, invitado boolean, cid bigint, telefono text, fecha_nacimiento date, reservada_at timestamp without time zone, activo boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'aimharder_sync', 'pg_temp'
AS $function$
  with c as (select * from aimharder_sync.clases where schedule_id = p_schedule_id and fecha = p_fecha),
  r as (
    select r.cid, bool_or(r.cancelada_at is null) activo, max(r.reservada_at) filter (where r.cancelada_at is null) reservada_at
    from aimharder_sync.reservas r, c
    where r.dia = c.fecha and r.hora = c.hora and r.class_id = c.class_id
    group by r.cid),
  g as (
    select regexp_replace(trim(concat_ws(' ', i.nombre, i.apellido1, i.apellido2)), '\s+', ' ', 'g') nombre,
      i.guest_booking_id, i.telefono, (i.cancelada_at is null) activo
    from aimharder_sync.invitados i, c
    where i.dia = c.fecha and i.hora = c.hora
      and public.normalizar_nombre_app(i.actividad) = public.normalizar_nombre_app(c.nombre)),
  base as (
    select coalesce(
             (select a.nombre_completo from aimharder_sync.alumno_vinculo v join public.alumnos a on a.id = v.alumno_id where v.cid = r.cid),
             regexp_replace(trim(concat_ws(' ', cl.nombre, cl.apellido1, cl.apellido2)), '\s+', ' ', 'g')) nombre, false invitado, r.cid,
           coalesce(cl.telefono, cl.telefono_emergencia) telefono, cl.fecha_nacimiento, r.reservada_at, r.activo, 0 orden
    from r join aimharder_sync.clientes cl on cl.cid = r.cid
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

  select min(cl.reservas_sync_at) into v_sync
  from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a join aimharder_sync.clientes cl on cl.cid = a.cid;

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
      'pendientes', v_pend,
      'etaMin', v_eta)
  );
end $function$;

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

  return query
  with ses as (
    select s.id, s.fecha, to_char(s.hora_inicio, 'HH24:MI') hora, m.nombre modalidad
    from public.sesiones s
    join public.modalidades m on m.id = s.modalidad_id
    where s.fecha between coalesce(p_desde, current_date) and coalesce(p_hasta, current_date + 13)
  ), apuntados as (
    select x.id sesion_alumno_id, x.sesion_id, x.alumno_id, ses.fecha, ses.hora, ses.modalidad,
           a.nombre_completo, v.cid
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
         min(c.reservas_sync_at),
         (select b.finished_at from aimharder_sync.barrido b where b.tipo = 'invitados')
  from public.sesiones s
  join public.modalidades m on m.id = s.modalidad_id
  join public.sesion_alumnos_operativa x on x.sesion_id = s.id
  left join aimharder_sync.alumno_vinculo v on v.alumno_id = x.alumno_id
  left join aimharder_sync.clientes c on c.cid = v.cid
  where s.fecha between coalesce(p_desde, current_date) and coalesce(p_hasta, current_date + 6)
  group by s.id, s.fecha, s.hora_inicio, m.nombre
  order by s.fecha, s.hora_inicio, m.nombre;
end;
$$;

drop function if exists public.lista_automatica_app(date, date);
drop function if exists aimharder_sync.recoger_turno();
drop function if exists aimharder_sync.lanzar_turno();
drop function if exists aimharder_sync.turno_pendiente();
drop function if exists aimharder_sync.aplicar_turno(bigint, date);
drop function if exists aimharder_sync.meter_en_sesion(uuid, uuid, text, bigint, text);
drop function if exists aimharder_sync.procesar_turno(bigint, date, jsonb);
drop function if exists aimharder_sync.cancelados_nucleo(date, date);
drop function if exists aimharder_sync.hora_fin_turno(text, text, integer);
drop function if exists aimharder_sync.lista_automatica_modo();
drop table if exists aimharder_sync.cambio_auto;
drop table if exists aimharder_sync.reserva_aplicada;
drop table if exists aimharder_sync.turno_lectura;
alter table aimharder_sync.reservas drop column if exists nombre;
alter table aimharder_sync.invitados drop column if exists estado;
delete from aimharder_sync.config where clave = 'lista_automatica';

commit;
