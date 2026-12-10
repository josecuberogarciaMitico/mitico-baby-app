-- 10/12/2026 (Jose): intercambiar el entrenador principal de dos grupos del
-- mismo turno de una vez, sin despublicar ninguno.
--
-- Antes no se podía: para poner a B en el grupo de A, la app exigía que B no
-- estuviera en otro grupo del turno, y en un grupo publicado no se puede dejar
-- el grupo sin entrenador ni un momento.
--
-- Cómo lo hace: cada fila de asignaciones_entrenadores se mueve al otro grupo
-- (cambia grupo_id, no entrenador_id). Así:
--   * no salta el disparador trg_aviso_cambio_principal (solo mira entrenador_id),
--     de modo que no aparecen «grupo retirado / grupo asignado» en la app del
--     entrenador;
--   * no se manda ningún push desde aquí. Si coordinación quiere avisar, la app
--     usa después el aviso de siempre («Avisar cambios y pedir reconfirmación»).
-- p_confirmar = true: los dos quedan «Confirmado» (Jose ya lo ha hablado con ellos).
-- p_confirmar = false: cada uno conserva el estado de confirmación que tenía.
--
-- Mismas protecciones que cambiar_entrenador_grupo_app: solo coordinación, sin
-- reportes ni asistencia real en ninguno de los dos grupos. Además: mismo día y
-- misma franja horaria, y ninguno puede ser 2.º/3.er entrenador del otro grupo.

create or replace function public.intercambiar_entrenadores_grupos_app(
  p_grupo_a uuid,
  p_grupo_b uuid,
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
  v_asig_a uuid;
  v_asig_b uuid;
  v_entr_a uuid;
  v_entr_b uuid;
  v_n integer;
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  if p_grupo_a is null or p_grupo_b is null then raise exception 'Faltan los grupos.'; end if;
  if p_grupo_a = p_grupo_b then raise exception 'Elige dos grupos distintos.'; end if;

  select g.id, g.nombre_grupo, s.fecha, s.hora_inicio, s.hora_fin
    into v_a
  from public.grupos g join public.sesiones s on s.id = g.sesion_id
  where g.id = p_grupo_a and coalesce(g.cancelado, false) = false
  for update of g;
  if not found then raise exception 'No existe el primer grupo.'; end if;

  select g.id, g.nombre_grupo, s.fecha, s.hora_inicio, s.hora_fin
    into v_b
  from public.grupos g join public.sesiones s on s.id = g.sesion_id
  where g.id = p_grupo_b and coalesce(g.cancelado, false) = false
  for update of g;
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

  select count(*) into v_n from public.asignaciones_entrenadores where grupo_id = p_grupo_a;
  if v_n <> 1 then raise exception '% no tiene un único entrenador principal.', coalesce(v_a.nombre_grupo, 'El primer grupo'); end if;
  select count(*) into v_n from public.asignaciones_entrenadores where grupo_id = p_grupo_b;
  if v_n <> 1 then raise exception '% no tiene un único entrenador principal.', coalesce(v_b.nombre_grupo, 'El segundo grupo'); end if;

  select id, entrenador_id into v_asig_a, v_entr_a
  from public.asignaciones_entrenadores where grupo_id = p_grupo_a for update;
  select id, entrenador_id into v_asig_b, v_entr_b
  from public.asignaciones_entrenadores where grupo_id = p_grupo_b for update;

  if v_entr_a = v_entr_b then raise exception 'Los dos grupos tienen el mismo entrenador.'; end if;

  if exists (select 1 from public.grupo_entrenadores_extra_app where grupo_id = p_grupo_b and entrenador_id = v_entr_a)
     or exists (select 1 from public.grupo_entrenadores_extra_app where grupo_id = p_grupo_a and entrenador_id = v_entr_b) then
    raise exception 'Uno de los dos ya es 2.º entrenador del otro grupo. Quítalo de 2.º antes de intercambiar.';
  end if;

  -- Mover cada asignación al otro grupo (no toca entrenador_id: sin avisos automáticos).
  update public.asignaciones_entrenadores set grupo_id = p_grupo_b where id = v_asig_a;
  update public.asignaciones_entrenadores set grupo_id = p_grupo_a where id = v_asig_b;

  if p_confirmar then
    update public.asignaciones_entrenadores
    set estado_confirmacion = 'Confirmado',
        confirmado_at = now(),
        cancelacion_vista = 'No aplica'
    where id in (v_asig_a, v_asig_b);
  end if;

  -- Quién hace cada reporte: lo que era del principal pasa al nuevo principal.
  update public.grupo_reporte_responsable_app
  set entrenador_id = case when grupo_id = p_grupo_a then v_entr_b else v_entr_a end
  where (grupo_id = p_grupo_a and entrenador_id = v_entr_a)
     or (grupo_id = p_grupo_b and entrenador_id = v_entr_b);

  return jsonb_build_object(
    'ok', true,
    'grupo_a', p_grupo_a, 'entrenador_a', v_entr_b,
    'grupo_b', p_grupo_b, 'entrenador_b', v_entr_a,
    'confirmado', coalesce(p_confirmar, false)
  );
end;
$function$;

revoke all on function public.intercambiar_entrenadores_grupos_app(uuid, uuid, boolean) from public, anon;
grant execute on function public.intercambiar_entrenadores_grupos_app(uuid, uuid, boolean) to authenticated;
