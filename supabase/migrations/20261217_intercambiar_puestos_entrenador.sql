-- 17/12/2026 (Jose): «no me deja cambiar el segundo entrenador».
-- Intercambiar cualquier puesto de entrenador entre dos grupos del mismo turno
-- (principal ↔ principal, principal ↔ 2.º, 2.º ↔ 2.º) o, dentro del mismo grupo,
-- el principal con su 2.º. Sin despublicar.
--
-- Antes solo se podía intercambiar el principal (intercambiar_entrenadores_grupos_app)
-- y el 2.º solo podía cambiarse por alguien LIBRE del turno; si todos los
-- disponibles ya estaban en otro grupo, el menú decía «Nadie libre».
--
-- Igual que el intercambio del 10/12:
--   * mismo puesto: la fila se mueve de grupo (cambia grupo_id, no entrenador_id),
--     así no salen avisos automáticos «grupo retirado / grupo asignado»;
--   * puestos distintos (principal ↔ 2.º): hay que cambiar entrenador_id, y los
--     avisos automáticos que genera el disparador en esta misma operación se
--     borran al final, para que el resultado sea el mismo (sin avisos);
--   * no se manda ningún push desde aquí. Si coordinación quiere avisar, la app
--     usa después el aviso de siempre («Avisar cambios y pedir reconfirmación»).
-- p_confirmar = true: los dos quedan «Confirmado» (Jose ya lo ha hablado con ellos).
-- p_confirmar = false: cada uno conserva el estado de confirmación que tenía.
--
-- Protecciones: solo coordinación; sin reportes ni asistencia real en los grupos;
-- mismo día y franja; nadie puede quedar dos veces en el mismo grupo.
-- El 3.er entrenador no se toca.

