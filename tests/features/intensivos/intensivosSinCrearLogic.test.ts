import type { TurnoLista } from '../../../src/features/agenda/listaAutomaticaLogic';
import { intensivosSinCrear, nombreSugerido, preguntaCrear } from '../../../src/features/intensivos/intensivosSinCrearLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }
const t = (fecha: string, hora: string, ninos: string[], modalidad = 'INTENSIVOS'): TurnoLista =>
  ({ fecha, hora, modalidad, leidoAt: null, error: null, apuntados: ninos.length, espera: [], ninos: ninos.map((nombre) => ({ nombre, invitado: false, nuevo: nombre === 'NUEVO' })) });
const dia = (fecha: string, h = '12:00:00', id = 'c1', fin = '14:00:00') => ({ intensivo_id: id, fecha, hora_inicio: h, hora_fin: fin });
const otro = [dia('2026-11-08')];

test('uno sin crear, con las 3 semanas que faltan', () => {
  const { sinCrear, revisar } = intensivosSinCrear([t('2027-02-07', '12:00', ['A', 'NUEVO']), t('2027-02-06', '9:45', ['X'], 'OCIO')], otro);
  equal(sinCrear.length + revisar.length, 1, 'cuántos');
  equal(sinCrear[0].supuestos.join(), '2027-02-14,2027-02-21,2027-02-28', 'supuestos');
  equal(nombreSugerido(sinCrear[0]), 'INTENSIVO DOMINGO FEBRERO', 'nombre');
  const q = preguntaCrear(sinCrear[0]);
  equal(q.includes('de 12:00 a 14:00') && q.includes('1 con ficha entran ya y 1 nuevo queda'), true, 'pregunta');
});
test('sábado y domingo con los mismos niños son un curso; con distintos, dos', () => {
  const uno = intensivosSinCrear([t('2027-02-06', '12:00', ['A', 'B']), t('2027-02-07', '12:00', ['A', 'B'])], otro).sinCrear;
  equal(uno.length, 1, 'mismos'); equal([...uno[0].vistos, ...uno[0].supuestos].join(), '2027-02-06,2027-02-07,2027-02-13,2027-02-14', 'días');
  equal(intensivosSinCrear([t('2027-02-06', '12:00', ['A']), t('2027-02-07', '12:00', ['C'])], otro).sinCrear.length, 2, 'distintos');
});
test('puente ya visto entero: no se inventa ningún día', () => {
  const p = intensivosSinCrear(['05', '06', '07', '08'].map((d) => t(`2027-02-${d}`, '12:00', ['A'])), otro).sinCrear[0];
  equal(p.vistos.length, 4, 'vistos'); equal(p.supuestos.length, 0, 'supuestos');
});
test('ya creado: no se ofrece, ni con otra hora ni con un día que falta', () => {
  equal(JSON.stringify(intensivosSinCrear([t('2027-01-10', '12:00', ['A'])], [dia('2027-01-10')])), '{"sinCrear":[],"revisar":[]}', 'igual');
  const h = intensivosSinCrear([t('2027-01-10', '12:00', ['A'])], [dia('2027-01-10', '12:15:00', 'c1', '14:15:00')]);
  equal(h.sinCrear.length, 0, 'otra hora'); equal(h.revisar[0].horaCurso, '12:15', 'hora del curso');
  const f = intensivosSinCrear([t('2027-01-10', '12:00', ['A']), t('2027-01-17', '12:00', ['A'])], [dia('2027-01-10')]);
  equal(f.sinCrear.length, 0, 'falta un día'); equal(f.revisar[0].fecha, '2027-01-17', 'qué día');
});
test('sin cursos cargados o sin niños, no se avisa', () => {
  equal(intensivosSinCrear([t('2027-02-07', '12:00', ['A'])], []).sinCrear.length, 0, 'sin cargar');
  equal(intensivosSinCrear([t('2027-02-07', '12:00', [])], otro).sinCrear.length, 0, 'sin niños');
});
