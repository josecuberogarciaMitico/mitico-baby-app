-- 30/12/2026 · Los niños de Ocio que entran solos quedan en su grupo fijo. Lo pide Jose (30/12).
-- Va DESPUÉS de 20261230d_aimharder_invitados.sql. Solo añade: no cambia ninguna función existente ni borra datos.
-- Usa ocio_grupos_estables, respeta los cambios puntuales y pone al entrenador fijo si está Disponible y libre, como al
-- volcar la semana. Nunca toca un turno con grupos hechos a mano o publicados. Sin grupo fijo: apuntado y sin grupo.
-- Rollback: 20261230e_aimharder_grupos_fijos_ocio_rollback.sql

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

-- Después de cada lectura, al final de la transacción: cuando los apuntados ya están en su turno.
create or replace function aimharder_sync.tras_aplicar_turno()
returns trigger language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare v record;
begin
  for v in
    select o.id from aimharder_sync.clases c
    join public.sesiones o on o.fecha = c.fecha and o.hora_inicio = c.hora::time and o.estado <> 'Cancelado'
    join public.modalidades m on m.id = o.modalidad_id and upper(trim(m.codigo)) = 'OCIO'
    where c.schedule_id = new.schedule_id and c.fecha = new.fecha and aimharder_sync.modalidad_de(c.nombre) = 'OCIO' and c.hora ~ '^\d{1,2}:\d{2}'
  loop
    perform aimharder_sync.montar_grupos_ocio(v.id);
  end loop;
  return null;
exception when others then
  raise warning 'aimharder_sync.montar_grupos_ocio % %: %', new.schedule_id, new.fecha, sqlerrm;  -- la lectura no se pierde
  return null;
end $function$;

create constraint trigger trg_tras_aplicar_turno
  after update of leido_at on aimharder_sync.turno_lectura
  deferrable initially deferred
  for each row
  when (new.leido_at is distinct from old.leido_at and aimharder_sync.lista_automatica_modo() = 'on')
  execute function aimharder_sync.tras_aplicar_turno();

revoke all on function aimharder_sync.montar_grupos_ocio(uuid), aimharder_sync.tras_aplicar_turno() from public, anon, authenticated;

-- Los turnos de Ocio que ya están creados.
do $ya$
declare v record;
begin
  for v in select o.id from public.sesiones o join public.modalidades m on m.id = o.modalidad_id
           where upper(trim(m.codigo)) = 'OCIO' and o.fecha >= current_date and aimharder_sync.lista_automatica_modo() = 'on'
  loop
    perform aimharder_sync.montar_grupos_ocio(v.id);
  end loop;
end $ya$;

commit;
