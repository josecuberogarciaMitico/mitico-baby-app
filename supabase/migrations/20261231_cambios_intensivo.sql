-- 31/12/2026 · Cambiar los grupos de un intensivo en un solo sitio. Lo pide Jose (31/12).
-- Tres funciones nuevas y una columna. No cambia las funciones que usan Paco, Trabajo en pista, Baby u Ocio:
-- las llama por dentro. La única función existente que se toca es preparar_sesion_operativa_intensivo_dia_app,
-- con una condición más: no volver a apuntar al día a un niño que ha dejado el curso.
-- Rollback: 20261231_cambios_intensivo_rollback.sql

begin;

-- Primer día que ya no viene. Vacío = sigue en el curso. No se apunta como falta, para no estropear la asistencia.
alter table public.intensivo_alumnos add column if not exists baja_desde date;

-- Aplica una lista de cambios de varios días en una sola operación: o se guardan todos o ninguno.
-- Cada cambio: { dia, tipo, … }. Tipos: mover, meter, grupo_nuevo, juntar, entrenador.
create or replace function public.aplicar_cambios_intensivo_app(p_cambios jsonb)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  c jsonb;
  v_alumno uuid;
  v_alumnos uuid[];
  v_origen uuid;
  v_destino uuid;
  v_grupo uuid;
  v_grupos uuid[] := '{}';
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  if jsonb_typeof(p_cambios) is distinct from 'array' or jsonb_array_length(p_cambios) = 0 then
    raise exception 'No hay ningún cambio que guardar.';
  end if;
  if jsonb_array_length(p_cambios) > 60 then
    raise exception 'Demasiados cambios a la vez.';
  end if;

  for c in select value from jsonb_array_elements(p_cambios) loop
    v_origen := nullif(c->>'origen', '')::uuid;
    v_destino := nullif(c->>'destino', '')::uuid;
    v_alumno := nullif(c->>'alumno_id', '')::uuid;
    begin
      -- Solo grupos de días de intensivo.
      if not exists (
        select 1 from public.grupos g join public.intensivo_dias d on d.sesion_id = g.sesion_id
        where g.id = coalesce(v_origen, v_destino)
      ) then
        raise exception 'El grupo ya no existe o no es de un intensivo. Actualiza y vuelve a probar.';
      end if;

      if c->>'tipo' = 'mover' then
        perform public.mover_alumno_grupo_operativa_app(v_alumno, v_origen, v_destino);
        -- Si está recuperando, su recuperación sigue apuntando al grupo donde está.
        update public.intensivo_recuperaciones set grupo_destino_id = v_destino
        where grupo_destino_id = v_origen and alumno_id = v_alumno;
        v_grupos := v_grupos || v_origen || v_destino;

      elsif c->>'tipo' = 'meter' then
        perform public.incorporar_alumno_fuera_plazo_grupo_app(
          (select sesion_id from public.grupos where id = v_destino), v_destino, v_alumno, c->>'nombre', c->>'nivel');
        v_grupos := v_grupos || v_destino;

      elsif c->>'tipo' = 'grupo_nuevo' then
        v_alumnos := array(select x::uuid from jsonb_array_elements_text(c->'alumnos') x);
        v_grupo := public.dividir_grupo_sesion_operativa_app(
          v_origen, v_alumnos, c->>'nombre', c->>'nivel', 'Trabajo diario pendiente de generar.');
        update public.intensivo_recuperaciones set grupo_destino_id = v_grupo
        where grupo_destino_id = v_origen and alumno_id = any(v_alumnos);
        v_grupos := v_grupos || v_origen || v_grupo;

      elsif c->>'tipo' = 'juntar' then
        -- Los niños de «origen» pasan a «destino», que se queda con su entrenador. «origen» desaparece.
        if exists (select 1 from public.reportes where grupo_id = v_origen) then
          raise exception 'Uno de los grupos ya tiene reportes: ese día no se puede juntar.';
        end if;
        for v_alumno in
          select alumno_id from public.grupo_alumnos where grupo_id = v_origen order by orden nulls last, created_at
        loop
          perform public.mover_alumno_grupo_operativa_app(v_alumno, v_origen, v_destino);
          update public.intensivo_recuperaciones set grupo_destino_id = v_destino
          where grupo_destino_id = v_origen and alumno_id = v_alumno;
        end loop;
        perform public.borrar_grupo_sesion_operativa_app(v_origen);
        v_grupos := v_grupos || v_destino;

      elsif c->>'tipo' = 'entrenador' then
        if coalesce((c->>'excepcional')::boolean, false) then
          perform public.cambiar_entrenador_grupo_excepcional_app(v_destino, (c->>'entrenador_id')::uuid);
        else
          perform public.cambiar_entrenador_grupo_app(v_destino, (c->>'entrenador_id')::uuid);
        end if;

      else
        raise exception 'Tipo de cambio desconocido.';
      end if;
    exception when raise_exception then
      raise exception '%: %', coalesce(nullif(c->>'dia', ''), 'Intensivo'), sqlerrm;
    end;
  end loop;

  -- Grupos cuyo Trabajo diario hay que rehacer (los borrados no).
  return jsonb_build_object('ok', true, 'grupos', coalesce((
    select jsonb_agg(jsonb_build_object('grupo_id', g.id, 'sesion_id', g.sesion_id))
    from public.grupos g where g.id = any(v_grupos)), '[]'::jsonb));
