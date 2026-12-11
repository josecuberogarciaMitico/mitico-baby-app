-- Deshace 20261211_quitar_copia_semanal_antigua.sql: vuelve a crear las 6
-- funciones de la copia semanal antigua exactamente como estaban en producción
-- el 11/12/2026 (sacadas con pg_get_functiondef), con los mismos permisos.
-- Para que el botón vuelva a aparecer hay que revertir también el cambio de la app.

CREATE OR REPLACE FUNCTION public.obtener_backup_semanal_app(p_semana_inicio date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_temporada text;
begin
  if not (public.es_coordinador_jefe_app() or public.es_consulta_lectura_app()) then
    raise exception 'No tienes permiso para generar backups.';
  end if;

  if p_semana_inicio is null then
    raise exception 'La semana es obligatoria.';
  end if;

  select t.nombre
  into v_temporada
  from public.temporadas t
  where t.activa = true
  order by t.created_at desc
  limit 1;

  if v_temporada is null then
    raise exception 'No hay temporada activa.';
  end if;

  return jsonb_build_object(
    'formato', 'MITICO_BACKUP_SEMANAL_V1',
    'version', 1,
    'generado_at', now(),
    'temporada', v_temporada,
    'semana_inicio', p_semana_inicio,
    'semana_fin', p_semana_inicio + 6,
    'tipo', 'snapshot_operativa_completa',
    'datos', jsonb_build_object(
      'alertas', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.alertas x
      ),
      'alumnos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.alumnos x
      ),
      'asignaciones_entrenadores', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.asignaciones_entrenadores x
      ),
      'asistencias', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.asistencias x
      ),
      'cierre_reportes_entrenador', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.cierre_reportes_entrenador x
      ),
      'cobros_ajustes_entrenador', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.cobros_ajustes_entrenador x
      ),
      'cobros_entrenos_manuales', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.cobros_entrenos_manuales x
      ),
      'cobros_estado_mensual_entrenador', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.cobros_estado_mensual_entrenador x
      ),
      'cobros_meses', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.cobros_meses x
      ),
      'disponibilidad_respuestas_editor', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.disponibilidad_respuestas_editor x
      ),
      'disponibilidad_semanas_editor', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.disponibilidad_semanas_editor x
      ),
      'disponibilidad_turnos_editor', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.disponibilidad_turnos_editor x
      ),
      'grupo_alumnos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.grupo_alumnos x
      ),
      'grupo_entrenadores_extra_app', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.grupo_entrenadores_extra_app x
      ),
      'grupo_reporte_responsable_app', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.grupo_reporte_responsable_app x
      ),
      'grupos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.grupos x
      ),
      'informes_resumen', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.informes_resumen x
      ),
      'intensivo_alumnos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.intensivo_alumnos x
      ),
      'intensivo_asistencias', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.intensivo_asistencias x
      ),
      'intensivo_dias', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.intensivo_dias x
      ),
      'intensivo_recuperaciones', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.intensivo_recuperaciones x
      ),
      'intensivos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.intensivos x
      ),
      'listado_alumnos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.listado_alumnos x
      ),
      'listados', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.listados x
      ),
      'mensajes_preparados', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.mensajes_preparados x
      ),
      'ocio_grupo_alumnos', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.ocio_grupo_alumnos x
      ),
      'ocio_grupos_estables', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.ocio_grupos_estables x
      ),
      'ocio_reubicaciones', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.ocio_reubicaciones x
      ),
      'reportes', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.reportes x
      ),
      'responsables_reporte', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.responsables_reporte x
      ),
      'semanas', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.semanas x
      ),
      'servicios_entrenador', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.servicios_entrenador x
      ),
      'sesion_alumnos_operativa', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.sesion_alumnos_operativa x
      ),
      'sesion_listados_operativa', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.sesion_listados_operativa x
      ),
      'sesiones', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.sesiones x
      ),
      'trabajo_diario_grupo', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from public.trabajo_diario_grupo x
      )
    )
  );
end;
$function$
;
grant execute on function public.obtener_backup_semanal_app(p_semana_inicio date) to authenticated;
grant execute on function public.obtener_backup_semanal_app(p_semana_inicio date) to service_role;
revoke execute on function public.obtener_backup_semanal_app(p_semana_inicio date) from public, anon;

