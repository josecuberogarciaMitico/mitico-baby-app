-- 30/12/2026 · Lista de espera e Intensivos (fase 2). NO APLICAR sin el visto bueno de Jose.
-- Va DESPUÉS de 20261229_aimharder_lista_por_turno.sql.
--
--  1. Lista de espera: la pantalla sabe qué sesión abrir para buscar hueco y si Jose ya
--     ha puesto al niño en ese turno o en otro. No añade a nadie: eso lo confirma Jose
--     con el recomendador de siempre («Alumno fuera de plazo»).
--  2. Intensivos: lee los turnos de los próximos 13 días y dice quién está en AimHarder
--     y no en el intensivo. Solo lectura: no crea fichas, altas ni inscripciones.
--
-- Rollback: 20261230_aimharder_espera_e_intensivos_rollback.sql

begin;

do $guard$
begin
  if to_regprocedure('aimharder_sync.lista_automatica_modo()') is null then
    raise exception 'Falta aplicar antes 20261229_aimharder_lista_por_turno.sql.';
  end if;
end $guard$;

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
    -- Baby y Ocio, 7 días; Intensivos, 13: así da tiempo a enviar el Alta/Test.
    and (c.fecha <= ahora.l::date + 7 or aimharder_sync.modalidad_de(c.nombre) = 'INTENSIVOS')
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

-- ¿Jose ya ha colocado a este niño en espera? En ese mismo turno, o esa semana en otro
-- donde no tiene reserva (si la tiene, es su clase normal y no cuenta).
create or replace function aimharder_sync.espera_puesta_en(p_cid bigint, p_nombre text, p_fecha date, p_hora text, p_modalidad text)
returns jsonb language sql stable set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
  select jsonb_build_object('fecha', to_char(o.fecha, 'YYYY-MM-DD'), 'hora', to_char(o.hora_inicio, 'HH24:MI'), 'modalidad', upper(m.codigo), 'mismo', q.mismo)
  from public.sesion_alumnos_operativa s
  join public.sesiones o on o.id = s.sesion_id
  join public.modalidades m on m.id = o.modalidad_id
  join public.alumnos a on a.id = s.alumno_id
  left join aimharder_sync.alumno_vinculo v on v.alumno_id = s.alumno_id
  cross join lateral (select o.fecha = p_fecha and to_char(o.hora_inicio, 'HH24:MI') = p_hora and upper(m.codigo) = p_modalidad as mismo) q
  where o.fecha between p_fecha - (extract(isodow from p_fecha)::int - 1) and p_fecha - (extract(isodow from p_fecha)::int - 1) + 6
    and upper(m.codigo) in ('BABY', 'OCIO') and o.estado <> 'Cancelado'
    and ((p_cid is not null and v.cid = p_cid) or a.nombre_normalizado = public.normalizar_nombre_app(p_nombre))
    and (q.mismo or (
      not exists (select 1 from aimharder_sync.reservas r
                  where r.cid = coalesce(v.cid, p_cid) and r.dia = o.fecha and r.hora = to_char(o.hora_inicio, 'HH24:MI')
                    and aimharder_sync.modalidad_de(r.clase) = upper(m.codigo))
      and not exists (select 1 from aimharder_sync.invitados i
                  where i.dia = o.fecha and i.hora = to_char(o.hora_inicio, 'HH24:MI')
                    and aimharder_sync.modalidad_de(i.actividad) = upper(m.codigo)
                    and aimharder_sync.invitado_coincide(concat_ws(' ', i.nombre, i.apellido1, i.apellido2), a.nombre_completo))))
  order by q.mismo desc, o.fecha, o.hora_inicio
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
        and aimharder_sync.modalidad_de(c.nombre) in ('BABY', 'OCIO')), '[]'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'alumno', k.alumno, 'accion', k.accion, 'hechoAt', k.hecho_at,
               'fecha', to_char(s.fecha, 'YYYY-MM-DD'), 'hora', to_char(s.hora_inicio, 'HH24:MI'), 'modalidad', upper(m.codigo)) order by k.id desc)
      from aimharder_sync.cambio_auto k
      join public.sesiones s on s.id = k.sesion_id
      join public.modalidades m on m.id = s.modalidad_id
      where s.fecha >= v_hoy and k.hecho_at > now() - interval '24 hours'), '[]'::jsonb));
end $function$;

