-- Deja aplicar_turno como en 20261229.
begin;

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

-- Los grupos ya montados se quedan como grupos normales.
drop function if exists aimharder_sync.montar_grupos_ocio(uuid);
drop table if exists aimharder_sync.grupo_fijo;
alter table aimharder_sync.reserva_aplicada drop column if exists colocado_at;

commit;
