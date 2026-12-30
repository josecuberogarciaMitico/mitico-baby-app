-- 30/12/2026 · Los apuntados de AimHarder, dentro de su turno. Aplicada el 30/12 con el sí de Jose.
-- Va DESPUÉS de 20261230b_aimharder_apuntados_por_turno.sql.
--  1. Ocio: si el turno no existe en la app, lo crea en borrador, igual que ya se hacía con Baby
--     (como «Volcar listado» de Entrenamientos). «Preparar» desde Grupos estables lo sigue sustituyendo.
--  2. lista_automatica_app dice de cada apuntado si ya está dentro del turno.
-- No enciende nada: meter y sacar niños depende de aimharder_sync.config, clave 'lista_automatica' = 'on'.
-- Con 'on', además de meter a los apuntados, el servidor saca a quien cancela (aplicar_turno, 20261229),
-- salvo que esté en un grupo publicado o tenga asistencia o reporte.
-- Rollback: 20261230c_aimharder_turnos_ocio_rollback.sql

begin;

create or replace function aimharder_sync.crear_turno_ocio(p_schedule_id bigint, p_fecha date)
returns uuid language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
declare c record; v_mod uuid; v_temp uuid; v_sem uuid; v_ses uuid; v_fin text;
  v_lunes date := p_fecha - (extract(isodow from p_fecha)::int - 1);
begin
  select * into c from aimharder_sync.clases where schedule_id = p_schedule_id and fecha = p_fecha;
  if not found or c.cancelada or aimharder_sync.modalidad_de(c.nombre) is distinct from 'OCIO' then return null; end if;
  if c.fecha + c.hora::time <= now() at time zone 'Europe/Madrid' then return null; end if;
  select id into v_mod from public.modalidades where upper(trim(codigo)) = 'OCIO' and coalesce(activa, true) limit 1;
  select id into v_temp from public.temporadas where activa and p_fecha between fecha_inicio and fecha_fin order by fecha_inicio desc limit 1;
  if v_mod is null or v_temp is null then return null; end if;
  -- Si ya hay turno (aunque esté cancelado) no se crea otro.
  if exists (select 1 from public.sesiones s where s.fecha = p_fecha and s.hora_inicio = c.hora::time and s.modalidad_id = v_mod) then return null; end if;
  if not exists (select 1 from aimharder_sync.asistentes_clase(p_fecha, p_schedule_id) a where a.activo) then return null; end if;
  v_fin := aimharder_sync.hora_fin_turno(c.nombre, c.hora, c.duracion_min);
  if v_fin is null then raise exception 'sin hora de fin clara'; end if;
  insert into public.semanas (temporada_id, fecha_inicio, fecha_fin, nombre, estado)
  values (v_temp, v_lunes, v_lunes + 6, 'Semana ' || to_char(v_lunes, 'DD/MM') || ' - ' || to_char(v_lunes + 6, 'DD/MM'), 'En preparación')
  on conflict (temporada_id, fecha_inicio, fecha_fin) do nothing;
  select id into v_sem from public.semanas where temporada_id = v_temp and fecha_inicio = v_lunes and fecha_fin = v_lunes + 6;
  insert into public.sesiones (semana_id, modalidad_id, fecha, hora_inicio, hora_fin, lugar, tipo_sesion, estado)
  values (v_sem, v_mod, p_fecha, c.hora::time, v_fin::time, 'Madrid SnowZone', 'SEMANAL', 'Borrador')
  returning id into v_ses;
  return v_ses;
end $function$;

-- Justo después de leer un turno y antes de que aplicar_turno meta a los niños.
create or replace function aimharder_sync.tras_leer_turno()
returns trigger language plpgsql set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
begin
  begin
    perform aimharder_sync.crear_turno_ocio(new.schedule_id, new.fecha);
  exception when others then
    raise warning 'aimharder_sync.crear_turno_ocio % %: %', new.schedule_id, new.fecha, sqlerrm;  -- la lectura no se pierde
  end;
  return null;
end $function$;

create or replace trigger trg_tras_leer_turno
  after update of leido_at on aimharder_sync.turno_lectura
  for each row
  when (new.leido_at is distinct from old.leido_at and aimharder_sync.lista_automatica_modo() = 'on')
  execute function aimharder_sync.tras_leer_turno();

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
          select jsonb_agg(jsonb_build_object('nombre', a.nombre, 'invitado', a.invitado, 'cuando', to_char(greatest(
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
        'espera', coalesce((
          select jsonb_agg(jsonb_build_object('nombre', w.nombre, 'invitado', w.invitado,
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

revoke all on function aimharder_sync.crear_turno_ocio(bigint, date), aimharder_sync.tras_leer_turno() from public, anon, authenticated;

commit;