-- Quién está apuntado en AimHarder a un intensivo abierto y no está en la app.
create or replace function public.intensivos_nuevos_app()
returns jsonb language plpgsql stable security definer set search_path to 'aimharder_sync', 'public', 'pg_temp'
as $function$
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para ver los nuevos de Intensivos.';
  end if;
  return coalesce((
    with turno as (
      select i.id intensivo_id, i.nombre intensivo, c.fecha, c.schedule_id, t.leido_at
      from public.intensivos i
      join public.intensivo_dias d on d.intensivo_id = i.id
      join aimharder_sync.clases c on c.fecha = d.fecha and c.hora = to_char(d.hora_inicio, 'HH24:MI')
        and not c.cancelada and aimharder_sync.modalidad_de(c.nombre) = 'INTENSIVOS'
      join aimharder_sync.turno_lectura t on t.schedule_id = c.schedule_id and t.fecha = c.fecha and t.leido_at is not null
      where i.estado <> 'Cerrado' and c.fecha + c.hora::time > now() at time zone 'Europe/Madrid'
    ), nino as (
      select distinct on (x.intensivo_id, public.normalizar_nombre_app(a.nombre))
        x.intensivo_id, a.nombre, a.invitado, a.cid, a.reservada_at, x.fecha, x.schedule_id
      from turno x cross join lateral aimharder_sync.asistentes_clase(x.fecha, x.schedule_id) a
      where a.activo
      order by x.intensivo_id, public.normalizar_nombre_app(a.nombre), x.fecha
    ), ficha as (
      select n.*, f.id alumno_id,
        coalesce(not (not coalesce(f.activo, true) and f.estado_ficha = 'revisar' and f.semilla_temporada_origen is null), false) conocido
      from nino n
      left join lateral (
        select al.* from public.alumnos al
        where al.id = (select v.alumno_id from aimharder_sync.alumno_vinculo v where v.cid = n.cid)
           or al.nombre_normalizado = public.normalizar_nombre_app(n.nombre)
        order by case when al.id = (select v.alumno_id from aimharder_sync.alumno_vinculo v where v.cid = n.cid) then 0 else 1 end,
          case when coalesce(al.activo, true) then 0 else 1 end, al.created_at desc
        limit 1) f on true
    ), nuevo as (
      select f.* from ficha f
      where not exists (
        -- ya inscrito (o recuperando) en este intensivo o en otro que comparte ese turno
        select 1 from turno y
        join (select intensivo_id, alumno_id from public.intensivo_alumnos
              union all select intensivo_destino_id, alumno_id from public.intensivo_recuperaciones where intensivo_destino_id is not null) ia
          on ia.intensivo_id = y.intensivo_id
        join public.alumnos al on al.id = ia.alumno_id
        where y.schedule_id = f.schedule_id and y.fecha = f.fecha
          and (al.id = f.alumno_id or al.nombre_normalizado = public.normalizar_nombre_app(f.nombre)
            or (f.invitado and aimharder_sync.invitado_coincide(f.nombre, al.nombre_completo))))
    )
    select jsonb_agg(jsonb_build_object(
      'intensivoId', z.intensivo_id, 'intensivo', z.intensivo, 'leidoAt', z.leido_at,
      'apuntados', (select count(*) from nino n where n.intensivo_id = z.intensivo_id),
      'nuevos', coalesce((
        select jsonb_agg(jsonb_build_object('nombre', n.nombre, 'invitado', n.invitado,
          'alumnoId', case when n.conocido then n.alumno_id end,
          'alta', (select a.estado from public.altas_nivel_inicial_app a
                   where public.normalizar_nombre_app(a.nombre_completo) = public.normalizar_nombre_app(n.nombre)
                     and a.creado_at > now() - interval '120 days' order by a.creado_at desc limit 1),
          'desde', to_char(n.reservada_at, 'YYYY-MM-DD"T"HH24:MI')) order by n.conocido, n.nombre)
        from nuevo n where n.intensivo_id = z.intensivo_id), '[]'::jsonb)) order by z.fecha, z.intensivo)
    from (select intensivo_id, intensivo, min(leido_at) leido_at, min(fecha) fecha from turno group by 1, 2) z), '[]'::jsonb);
end $function$;

revoke all on function aimharder_sync.espera_puesta_en(bigint, text, date, text, text) from public, anon, authenticated;
revoke all on function public.intensivos_nuevos_app() from public, anon;
grant execute on function public.intensivos_nuevos_app() to authenticated, service_role;

commit;
