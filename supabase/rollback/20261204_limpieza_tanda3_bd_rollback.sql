-- Deshace lo que se puede deshacer de 20261204_limpieza_tanda3_bd.sql.
-- El historial borrado y la copia de septiembre NO se pueden recuperar.
create unique index if not exists reportes_grupo_alumno_unique on public.reportes using btree (grupo_id, alumno_id);
create unique index if not exists uq_disponibilidad_turnos_editor_version_clave on public.disponibilidad_turnos_editor using btree (semana_id, version_tipo, turno_clave);
select cron.unschedule('cron_historial_limpiar');
