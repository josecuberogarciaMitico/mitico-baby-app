-- Tanda 3 de limpieza (04/12/2026), autorizada por Jose ("vale hazlo todo").
-- 1) Quita 2 índices repetidos. Se quedan los índices de las restricciones
--    UNIQUE originales, que cubren exactamente las mismas columnas.
drop index if exists public.reportes_grupo_alumno_unique;
drop index if exists public.uq_disponibilidad_turnos_editor_version_clave;

-- 2) Historial de tareas automáticas (pg_cron): borra lo de más de 7 días
--    y deja una limpieza diaria para que no vuelva a crecer.
delete from cron.job_run_details where start_time < now() - interval '7 days';
select cron.schedule(
  'cron_historial_limpiar',
  '23 3 * * *',
  $$delete from cron.job_run_details where start_time < now() - interval '7 days'$$
);

-- 3) Copia de seguridad del 4/9/2026 (43 tablas, ~1 MB). Nada depende de ella.
drop schema if exists backup_reset_20260904 cascade;