CREATE OR REPLACE FUNCTION public.restaurar_filas_jsonb_operativa_v2_app(p_tabla regclass, p_filas jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_columnas text;
  v_sql text;
  v_total integer;
begin
  if not public.es_coordinador_jefe_app() then
    raise exception 'No tienes permiso para restaurar backups.';
  end if;

  if jsonb_typeof(coalesce(p_filas,'[]'::jsonb)) <> 'array' then
    raise exception 'Bloque de restauración inválido para %.', p_tabla::text;
  end if;

  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
  into v_columnas
  from pg_attribute a
  where a.attrelid = p_tabla
    and a.attnum > 0
    and not a.attisdropped
    and coalesce(a.attgenerated,'') = ''
    and coalesce(a.attidentity,'') <> 'a';

  if v_columnas is null then
    raise exception 'No hay columnas restaurables en %.', p_tabla::text;
  end if;

  v_sql := format(
    'insert into %s (%s) select %s from jsonb_populate_recordset(null::%s, $1)',
    p_tabla, v_columnas, v_columnas, p_tabla
  );
  execute v_sql using coalesce(p_filas,'[]'::jsonb);
  get diagnostics v_total = row_count;
  return v_total;
end;
$function$
;
grant execute on function public.restaurar_filas_jsonb_operativa_v2_app(p_tabla regclass, p_filas jsonb) to authenticated;
grant execute on function public.restaurar_filas_jsonb_operativa_v2_app(p_tabla regclass, p_filas jsonb) to service_role;
revoke execute on function public.restaurar_filas_jsonb_operativa_v2_app(p_tabla regclass, p_filas jsonb) from public, anon;

CREATE OR REPLACE FUNCTION public.validar_backup_operativa_v2_app(p_backup jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_temporada text; v_req text; v_filas integer:=0;
begin
  if not public.es_coordinador_jefe_app() then raise exception 'No tienes permiso para validar backups.'; end if;
  if coalesce(p_backup->>'formato','') <> 'MITICO_BACKUP_OPERATIVA_V2' or coalesce((p_backup->>'version')::integer,0) <> 2 then raise exception 'Formato de backup V2 no válido.'; end if;
  if jsonb_typeof(p_backup->'datos') <> 'object' then raise exception 'Backup incompleto: falta el bloque datos.'; end if;
  select nombre into v_temporada from public.temporadas where activa=true order by created_at desc limit 1;
  if v_temporada is null then raise exception 'No hay temporada activa.'; end if;
  if coalesce(p_backup->>'temporada','') <> v_temporada then raise exception 'El backup pertenece a otra temporada.'; end if;
  foreach v_req in array array['alumnos','alumno_temporada_app','semanas','sesiones','grupos','grupo_alumnos','reportes','intensivos','intensivo_dias','ocio_grupos_estables','disponibilidad_semanas_editor'] loop
    if jsonb_typeof(p_backup#>array['datos',v_req]) <> 'array' then raise exception 'Backup incompleto: falta el bloque %.',v_req; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_backup#>'{datos,alumno_temporada_app}') x where not exists(select 1 from jsonb_array_elements(p_backup#>'{datos,alumnos}') a where a->>'id'=x->>'alumno_id')) then raise exception 'Backup inconsistente: asociaciones de temporada con alumnos ausentes.'; end if;
  if exists(select 1 from jsonb_array_elements(p_backup#>'{datos,grupo_alumnos}') x where not exists(select 1 from jsonb_array_elements(p_backup#>'{datos,grupos}') g where g->>'id'=x->>'grupo_id') or not exists(select 1 from jsonb_array_elements(p_backup#>'{datos,alumnos}') a where a->>'id'=x->>'alumno_id')) then raise exception 'Backup inconsistente: pertenencias de grupo con referencias ausentes.'; end if;
  select coalesce(sum(jsonb_array_length(value)),0)::integer into v_filas from jsonb_each(p_backup->'datos') where jsonb_typeof(value)='array';
  return jsonb_build_object('ok',true,'formato','MITICO_BACKUP_OPERATIVA_V2','temporada',v_temporada,'semana_inicio',p_backup->>'semana_inicio','filas',v_filas);
end;$function$
;
grant execute on function public.validar_backup_operativa_v2_app(p_backup jsonb) to authenticated;
grant execute on function public.validar_backup_operativa_v2_app(p_backup jsonb) to service_role;
revoke execute on function public.validar_backup_operativa_v2_app(p_backup jsonb) from public, anon;

CREATE OR REPLACE FUNCTION public.obtener_backup_operativa_v2_app(p_semana_inicio date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_backup jsonb; v_extra jsonb;
begin
  if not public.es_coordinador_jefe_app() then raise exception 'No tienes permiso para generar backups.'; end if;
  v_backup := public.obtener_backup_semanal_app(p_semana_inicio);
  v_backup := jsonb_set(v_backup,'{formato}',to_jsonb('MITICO_BACKUP_OPERATIVA_V2'::text),true);
  v_backup := jsonb_set(v_backup,'{version}','2'::jsonb,true);
  v_backup := jsonb_set(v_backup,'{tipo}',to_jsonb('snapshot_operativa_completa'::text),true);
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_extra from public.alumno_temporada_app x;
  v_backup := jsonb_set(v_backup,'{datos,alumno_temporada_app}',v_extra,true);
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_extra from public.reporte_progresion_inicial_app x;
  v_backup := jsonb_set(v_backup,'{datos,reporte_progresion_inicial_app}',v_extra,true);
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_extra from public.reporte_fase_viraje_app x;
  v_backup := jsonb_set(v_backup,'{datos,reporte_fase_viraje_app}',v_extra,true);
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_extra from public.whatsapp_grupos_app x;
  v_backup := jsonb_set(v_backup,'{datos,whatsapp_grupos_app}',v_extra,true);
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_extra from public.altas_nivel_inicial_app x;
  v_backup := jsonb_set(v_backup,'{datos,altas_nivel_inicial_app}',v_extra,true);
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_extra from public.analisis_temporada_snapshot_app x;
  v_backup := jsonb_set(v_backup,'{datos,analisis_temporada_snapshot_app}',v_extra,true);
  return v_backup;
end;$function$
;
grant execute on function public.obtener_backup_operativa_v2_app(p_semana_inicio date) to authenticated;
grant execute on function public.obtener_backup_operativa_v2_app(p_semana_inicio date) to service_role;
revoke execute on function public.obtener_backup_operativa_v2_app(p_semana_inicio date) from public, anon;

CREATE OR REPLACE FUNCTION public.restaurar_backup_operativa_v2_app(p_backup jsonb, p_confirmacion text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_validacion jsonb;
  v_total integer := 0;
  v_n integer;
begin
  if not public.es_coordinador_jefe_app() then
    raise exception 'No tienes permiso para restaurar backups.';
  end if;
  if coalesce(trim(p_confirmacion),'') <> 'RESTAURAR BACKUP V2' then
    raise exception 'Confirmación incorrecta. Escribe exactamente RESTAURAR BACKUP V2.';
  end if;

  v_validacion := public.validar_backup_operativa_v2_app(p_backup);
  if coalesce((v_validacion->>'ok')::boolean,false) is not true then
    raise exception 'El backup V2 no ha superado la validación.';
  end if;

  delete from public.reporte_progresion_inicial_app;
  delete from public.reporte_fase_viraje_app;
  delete from public.grupo_reporte_responsable_app;
  delete from public.responsables_reporte;
  delete from public.cierre_reportes_entrenador;
  delete from public.asistencias;
  delete from public.reportes;
  delete from public.trabajo_diario_grupo;
  delete from public.servicios_entrenador;
  delete from public.grupo_entrenadores_extra_app;
  delete from public.asignaciones_entrenadores;
  delete from public.grupo_alumnos;
  delete from public.intensivo_recuperaciones;
  delete from public.intensivo_asistencias;
  delete from public.intensivo_alumnos;
  delete from public.intensivo_dias;
  delete from public.sesion_alumnos_operativa;
  delete from public.sesion_listados_operativa;
  delete from public.listado_alumnos;
  delete from public.listados;
  delete from public.grupos;
  delete from public.sesiones;
  delete from public.intensivos;
  delete from public.ocio_reubicaciones;
  delete from public.ocio_grupo_alumnos;
  delete from public.ocio_grupos_estables;
  delete from public.disponibilidad_respuestas_editor;
  delete from public.disponibilidad_turnos_editor;
  delete from public.disponibilidad_semanas_editor;
  delete from public.cobros_ajustes_entrenador;
  delete from public.cobros_entrenos_manuales;
  delete from public.cobros_estado_mensual_entrenador;
  delete from public.cobros_meses;
  delete from public.mensajes_preparados;
  delete from public.informes_resumen;
  delete from public.whatsapp_grupos_app;
  delete from public.altas_nivel_inicial_app;
  delete from public.analisis_temporada_snapshot_app;
  delete from public.alumno_temporada_app;
  delete from public.semanas;
  delete from public.alertas;
  delete from public.alumnos;

  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.alumnos'::regclass,p_backup#>'{datos,alumnos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.alertas'::regclass,p_backup#>'{datos,alertas}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.alumno_temporada_app'::regclass,p_backup#>'{datos,alumno_temporada_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.analisis_temporada_snapshot_app'::regclass,p_backup#>'{datos,analisis_temporada_snapshot_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.altas_nivel_inicial_app'::regclass,p_backup#>'{datos,altas_nivel_inicial_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.semanas'::regclass,p_backup#>'{datos,semanas}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.intensivos'::regclass,p_backup#>'{datos,intensivos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.ocio_grupos_estables'::regclass,p_backup#>'{datos,ocio_grupos_estables}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.disponibilidad_semanas_editor'::regclass,p_backup#>'{datos,disponibilidad_semanas_editor}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.cobros_meses'::regclass,p_backup#>'{datos,cobros_meses}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.sesiones'::regclass,p_backup#>'{datos,sesiones}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.listados'::regclass,p_backup#>'{datos,listados}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.grupos'::regclass,p_backup#>'{datos,grupos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.intensivo_dias'::regclass,p_backup#>'{datos,intensivo_dias}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.ocio_grupo_alumnos'::regclass,p_backup#>'{datos,ocio_grupo_alumnos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.ocio_reubicaciones'::regclass,p_backup#>'{datos,ocio_reubicaciones}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.disponibilidad_turnos_editor'::regclass,p_backup#>'{datos,disponibilidad_turnos_editor}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.disponibilidad_respuestas_editor'::regclass,p_backup#>'{datos,disponibilidad_respuestas_editor}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.grupo_alumnos'::regclass,p_backup#>'{datos,grupo_alumnos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.asignaciones_entrenadores'::regclass,p_backup#>'{datos,asignaciones_entrenadores}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.grupo_entrenadores_extra_app'::regclass,p_backup#>'{datos,grupo_entrenadores_extra_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.trabajo_diario_grupo'::regclass,p_backup#>'{datos,trabajo_diario_grupo}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.sesion_alumnos_operativa'::regclass,p_backup#>'{datos,sesion_alumnos_operativa}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.sesion_listados_operativa'::regclass,p_backup#>'{datos,sesion_listados_operativa}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.listado_alumnos'::regclass,p_backup#>'{datos,listado_alumnos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.intensivo_alumnos'::regclass,p_backup#>'{datos,intensivo_alumnos}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.intensivo_asistencias'::regclass,p_backup#>'{datos,intensivo_asistencias}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.intensivo_recuperaciones'::regclass,p_backup#>'{datos,intensivo_recuperaciones}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.asistencias'::regclass,p_backup#>'{datos,asistencias}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.reportes'::regclass,p_backup#>'{datos,reportes}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.responsables_reporte'::regclass,p_backup#>'{datos,responsables_reporte}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.grupo_reporte_responsable_app'::regclass,p_backup#>'{datos,grupo_reporte_responsable_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.cierre_reportes_entrenador'::regclass,p_backup#>'{datos,cierre_reportes_entrenador}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.reporte_progresion_inicial_app'::regclass,p_backup#>'{datos,reporte_progresion_inicial_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.reporte_fase_viraje_app'::regclass,p_backup#>'{datos,reporte_fase_viraje_app}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.servicios_entrenador'::regclass,p_backup#>'{datos,servicios_entrenador}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.cobros_ajustes_entrenador'::regclass,p_backup#>'{datos,cobros_ajustes_entrenador}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.cobros_entrenos_manuales'::regclass,p_backup#>'{datos,cobros_entrenos_manuales}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.cobros_estado_mensual_entrenador'::regclass,p_backup#>'{datos,cobros_estado_mensual_entrenador}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.mensajes_preparados'::regclass,p_backup#>'{datos,mensajes_preparados}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.informes_resumen'::regclass,p_backup#>'{datos,informes_resumen}'); v_total:=v_total+v_n;
  v_n:=public.restaurar_filas_jsonb_operativa_v2_app('public.whatsapp_grupos_app'::regclass,p_backup#>'{datos,whatsapp_grupos_app}'); v_total:=v_total+v_n;

  return jsonb_build_object('ok',true,'formato','MITICO_BACKUP_OPERATIVA_V2','semana_inicio',p_backup->>'semana_inicio','filas_restauradas',v_total,'restaurado_at',now());
end;
$function$
;
grant execute on function public.restaurar_backup_operativa_v2_app(p_backup jsonb, p_confirmacion text) to authenticated;
grant execute on function public.restaurar_backup_operativa_v2_app(p_backup jsonb, p_confirmacion text) to service_role;
revoke execute on function public.restaurar_backup_operativa_v2_app(p_backup jsonb, p_confirmacion text) from public, anon;

CREATE OR REPLACE FUNCTION public.restaurar_backup_semanal_app(p_backup jsonb, p_confirmacion text)
 RETURNS TABLE(semana_restaurada text, tablas_restauradas integer, filas_restauradas integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.es_coordinador_jefe_app() then raise exception 'No tienes permiso para restaurar backups.'; end if;
  raise exception 'Restauración V1 deshabilitada por seguridad. Este snapshot no debe restaurarse con el motor antiguo.';
end;$function$
;
grant execute on function public.restaurar_backup_semanal_app(p_backup jsonb, p_confirmacion text) to authenticated;
grant execute on function public.restaurar_backup_semanal_app(p_backup jsonb, p_confirmacion text) to service_role;
revoke execute on function public.restaurar_backup_semanal_app(p_backup jsonb, p_confirmacion text) from public, anon;
