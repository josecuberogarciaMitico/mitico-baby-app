-- 07/12/2026 (Jose): «✂️ Partir grupo» desde Trabajo en pista.
-- Parte un grupo de la sesión (Baby, Ocio o Intensivos) en uno nuevo con los
-- niños elegidos, YA con su entrenador, su pista y su punto, y lo publica si el
-- original estaba publicado. La asistencia ya marcada viaja con los niños y NO
-- bloquea poner el entrenador (el grupo es nuevo: no hay reportes ni entrenador
-- anterior). En Intensivos, opcionalmente, repite la división en los días
-- siguientes del mismo intensivo.
--
-- Reutiliza dividir_grupo_sesion_operativa_app (crea y mueve con
-- mover_alumno_grupo_operativa_app: asistencia, responsables, observaciones).
-- Vuelta atrás: supabase/rollback/20261207_partir_grupo_en_pista_rollback.sql

create or replace function public.partir_grupo_un_dia_app(
  p_grupo_id uuid,
  p_alumnos_ids uuid[],
  p_entrenador_id uuid,
  p_pista text
) returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_sesion uuid;
  v_fecha date;
  v_inicio time;
  v_fin time;
  v_nombre_origen text;
  v_publicado boolean;
  v_trabajo text;
  v_prefijo text;
  v_numero int;
  v_nombre text;
  v_nuevo uuid;
  v_pista text := nullif(trim(coalesce(p_pista, '')), '');
  v_punto text;
  v_excepcional boolean := false;
  v_aviso text := null;
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  if p_entrenador_id is null then
    raise exception 'Elige el entrenador del grupo nuevo.';
  end if;
  if v_pista is not null and v_pista not in ('Pequeña', 'Grande', 'Pequeña/Grande') then
    raise exception 'Pista no válida: elige Pequeña, Grande o Pequeña/Grande.';
  end if;

  select g.sesion_id, s.fecha, s.hora_inicio, s.hora_fin, g.nombre_grupo, coalesce(g.publicado, false),
         nullif(trim(coalesce(t.trabajo_diario, '')), '')
    into v_sesion, v_fecha, v_inicio, v_fin, v_nombre_origen, v_publicado, v_trabajo
  from public.grupos g
  join public.sesiones s on s.id = g.sesion_id
  left join public.trabajo_diario_grupo t on t.grupo_id = g.id
  where g.id = p_grupo_id and coalesce(g.cancelado, false) = false;
  if v_sesion is null then
    raise exception 'No encuentro el grupo que quieres partir.';
  end if;

  if public.entrenador_ocupado_sesion_operativa_app(v_sesion, p_entrenador_id, null) then
    raise exception 'Ese entrenador ya lleva otro grupo a esa hora.';
  end if;
  v_excepcional := not public.entrenador_disponible_sesion_operativa_app(v_sesion, p_entrenador_id);

  -- Nombre: Ocio («OCIO DOMINGO · Grupo 3») sigue su numeración; el resto,
  -- «Grupo N · Nivel …» (el disparador de niveles pone el nivel real).
  if v_nombre_origen ~ '^.*· Grupo [0-9]+$' then
    v_prefijo := regexp_replace(v_nombre_origen, '[0-9]+$', '');
    select coalesce(max(nullif(substring(g.nombre_grupo from '([0-9]+)$'), '')::int), 0) + 1
      into v_numero
    from public.grupos g
    where g.sesion_id = v_sesion and coalesce(g.cancelado, false) = false
      and g.nombre_grupo like v_prefijo || '%';
    v_nombre := v_prefijo || v_numero;
  else
    select coalesce(max(nullif(substring(g.nombre_grupo from '^\s*Grupo\s+([0-9]+)'), '')::int), 0) + 1
      into v_numero
    from public.grupos g
    where g.sesion_id = v_sesion and coalesce(g.cancelado, false) = false;
    v_nombre := 'Grupo ' || v_numero || ' · Nivel -';
  end if;

  v_nuevo := public.dividir_grupo_sesion_operativa_app(
    p_grupo_id, p_alumnos_ids, v_nombre, null,
    coalesce(v_trabajo, 'Trabajo diario pendiente de generar.')
  );

  if v_pista is not null then
    update public.grupos set pista = v_pista where id = v_nuevo;
  end if;

  -- Punto libre del turno; si no queda ninguno, el del grupo original.
  v_punto := coalesce(
    public.siguiente_punto_encuentro_libre_app(v_fecha, v_inicio, v_fin, v_nuevo),
    (select nullif(trim(coalesce(punto_encuentro, '')), '') from public.grupos where id = p_grupo_id)
  );
  if v_punto is not null then
    update public.grupos set punto_encuentro = v_punto where id = v_nuevo;
  end if;

  insert into public.asignaciones_entrenadores (
    grupo_id, entrenador_id, estado_confirmacion, cancelacion_vista, confirmado_at, es_excepcional
  ) values (
    v_nuevo, p_entrenador_id, 'Pendiente de confirmar', 'No aplica', null, v_excepcional
  );

  if v_publicado then
    begin
      perform public.publicar_grupo_operativa_segura_app(v_nuevo);
    exception when others then
      v_aviso := sqlerrm;
    end;
  end if;

  return jsonb_build_object(
    'grupo_id', v_nuevo,
    'fecha', v_fecha,
    'nombre', (select nombre_grupo from public.grupos where id = v_nuevo),
    'publicado', (select coalesce(publicado, false) from public.grupos where id = v_nuevo),
    'aviso', v_aviso
  );
