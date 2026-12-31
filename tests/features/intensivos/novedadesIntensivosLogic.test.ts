import type { TurnoLista } from '../../../src/features/agenda/listaAutomaticaLogic';
import type { IntensivoNuevos } from '../../../src/features/intensivos/intensivosNuevosLogic';
import { canceladosDeIntensivos, claveVisto, nuevosPorHacer, textoNovedades, yaContadosEnAltas } from '../../../src/features/intensivos/novedadesIntensivosLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }
const t = (fecha: string, canc: string[], ninos: string[] = [], modalidad = 'INTENSIVOS'): TurnoLista => ({
  fecha, hora: '12:00', modalidad, leidoAt: null, error: null, apuntados: ninos.length, espera: [],
  ninos: ninos.map((nombre) => ({ nombre, invitado: false, nuevo: false })), cancelados: canc.map((nombre) => ({ nombre, invitado: false, cuando: null })),
});
const dia = (fecha: string, id = 'c1') => ({ intensivo_id: id, fecha, hora_inicio: '12:00:00', hora_fin: '14:00:00' });
const ins = (alumno: string, id = 'c1') => ({ intensivo_id: id, intensivo: `CURSO ${id}`, alumno_id: `a-${alumno}`, alumno });

test('cancela un inscrito: sale con todos sus días y sin mirar acentos', () => {
  const r = canceladosDeIntensivos([t('2027-01-17', ['JOSE PEREZ']), t('2027-01-10', ['José Pérez', 'OTRO'])], [dia('2027-01-10'), dia('2027-01-17')], [ins('JOSÉ PÉREZ')], new Set());
  equal(r.length, 1, 'uno'); equal(r[0].fechas.join(), '2027-01-10,2027-01-17', 'días');
});
test('no avisa si sigue apuntado, no está en el curso, es otro curso o es Baby', () => {
  const d = [dia('2027-01-10')];
  equal(canceladosDeIntensivos([t('2027-01-10', ['ANA'], ['ANA'])], d, [ins('ANA')], new Set()).length, 0, 'volvió a reservar');
  equal(canceladosDeIntensivos([t('2027-01-10', ['ANA'])], d, [ins('LUIS')], new Set()).length, 0, 'no inscrita');
  equal(canceladosDeIntensivos([t('2027-01-10', ['ANA'])], d, [ins('ANA', 'c2')], new Set()).length, 0, 'otro curso');
  equal(canceladosDeIntensivos([t('2027-01-10', ['ANA'], [], 'BABY')], d, [ins('ANA')], new Set()).length, 0, 'Baby');
});
test('«Se queda» vale para ese día; si cancela otro, vuelve a avisar', () => {
  const v = new Set([claveVisto({ intensivoId: 'c1', alumnoId: 'a-ANA' }, '2027-01-10')]);
  const d = [dia('2027-01-10'), dia('2027-01-17')];
  equal(canceladosDeIntensivos([t('2027-01-10', ['ANA'])], d, [ins('ANA')], v).length, 0, 'visto');
  equal(canceladosDeIntensivos([t('2027-01-10', ['ANA']), t('2027-01-17', ['ANA'])], d, [ins('ANA')], v)[0].fechas.join(), '2027-01-17', 'otro día');
});
test('el número solo cuenta lo que Jose puede hacer', () => {
  const n = (alta: string | null, alumnoId: string | null = null) => ({ nombre: 'X', invitado: false, alumnoId, alta, desde: null });
  const l: IntensivoNuevos[] = [{ intensivoId: 'c1', intensivo: 'C', leidoAt: '', apuntados: 6, nuevos: [n('PENDIENTE_ENVIO'), n('ENVIADO'), n('RESPONDIDO'), n('DESCARTADO'), n(null, 'f1'), n(null)] }];
  equal(nuevosPorHacer(l).length, 4, 'por hacer'); equal(yaContadosEnAltas(l), 2, 'ya en altas');
  equal(textoNovedades(1, 2, 0), '1 niño nuevo · 2 han cancelado', 'texto'); equal(textoNovedades(0, 0, 0), '', 'nada');
});
