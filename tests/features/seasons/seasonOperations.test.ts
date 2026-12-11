import {
  normalizeSeasonClosureStudents,
  normalizeSeasonClosureSummary,
  normalizeSeasonCsvHeader,
  seasonClosureIssue,
} from '../../../src/features/seasons/seasonOperations';
import type { CierreTemporadaAlumnoApp, ResumenCierreTemporadaApp } from '../../../src/features/seasons/seasonTypes';

function equal<T>(actual: T, expected: T, label: string) {
  if (!Object.is(actual, expected)) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const summary = { temporada: '2025/2026', total_alumnos_base: 10, activos_temporada: 8,
  conservar_siguiente: 8, eliminar_por_inactividad: 2, con_asistencia: 7, con_reporte: 6 } as ResumenCierreTemporadaApp;

test('normaliza filas y resumen remoto antes de decidir el cierre', () => {
  const row = { alumno_id: 'a', alumno: 'Ana', temporada: '2025/2026', entrenamientos_temporada: '4',
    tuvo_asistencia: 1, tuvo_reporte: 0, activo_temporada: 1, conservar_siguiente: 0 } as unknown as CierreTemporadaAlumnoApp;
  const normalized = normalizeSeasonClosureStudents([row])[0];
  equal(normalized.entrenamientos_temporada, 4, 'entrenamientos');
  equal(normalized.tuvo_asistencia, true, 'asistencia');
  equal(normalized.conservar_siguiente, false, 'conservar');
  equal(normalizeSeasonClosureSummary({ ...summary, total_alumnos_base: '10' as unknown as number })?.total_alumnos_base, 10, 'resumen');
});

test('cierre exige rol, análisis, dos confirmaciones y texto exacto', () => {
  equal(seasonClosureIssue({ isHeadCoordinator: false, summary, backupConfirmed: true, listConfirmed: true, confirmationText: 'CERRAR 2025/2026' }), 'Solo el Coordinador jefe puede cerrar la temporada.', 'rol');
  equal(seasonClosureIssue({ isHeadCoordinator: true, summary: null, backupConfirmed: true, listConfirmed: true, confirmationText: '' }), 'Primero analiza la temporada en el Paso 1.', 'análisis');
  equal(Boolean(seasonClosureIssue({ isHeadCoordinator: true, summary, backupConfirmed: false, listConfirmed: true, confirmationText: 'CERRAR 2025/2026' })), true, 'backup');
  equal(seasonClosureIssue({ isHeadCoordinator: true, summary, backupConfirmed: true, listConfirmed: true, confirmationText: 'CERRAR 2025/2026' }), null, 'válido');
});

test('cabeceras del CSV de temporada se normalizan', () => {
  equal(normalizeSeasonCsvHeader('Último_nivel-real'), 'ultimo nivel real', 'cabecera');
});