end;
$function$;

-- Un niño deja el curso desde un día. Conserva lo anterior (asistencia y reportes) y libera los días que quedan.
create or replace function public.dejar_curso_intensivo_app(
  p_intensivo_id uuid, p_alumno_id uuid, p_desde date, p_debe_dias boolean)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  v_nombre text;
  v_dias integer;
  v_grupos uuid[];
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  select a.nombre_completo into v_nombre
  from public.intensivo_alumnos ia join public.alumnos a on a.id = ia.alumno_id
  where ia.intensivo_id = p_intensivo_id and ia.alumno_id = p_alumno_id and ia.baja_desde is null
  for update of ia;
  if v_nombre is null then raise exception 'Ese niño no está apuntado al curso o ya lo había dejado.'; end if;

  select count(*) into v_dias from public.intensivo_dias where intensivo_id = p_intensivo_id and fecha >= p_desde;
  if p_desde is null or v_dias = 0 then raise exception 'Al curso no le quedan días.'; end if;

  if exists (
    select 1 from public.intensivo_dias d join public.grupos g on g.sesion_id = d.sesion_id
    join public.reportes r on r.grupo_id = g.id and r.alumno_id = p_alumno_id
    where d.intensivo_id = p_intensivo_id and d.fecha >= p_desde
  ) or exists (
    select 1 from public.intensivo_dias d join public.grupos g on g.sesion_id = d.sesion_id
    join public.grupo_alumnos ga on ga.grupo_id = g.id and ga.alumno_id = p_alumno_id and ga.estado_asistencia = 'Presente'
    where d.intensivo_id = p_intensivo_id and d.fecha >= p_desde
  ) then
    raise exception 'Ya tiene asistencia o reporte en uno de esos días. Elige que lo deje desde el día siguiente.';
  end if;

  select coalesce(array_agg(g.id), '{}') into v_grupos
  from public.intensivo_dias d join public.grupos g on g.sesion_id = d.sesion_id
  join public.grupo_alumnos ga on ga.grupo_id = g.id and ga.alumno_id = p_alumno_id
  where d.intensivo_id = p_intensivo_id and d.fecha >= p_desde;

  delete from public.grupo_reporte_responsable_app where grupo_id = any(v_grupos) and alumno_id = p_alumno_id;
  delete from public.asistencias where grupo_id = any(v_grupos) and alumno_id = p_alumno_id;
  delete from public.grupo_alumnos where grupo_id = any(v_grupos) and alumno_id = p_alumno_id;
  update public.grupos g set observaciones_importantes = (
    select nullif(string_agg(t.linea, E'\n' order by t.orden), '')
    from regexp_split_to_table(coalesce(g.observaciones_importantes, ''), E'\n') with ordinality as t(linea, orden)
    where upper(trim(split_part(t.linea, ':', 1))) <> upper(trim(v_nombre)))
  where g.id = any(v_grupos);
  delete from public.sesion_alumnos_operativa s using public.intensivo_dias d
  where s.sesion_id = d.sesion_id and d.intensivo_id = p_intensivo_id and d.fecha >= p_desde and s.alumno_id = p_alumno_id;

  if coalesce(p_debe_dias, false) then
    insert into public.intensivo_recuperaciones(intensivo_origen_id, intensivo_dia_origen_id, alumno_id, estado)
    select p_intensivo_id, d.id, p_alumno_id, 'Pendiente valorar'
    from public.intensivo_dias d where d.intensivo_id = p_intensivo_id and d.fecha >= p_desde
    on conflict (intensivo_dia_origen_id, alumno_id) where intensivo_dia_origen_id is not null do nothing;
  end if;

  update public.intensivo_alumnos set baja_desde = p_desde
  where intensivo_id = p_intensivo_id and alumno_id = p_alumno_id;

  return jsonb_build_object('ok', true, 'dias', v_dias, 'grupos', coalesce((
    select jsonb_agg(jsonb_build_object('grupo_id', g.id, 'sesion_id', g.sesion_id))
    from public.grupos g where g.id = any(v_grupos)), '[]'::jsonb));