end;
$function$;

create or replace function public.partir_grupo_en_pista_app(
  p_grupo_id uuid,
  p_alumnos_ids uuid[],
  p_entrenador_id uuid,
  p_pista text,
  p_dias_siguientes boolean default false
) returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_sesion uuid;
  v_dia record;
  v_res jsonb := '[]'::jsonb;
  v_grupo_dia uuid;
  v_ids uuid[];
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  if p_alumnos_ids is null or array_length(p_alumnos_ids, 1) is null then
    raise exception 'Elige qué niños pasan al grupo nuevo.';
  end if;

  select sesion_id into v_sesion from public.grupos where id = p_grupo_id;

  v_res := v_res || jsonb_build_array(
    public.partir_grupo_un_dia_app(p_grupo_id, p_alumnos_ids, p_entrenador_id, p_pista)
  );

  if coalesce(p_dias_siguientes, false) then
    for v_dia in
      select d2.sesion_id, d2.fecha
      from public.intensivo_dias d1
      join public.intensivo_dias d2
        on d2.intensivo_id = d1.intensivo_id and d2.numero_dia > d1.numero_dia
      where d1.sesion_id = v_sesion and d2.sesion_id is not null
      order by d2.numero_dia
    loop
      -- Grupo de ese día donde está el primero de los niños elegidos.
      select ga.grupo_id into v_grupo_dia
      from public.grupo_alumnos ga
      join public.grupos g on g.id = ga.grupo_id and coalesce(g.cancelado, false) = false
      where g.sesion_id = v_dia.sesion_id and ga.alumno_id = p_alumnos_ids[1]
      limit 1;
      if v_grupo_dia is null then
        v_res := v_res || jsonb_build_array(jsonb_build_object('fecha', v_dia.fecha, 'aviso', 'El primer niño no está en ningún grupo ese día.'));
        continue;
      end if;

      select array_agg(ga.alumno_id) into v_ids
      from public.grupo_alumnos ga
      where ga.grupo_id = v_grupo_dia and ga.alumno_id = any(p_alumnos_ids);

      begin
        v_res := v_res || jsonb_build_array(
          public.partir_grupo_un_dia_app(v_grupo_dia, v_ids, p_entrenador_id, p_pista)
        );
      exception when others then
        v_res := v_res || jsonb_build_array(jsonb_build_object('fecha', v_dia.fecha, 'aviso', sqlerrm));
      end;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'dias', v_res);
end;
$function$;

revoke all on function public.partir_grupo_un_dia_app(uuid, uuid[], uuid, text) from public, anon;
revoke all on function public.partir_grupo_en_pista_app(uuid, uuid[], uuid, text, boolean) from public, anon;
grant execute on function public.partir_grupo_un_dia_app(uuid, uuid[], uuid, text) to authenticated;
grant execute on function public.partir_grupo_en_pista_app(uuid, uuid[], uuid, text, boolean) to authenticated;
