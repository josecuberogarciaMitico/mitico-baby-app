-- Deshace 20261231_cambios_intensivo.sql. Borra la columna baja_desde: antes, revisar si hay bajas apuntadas
-- (select * from public.intensivo_alumnos where baja_desde is not null).
begin;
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
    and not exists (
      select 1
      from public.sesion_alumnos_operativa s
      where s.sesion_id = v_sesion_id
        and s.alumno_id = ia.alumno_id
    );

  return v_sesion_id;
end;
$function$;

drop function if exists public.aplicar_cambios_intensivo_app(jsonb);
drop function if exists public.dejar_curso_intensivo_app(uuid, uuid, date, boolean);
drop function if exists public.volver_curso_intensivo_app(uuid, uuid);
drop function if exists public.bajas_intensivo_app();
alter table public.intensivo_alumnos drop column if exists baja_desde;
commit;
