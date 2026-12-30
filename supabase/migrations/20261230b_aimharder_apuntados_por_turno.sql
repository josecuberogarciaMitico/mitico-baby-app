-- 30/12/2026 · Ver en Entrenamientos los apuntados de cada turno. Aplicada el 30/12 con el sí de Jose.
-- Va DESPUÉS de 20261230_aimharder_espera_e_intensivos.sql.
--  1. lista_automatica_app añade los nombres de los apuntados y de los cancelados de cada turno y, al pedir una semana, los Intensivos.
--  2. Baby y Ocio se leen a 13 días vista (antes 7); más allá de 7 días, cada 3 horas.
-- Solo lectura: no mete ni saca niños, ni crea sesiones, fichas o altas.
-- Rollback: 20261230b_aimharder_apuntados_por_turno_rollback.sql

begin;

create or replace function aimharder_sync.turno_pendiente()
returns table (schedule_id bigint, fecha date)
language sql stable set search_path to 'aimharder_sync', 'pg_temp'
as $function$
  with ahora as (select now() at time zone 'Europe/Madrid' l)
  select c.schedule_id, c.fecha
  from aimharder_sync.clases c
  cross join ahora
  left join aimharder_sync.turno_lectura t on t.schedule_id = c.schedule_id and t.fecha = c.fecha
  where c.fecha between ahora.l::date and ahora.l::date + 13
    -- 13 días para todos: así Entrenamientos enseña también la semana que viene.
    and not c.cancelada
    and c.hora ~ '^\d{1,2}:\d{2}'
    and aimharder_sync.modalidad_de(c.nombre) is not null
    and c.fecha + c.hora::time > ahora.l - interval '15 minutes'
    and t.pending_request_id is null
    and coalesce(t.leido_at, 'epoch'::timestamptz) < now() - case
          when extract(hour from ahora.l) not between 8 and 21 or c.fecha > ahora.l::date + 7 then interval '3 hours'
          when c.fecha <= ahora.l::date + 3 then interval '15 minutes'
          else interval '30 minutes' end
    -- tras un fallo, espera 5, 10… hasta 30 minutos
    and (coalesce(t.intentos, 0) = 0 or t.lanzado_at < now() - least(t.intentos, 6) * interval '5 minutes')
  order by t.leido_at nulls first, c.fecha, c.hora
  limit 1;
$function$;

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
                         or al.nombre_normalizado = public.normalizar_nombre_app(a.nombre)))) order by a.nombre)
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

commit;