create or replace function public.intercambiar_puestos_entrenador_app(
  p_grupo_a uuid,
  p_rol_a text,
  p_grupo_b uuid,
  p_rol_b text,
  p_confirmar boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_a record;
  v_b record;
  v_fila_a uuid;
  v_fila_b uuid;
  v_entr_a uuid;
  v_entr_b uuid;
  v_n integer;
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  if p_grupo_a is null or p_grupo_b is null then raise exception 'Faltan los grupos.'; end if;
  if p_rol_a not in ('principal', 'segundo') or p_rol_b not in ('principal', 'segundo') then
    raise exception 'Puesto no válido (principal o segundo).';
  end if;
  if p_grupo_a = p_grupo_b and p_rol_a = p_rol_b then
    raise exception 'Elige dos puestos distintos.';
  end if;

  select g.id, g.nombre_grupo, s.fecha, s.hora_inicio, s.hora_fin into v_a
  from public.grupos g join public.sesiones s on s.id = g.sesion_id
  where g.id = p_grupo_a and coalesce(g.cancelado, false) = false
  for update of g;
  if not found then raise exception 'No existe el primer grupo.'; end if;

  select g.id, g.nombre_grupo, s.fecha, s.hora_inicio, s.hora_fin into v_b
  from public.grupos g join public.sesiones s on s.id = g.sesion_id
  where g.id = p_grupo_b and coalesce(g.cancelado, false) = false;
  if not found then raise exception 'No existe el segundo grupo.'; end if;

  if v_a.fecha <> v_b.fecha or v_a.hora_inicio <> v_b.hora_inicio or v_a.hora_fin <> v_b.hora_fin then
    raise exception 'Solo se pueden intercambiar entrenadores de grupos del mismo día y la misma hora.';
  end if;

  if exists (select 1 from public.reportes r where r.grupo_id in (p_grupo_a, p_grupo_b)) then
    raise exception 'No se puede intercambiar: uno de los grupos ya tiene reportes.';
  end if;
  if exists (
    select 1 from public.grupo_alumnos ga
    where ga.grupo_id in (p_grupo_a, p_grupo_b)
      and lower(trim(coalesce(ga.estado_asistencia, 'Pendiente'))) in ('presente', 'ausente')
  ) then
    raise exception 'No se puede intercambiar: uno de los grupos ya tiene asistencia real.';
  end if;

  -- Puesto A
  if p_rol_a = 'principal' then
    select count(*) into v_n from public.asignaciones_entrenadores where grupo_id = p_grupo_a;
    if v_n <> 1 then raise exception '% no tiene un único entrenador principal.', coalesce(v_a.nombre_grupo, 'El primer grupo'); end if;
    select id, entrenador_id into v_fila_a, v_entr_a from public.asignaciones_entrenadores where grupo_id = p_grupo_a for update;
  else
    select id, entrenador_id into v_fila_a, v_entr_a from public.grupo_entrenadores_extra_app
    where grupo_id = p_grupo_a and rol is distinct from 'tercero'
    order by created_at nulls last, id limit 1 for update;
    if v_fila_a is null then raise exception '% no tiene 2.º entrenador.', coalesce(v_a.nombre_grupo, 'El primer grupo'); end if;
  end if;

  -- Puesto B
  if p_rol_b = 'principal' then
    select count(*) into v_n from public.asignaciones_entrenadores where grupo_id = p_grupo_b;
    if v_n <> 1 then raise exception '% no tiene un único entrenador principal.', coalesce(v_b.nombre_grupo, 'El segundo grupo'); end if;
    select id, entrenador_id into v_fila_b, v_entr_b from public.asignaciones_entrenadores where grupo_id = p_grupo_b for update;
  else
    select id, entrenador_id into v_fila_b, v_entr_b from public.grupo_entrenadores_extra_app
    where grupo_id = p_grupo_b and rol is distinct from 'tercero'
    order by created_at nulls last, id limit 1 for update;
    if v_fila_b is null then raise exception '% no tiene 2.º entrenador.', coalesce(v_b.nombre_grupo, 'El segundo grupo'); end if;
  end if;

  if v_entr_a is null or v_entr_b is null then raise exception 'Falta entrenador en uno de los puestos.'; end if;
  if v_entr_a = v_entr_b then raise exception 'Es el mismo entrenador.'; end if;

  -- Nadie puede quedar dos veces en el mismo grupo (incluido el 3.er entrenador).
  if p_grupo_a <> p_grupo_b and (
       exists (select 1 from public.asignaciones_entrenadores where grupo_id = p_grupo_a and entrenador_id = v_entr_b)
    or exists (select 1 from public.grupo_entrenadores_extra_app where grupo_id = p_grupo_a and entrenador_id = v_entr_b)
    or exists (select 1 from public.asignaciones_entrenadores where grupo_id = p_grupo_b and entrenador_id = v_entr_a)
    or exists (select 1 from public.grupo_entrenadores_extra_app where grupo_id = p_grupo_b and entrenador_id = v_entr_a)
  ) then
    raise exception 'Uno de los dos ya está en el otro grupo. Quítalo de allí antes de intercambiar.';
  end if;

  if p_rol_a = p_rol_b then
    -- Mismo puesto en grupos distintos: mover cada fila al otro grupo (sin avisos automáticos).
    if p_rol_a = 'principal' then
      update public.asignaciones_entrenadores set grupo_id = p_grupo_b where id = v_fila_a;
      update public.asignaciones_entrenadores set grupo_id = p_grupo_a where id = v_fila_b;
    else
      update public.grupo_entrenadores_extra_app set grupo_id = p_grupo_b where id = v_fila_a;
      update public.grupo_entrenadores_extra_app set grupo_id = p_grupo_a where id = v_fila_b;
    end if;
  else
    -- Principal ↔ 2.º: cada fila se queda en su sitio y cambia de entrenador.
    if p_rol_a = 'principal' then
      update public.asignaciones_entrenadores set entrenador_id = v_entr_b where id = v_fila_a;
      update public.grupo_entrenadores_extra_app set entrenador_id = v_entr_a where id = v_fila_b;
    else
      update public.grupo_entrenadores_extra_app set entrenador_id = v_entr_b where id = v_fila_a;
      update public.asignaciones_entrenadores set entrenador_id = v_entr_a where id = v_fila_b;
    end if;
    -- Quitar los avisos automáticos que acaba de crear el disparador (now() = esta transacción).
    delete from public.avisos_cambio_grupo_app
    where created_at = now()
      and grupo_id in (p_grupo_a, p_grupo_b)
      and entrenador_id in (v_entr_a, v_entr_b)
      and tipo in ('grupo_retirado', 'grupo_asignado');
  end if;

  if p_confirmar then
    update public.asignaciones_entrenadores
    set estado_confirmacion = 'Confirmado', confirmado_at = now(), cancelacion_vista = 'No aplica'
    where grupo_id in (p_grupo_a, p_grupo_b) and entrenador_id in (v_entr_a, v_entr_b);
    update public.grupo_entrenadores_extra_app
    set estado_confirmacion = 'Confirmado', confirmado_at = now()
    where grupo_id in (p_grupo_a, p_grupo_b) and entrenador_id in (v_entr_a, v_entr_b);
  end if;

  -- Quién hace cada reporte: lo que era de uno pasa al que ocupa ahora su puesto.
  if p_grupo_a = p_grupo_b then
    update public.grupo_reporte_responsable_app
    set entrenador_id = case when entrenador_id = v_entr_a then v_entr_b else v_entr_a end
    where grupo_id = p_grupo_a and entrenador_id in (v_entr_a, v_entr_b);
  else
    update public.grupo_reporte_responsable_app
    set entrenador_id = case when grupo_id = p_grupo_a then v_entr_b else v_entr_a end
    where (grupo_id = p_grupo_a and entrenador_id = v_entr_a)
       or (grupo_id = p_grupo_b and entrenador_id = v_entr_b);
  end if;

  return jsonb_build_object(
    'ok', true,
    'grupo_a', p_grupo_a, 'rol_a', p_rol_a, 'entrenador_a', v_entr_b,
    'grupo_b', p_grupo_b, 'rol_b', p_rol_b, 'entrenador_b', v_entr_a,
    'confirmado', coalesce(p_confirmar, false)
  );
end;
$function$;

revoke all on function public.intercambiar_puestos_entrenador_app(uuid, text, uuid, text, boolean) from public, anon;
grant execute on function public.intercambiar_puestos_entrenador_app(uuid, text, uuid, text, boolean) to authenticated;
