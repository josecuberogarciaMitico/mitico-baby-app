-- 30/12/2026 · Lo pide Jose (30/12). Va DESPUÉS de 20261230d_aimharder_invitados.sql.
--  1. Los cancelados salen solos también de los grupos publicados. Con asistencia o reporte no se toca.
--  2. Los niños de Ocio que entran solos quedan en su grupo fijo (ocio_grupos_estables), con su entrenador fijo si está
--     Disponible y libre: lo mismo que al volcar la semana. Nunca toca un turno con grupos hechos a mano o publicados.
--     Sin grupo fijo en ese turno: el niño queda apuntado y sin grupo, para que lo coloque Jose.
-- Rollback: 20261230e_aimharder_cancelados_y_grupos_ocio_rollback.sql

begin;

-- Grupos que ha montado la lectura automática (los demás son de Jose y no se tocan).
create table if not exists aimharder_sync.grupo_fijo (
  grupo_id uuid primary key references public.grupos(id) on delete cascade,
  estable_id uuid not null references public.ocio_grupos_estables(id) on delete cascade,
  entrenador_at timestamptz,
  creado_at timestamptz not null default now()
);
alter table aimharder_sync.grupo_fijo enable row level security;
revoke all on aimharder_sync.grupo_fijo from public, anon, authenticated;
-- A cada niño se le coloca una sola vez: si Jose lo mueve o lo saca del grupo, se respeta.
alter table aimharder_sync.reserva_aplicada add column if not exists colocado_at timestamptz;

