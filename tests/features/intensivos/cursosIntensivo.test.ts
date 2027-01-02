import { cursoMasCercano, momentoCurso, moverMes, ordenarCursos, panelDelPaso, textoFechas, textoHora } from '../../../src/features/intensivos/cursosIntensivoLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }
const d = (...fechas: string[]) => fechas.map((fecha) => ({ fecha, hora_inicio: '09:45:00', hora_fin: '11:45:00' }));
const enero = d('2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31');

test('fechas: mismo día de la semana, cambio de mes, un día y ninguno', () => {
  equal(textoFechas(enero), '4 domingos: 10, 17, 24 y 31 de enero', 'domingos');
  equal(textoFechas(d('2027-01-30', '2027-01-31', '2027-02-06', '2027-02-07')), '4 días: 30 y 31 de enero y 6 y 7 de febrero', 'dos fines de semana');
  equal(textoFechas(d('2027-01-06', '2027-01-13')), '2 miércoles: 6 y 13 de enero', 'miércoles no lleva otra s');
  equal(textoFechas(d('2027-01-10')), '1 día: 10 de enero', 'uno');
  equal(textoFechas([]), 'Sin fechas todavía', 'ninguno');
});
test('hora: la común, o que cambia', () => {
  equal(textoHora(enero), '9:45 a 11:45', 'común');
  equal(textoHora([...enero, { fecha: '2027-02-07', hora_inicio: '18:00', hora_fin: '20:00' }]), 'Distinta hora según el día', 'distinta');
  equal(textoHora([]), '', 'sin días');
});
test('momento del curso', () => {
  equal(momentoCurso(enero, false, '2027-01-02').texto, 'Empieza en 8 días', 'antes');
  equal(momentoCurso(enero, false, '2027-01-09').texto, 'Empieza mañana', 'mañana');
  equal(momentoCurso(enero, false, '2027-01-10').texto, 'Hoy, día 1 de 4', 'hoy');
  equal(momentoCurso(enero, false, '2027-01-18').texto, 'Hechos 2 de 4', 'a medias');
  equal(momentoCurso(enero, false, '2027-02-01').tipo, 'por_cerrar', 'terminado');
  equal(momentoCurso(enero, true, '2027-01-02').tipo, 'cerrado', 'cerrado');
  equal(momentoCurso([], false, '2027-01-02').tipo, 'sin_fechas', 'sin fechas');
});
test('orden, mes vecino y curso más cercano', () => {
  const c = (intensivo: string, fecha_inicio: string | null, cerrado = false) => ({ intensivo, fecha_inicio, cerrado });
  const cursos = [c('dom', '2027-01-10'), c('viejo', '2026-12-01', true), c('sab', '2027-01-09'), c('nuevo', null)];
  equal(ordenarCursos(cursos, (x) => x.cerrado).map((x) => x.intensivo).join(), 'nuevo,sab,dom,viejo', 'orden');
  equal(moverMes('2027-01', -1), '2026-12', 'mes anterior');
  equal(moverMes('', 1, '2026-12-15'), '2027-01', 'desde todos los meses');
  equal(cursoMasCercano(cursos, '2026-12')?.intensivo, 'sab', 'el siguiente');
  equal(cursoMasCercano(cursos, '2027-05')?.intensivo, 'dom', 'si no hay, el último');
});
test('cada paso abre su apartado', () => {
  equal(panelDelPaso('crear_grupos'), 'grupos', 'grupos');
  equal(panelDelPaso('configurar'), 'dias', 'fechas');
  equal(panelDelPaso('recuperaciones'), 'asistencia', 'faltas');
  equal(panelDelPaso('evaluacion'), 'diplomas', 'cierre');
});
