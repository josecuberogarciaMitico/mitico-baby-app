import type { CierreTemporadaAlumnoApp, ResumenCierreTemporadaApp } from './seasonTypes';

export function normalizeSeasonClosureStudents(rows: CierreTemporadaAlumnoApp[]): CierreTemporadaAlumnoApp[] {
  return rows.map((row) => ({ ...row, entrenamientos_temporada: Number(row.entrenamientos_temporada || 0),
    tuvo_asistencia: Boolean(row.tuvo_asistencia), tuvo_reporte: Boolean(row.tuvo_reporte),
    activo_temporada: Boolean(row.activo_temporada), conservar_siguiente: Boolean(row.conservar_siguiente) }));
}

export function normalizeSeasonClosureSummary(row?: ResumenCierreTemporadaApp | null): ResumenCierreTemporadaApp | null {
  return row ? { ...row, total_alumnos_base: Number(row.total_alumnos_base || 0), activos_temporada: Number(row.activos_temporada || 0),
    conservar_siguiente: Number(row.conservar_siguiente || 0), eliminar_por_inactividad: Number(row.eliminar_por_inactividad || 0),
    con_asistencia: Number(row.con_asistencia || 0), con_reporte: Number(row.con_reporte || 0) } : null;
}

export function seasonClosureIssue(input: {
  isHeadCoordinator: boolean; summary: ResumenCierreTemporadaApp | null;
  backupConfirmed: boolean; listConfirmed: boolean; confirmationText: string;
}): string | null {
  if (!input.isHeadCoordinator) return 'Solo el Coordinador jefe puede cerrar la temporada.';
  if (!input.summary) return 'Primero analiza la temporada en el Paso 1.';
  const expected = `CERRAR ${input.summary.temporada}`;
  if (!input.backupConfirmed || !input.listConfirmed) return 'Confirma que has guardado el backup y revisado la lista de eliminación.';
  return input.confirmationText.trim() === expected ? null : `Escribe exactamente: ${expected}`;
}

export function normalizeSeasonCsvHeader(value: string): string {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-ES').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