end;
$function$;

-- Deshacer: vuelve al curso, sin grupo (sale como «sin colocar»). Quita los días debidos que no se hubieran usado.
create or replace function public.volver_curso_intensivo_app(p_intensivo_id uuid, p_alumno_id uuid)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_desde date;
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  select baja_desde into v_desde from public.intensivo_alumnos
  where intensivo_id = p_intensivo_id and alumno_id = p_alumno_id for update;
  if v_desde is null then raise exception 'Ese niño no había dejado el curso.'; end if;
  delete from public.intensivo_recuperaciones r using public.intensivo_dias d
  where r.intensivo_dia_origen_id = d.id and d.intensivo_id = p_intensivo_id and d.fecha >= v_desde
    and r.alumno_id = p_alumno_id and r.estado = 'Pendiente valorar' and r.grupo_destino_id is null
    and not exists (select 1 from public.intensivo_asistencias a
      where a.intensivo_dia_id = d.id and a.alumno_id = p_alumno_id and a.falta_genera_recuperacion);
  update public.intensivo_alumnos set baja_desde = null
  where intensivo_id = p_intensivo_id and alumno_id = p_alumno_id;
end;
$function$;

create or replace function public.bajas_intensivo_app()
returns table(intensivo_id uuid, alumno_id uuid, baja_desde date)
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;
  return query select ia.intensivo_id, ia.alumno_id, ia.baja_desde
  from public.intensivo_alumnos ia where ia.baja_desde is not null;
end;
$function$;

-- Igual que hoy, con una condición más (la marcada con 31/12).
CREATE OR REPLACE FUNCTION public.preparar_sesion_operativa_intensivo_dia_app(p_intensivo_dia_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_intensivo_id uuid;
  v_sesion_id uuid;
  v_orden integer;
begin
  if not public.es_coordinacion_operativa_app() then
    raise exception 'No tienes permiso para realizar esta acción operativa.';
  end if;

  select d.intensivo_id
    into v_intensivo_id
  from public.intensivo_dias d
  where d.id = p_intensivo_dia_id;

  if v_intensivo_id is null then
    raise exception 'No existe el día de intensivo.';
  end if;

  v_sesion_id := public.preparar_sesion_intensivo_dia_app(p_intensivo_dia_id);

  select coalesce(max(s.orden), 0)
    into v_orden
  from public.sesion_alumnos_operativa s
  where s.sesion_id = v_sesion_id;

  insert into public.sesion_alumnos_operativa(
    sesion_id, alumno_id, orden, estado_en_listado,
    nivel_usado_id, origen_nivel, observacion, created_at
  )
  select
    v_sesion_id,
    ia.alumno_id,
    v_orden + row_number() over (order by a.nombre_completo),
    'CONOCIDO',
    coalesce(a.nivel_actual_id, a.nivel_estimado_id),
    'Intensivo · inscrito en el curso',
    null,
    now()
  from public.intensivo_alumnos ia
  join public.alumnos a on a.id = ia.alumno_id
  where ia.intensivo_id = v_intensivo_id
    -- 31/12: quien ha dejado el curso no vuelve a los días posteriores.
    and (ia.baja_desde is null or ia.baja_desde > (select d.fecha from public.intensivo_dias d where d.id = p_intensivo_dia_id))
    and not exists (
      select 1
      from public.sesion_alumnos_operativa s
      where s.sesion_id = v_sesion_id
        and s.alumno_id = ia.alumno_id
    );

  return v_sesion_id;
end;
$function$;

revoke all on function public.aplicar_cambios_intensivo_app(jsonb) from public, anon;
grant execute on function public.aplicar_cambios_intensivo_app(jsonb) to authenticated, service_role;
revoke all on function public.dejar_curso_intensivo_app(uuid, uuid, date, boolean) from public, anon;
grant execute on function public.dejar_curso_intensivo_app(uuid, uuid, date, boolean) to authenticated, service_role;
revoke all on function public.volver_curso_intensivo_app(uuid, uuid) from public, anon;
grant execute on function public.volver_curso_intensivo_app(uuid, uuid) to authenticated, service_role;
revoke all on function public.bajas_intensivo_app() from public, anon;
grant execute on function public.bajas_intensivo_app() to authenticated, service_role;

commit;