create or replace function aimharder_sync.montar_grupos_ocio(p_sesion_id uuid)
returns void language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare s record; x record; g record; v_grupo uuid; v_dia text; v_lunes date;
begin
  select z.*, z.fecha + z.hora_inicio as empieza into s
  from public.sesiones z join public.modalidades m on m.id = z.modalidad_id
  where z.id = p_sesion_id and z.estado <> 'Cancelado' and upper(trim(m.codigo)) = 'OCIO';
  if not found or s.empieza <= now() at time zone 'Europe/Madrid' then return; end if;
  -- Turno recién creado desde la app: puede estar montando sus grupos en este momento.
  if s.created_at <> now() and s.created_at > now() - interval '3 minutes' then return; end if;
  if exists (select 1 from public.grupos q where q.sesion_id = s.id and not coalesce(q.cancelado, false)
             and (q.publicado or not exists (select 1 from aimharder_sync.grupo_fijo f where f.grupo_id = q.id))) then return; end if;

  v_dia := (array['lunes','martes','miercoles','jueves','viernes','sabado','domingo'])[extract(isodow from s.fecha)::int];
  v_lunes := s.fecha - (extract(isodow from s.fecha)::int - 1);

  -- Quien ya está en un grupo cuenta como colocado.
  update aimharder_sync.reserva_aplicada ra set colocado_at = now()
  where ra.sesion_id = s.id and ra.colocado_at is null
    and exists (select 1 from public.grupo_alumnos ga join public.grupos q on q.id = ga.grupo_id
                where q.sesion_id = s.id and ga.alumno_id = ra.alumno_id);

  for x in
    select distinct on (e.nombre_grupo, a.nombre_completo, a.id) a.id alumno_id, a.nombre_completo, a.mostrar_observacion_entrenador,
      nullif(trim(a.observacion_visible_entrenador), '') observacion,
      e.id estable_id, e.nombre_grupo, e.dia_semana, e.nivel_grupo, e.pista
    from aimharder_sync.reserva_aplicada ra
    join public.sesion_alumnos_operativa sa on sa.sesion_id = ra.sesion_id and sa.alumno_id = ra.alumno_id
    join public.alumnos a on a.id = ra.alumno_id and coalesce(a.activo, true)
    join public.ocio_grupos_estables e on e.activo and e.hora_inicio = s.hora_inicio
      and lower(translate(trim(e.dia_semana), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')) = v_dia
    where ra.sesion_id = s.id and ra.colocado_at is null
      and (exists (select 1 from public.ocio_reubicaciones r  -- cambio puntual a este grupo
                   where r.alumno_id = a.id and r.grupo_destino_id = e.id and r.fecha = s.fecha and coalesce(r.estado, 'confirmada') <> 'cancelada')
        or (exists (select 1 from public.ocio_grupo_alumnos oa where oa.alumno_id = a.id and oa.grupo_id = e.id and oa.activo)
            and not exists (select 1 from public.ocio_reubicaciones r  -- esta semana va a otro grupo
                            where r.alumno_id = a.id and r.grupo_origen_id = e.id and r.fecha between v_lunes and v_lunes + 6
                              and coalesce(r.estado, 'confirmada') <> 'cancelada')))
    order by e.nombre_grupo, a.nombre_completo, a.id
  loop
    continue when exists (select 1 from public.grupo_alumnos ga join public.grupos q on q.id = ga.grupo_id
                          where q.sesion_id = s.id and ga.alumno_id = x.alumno_id);
    select f.grupo_id into v_grupo from aimharder_sync.grupo_fijo f join public.grupos q on q.id = f.grupo_id
    where q.sesion_id = s.id and f.estable_id = x.estable_id and not coalesce(q.cancelado, false) limit 1;
    if v_grupo is null then
      -- Sin trabajo diario: lo genera la app al abrir el turno, como en Intensivos. El punto de encuentro lo pone su trigger.
      insert into public.grupos (sesion_id, modalidad_id, nombre_grupo, nivel_grupo, pista, estado, publicado)
      values (s.id, s.modalidad_id, 'OCIO ' || upper(x.dia_semana) || ' · ' || x.nombre_grupo, coalesce(nullif(trim(x.nivel_grupo), ''), 'Ocio'), nullif(trim(x.pista), ''), 'Borrador', false)
      returning id into v_grupo;
      insert into aimharder_sync.grupo_fijo (grupo_id, estable_id) values (v_grupo, x.estable_id);
    end if;
    insert into public.grupo_alumnos (grupo_id, alumno_id, orden, es_recuperacion, estado_asistencia)
    values (v_grupo, x.alumno_id, (select coalesce(max(orden), 0) + 1 from public.grupo_alumnos where grupo_id = v_grupo), false, 'Pendiente');
    -- Si el grupo ya tenía observaciones, se añade su línea (igual que al mover a un niño).
    update public.grupos set observaciones_importantes = trim(observaciones_importantes) || E'\n' || trim(x.nombre_completo) || ': '
        || case when coalesce(x.mostrar_observacion_entrenador, false) then coalesce(x.observacion, 'Nada relevante') else 'Nada relevante' end
    where id = v_grupo and nullif(trim(coalesce(observaciones_importantes, '')), '') is not null;
    update aimharder_sync.reserva_aplicada set colocado_at = now() where sesion_id = s.id and alumno_id = x.alumno_id;
  end loop;

  -- Un grupo automático que se queda sin niños desaparece.
  delete from public.grupos q using aimharder_sync.grupo_fijo f
  where f.grupo_id = q.id and q.sesion_id = s.id and not q.publicado
    and not exists (select 1 from public.grupo_alumnos ga where ga.grupo_id = q.id)
    and not exists (select 1 from public.reportes rp where rp.grupo_id = q.id);

  -- Entrenador fijo: una sola vez por grupo, si está Disponible (semana publicada) y libre. Si Jose lo cambia, se respeta.
  for g in
    select f.grupo_id, e.entrenador_fijo_id from aimharder_sync.grupo_fijo f
    join public.grupos q on q.id = f.grupo_id and not coalesce(q.cancelado, false)
    join public.ocio_grupos_estables e on e.id = f.estable_id
    join public.entrenadores en on en.id = e.entrenador_fijo_id and coalesce(en.activo, true)
    where q.sesion_id = s.id and f.entrenador_at is null
      and not exists (select 1 from public.asignaciones_entrenadores ae where ae.grupo_id = q.id)
      and exists (select 1 from public.disponibilidad_semanas_editor se
                  join public.disponibilidad_turnos_editor t on t.semana_id = se.id and t.version_tipo = 'publicado'
                  join public.disponibilidad_respuestas_editor r on r.semana_id = se.id and r.turno_clave = t.turno_clave
                  where se.estado = 'publicado' and se.publicada_at is not null and se.semana_inicio = v_lunes
                    and t.fecha = s.fecha and t.hora_inicio = s.hora_inicio and t.hora_fin = s.hora_fin
                    and r.entrenador_id = e.entrenador_fijo_id and r.respuesta = 'Disponible')
    order by q.nombre_grupo
  loop
    if not public.entrenador_ocupado_sesion_operativa_app(s.id, g.entrenador_fijo_id, g.grupo_id) then
      insert into public.asignaciones_entrenadores (grupo_id, entrenador_id, estado_confirmacion, cancelacion_vista, es_excepcional)
      values (g.grupo_id, g.entrenador_fijo_id, 'Pendiente de confirmar', 'No aplica', false);
      update aimharder_sync.grupo_fijo set entrenador_at = now() where grupo_id = g.grupo_id;
    end if;
  end loop;
end $function$;

revoke all on function aimharder_sync.montar_grupos_ocio(uuid) from public, anon, authenticated;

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

  -- 1) Cancelados: salen solos, también de un grupo publicado (Jose, 30/12), salvo que tengan asistencia o reporte.
  --    Su entrenador lo ve como cambio de grupo (trg_aviso_cambio_alumnos).
  for x in
    select k.* from aimharder_sync.cancelados_nucleo(p_fecha, p_fecha) k
    where k.sesion_id = v_ses and not k.protegido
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

  -- 3) Ocio: cada niño, a su grupo fijo.
  if v_mod = 'OCIO' then
    begin
      perform aimharder_sync.montar_grupos_ocio(v_ses);
    exception when others then
      raise warning 'aimharder_sync.montar_grupos_ocio % %: %', p_fecha, c.hora, sqlerrm;
    end;
  end if;
end $function$;

commit;
