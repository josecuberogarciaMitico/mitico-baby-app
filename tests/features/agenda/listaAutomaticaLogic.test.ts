import {
  apuntadosDelDia, cargaBabyAMano, listadoBabyAMano, minutosLectura, fueraDelTurno, sesionesConAltaPendiente, textoCuando, textoLeido, textoMinutos, trasElCierre, turnosAtrasados, type TurnoLista,
} from '../../../src/features/agenda/listaAutomaticaLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }
const t = (leidoAt: string | null): TurnoLista => ({ fecha: '2026-12-30', hora: '09:30', modalidad: 'BABY', leidoAt, error: null, apuntados: 1, espera: [] });

test('de día avisa si pasa más de una hora sin leer', () => {
  const ahora = Date.parse('2026-12-29T12:00:00Z');
  equal(turnosAtrasados([t('2026-12-29T11:30:00Z')], ahora).length, 0, '30 min');
  equal(turnosAtrasados([t('2026-12-29T10:30:00Z')], ahora).length, 1, '90 min');
  equal(turnosAtrasados([t(null)], ahora).length, 1, 'nunca');
});
test('de noche se lee cada 3 h: no avisa antes de 4', () => {
  const ahora = Date.parse('2026-12-30T04:00:00Z');
  equal(turnosAtrasados([t('2026-12-30T01:00:00Z')], ahora).length, 0, '3 h');
  equal(turnosAtrasados([t('2026-12-29T23:00:00Z')], ahora).length, 1, '5 h');
});
test('a más de 7 días se lee cada 3 h también de día', () => {
  const ahora = Date.parse('2026-12-29T12:00:00Z');
  const lejos = (leidoAt: string) => ({ ...t(leidoAt), fecha: '2027-01-06' });
  equal(turnosAtrasados([lejos('2026-12-29T10:30:00Z')], ahora).length, 0, '90 min');
  equal(turnosAtrasados([lejos('2026-12-29T07:00:00Z')], ahora).length, 1, '5 h');
  equal(turnosAtrasados([{ ...lejos('2026-12-29T10:30:00Z'), fecha: '2027-01-05' }], ahora).length, 1, 'a 7 días, una hora');
});
test('cuenta desde la lectura más antigua', () => {
  const ahora = Date.parse('2026-12-29T12:00:00Z');
  equal(minutosLectura([t('2026-12-29T11:58:00Z'), t('2026-12-29T11:46:00Z')], ahora), 14, 'minutos');
  equal(minutosLectura([t(null)], ahora), null, 'sin leer');
  equal(textoMinutos(14), 'hace 14 min', 'texto');
  equal(textoMinutos(180), 'hace 3 h', 'horas');
});
test('cierre: martes a las 13:00 de la semana del turno', () => {
  equal(trasElCierre('2027-01-03', '2026-12-29T12:59'), false, 'martes 12:59');
  equal(trasElCierre('2027-01-03', '2026-12-29T13:00'), true, 'martes 13:00');
  equal(trasElCierre('2026-12-30', '2026-12-28T18:00'), false, 'lunes');
  equal(trasElCierre('2027-01-10', '2027-01-03T18:00'), false, 'domingo anterior');
  equal(trasElCierre('2027-01-10', null), false, 'invitado sin hora');
});
test('altas: solo Baby, desde hoy y con niños nuevos', () => {
  const s = (fecha: string, modalidad: string, sinFicha: number) => ({ fecha, modalidad, hora_inicio: '09:30:00', hora_fin: '11:30:00', agendaDirecta: { sesion_id: 'x', total_alumnos: 5, total_conocidos: 5 - sinFicha } });
  const r = sesionesConAltaPendiente([s('2026-12-30', 'Baby', 1), s('2026-12-30', 'Ocio', 1), s('2026-12-28', 'Baby', 1), s('2026-12-30', 'Baby', 0)], '2026-12-29');
  equal(r.length, 1, 'turnos');
  equal(r[0].fin, '11:30', 'hora');
});

test('apuntados: solo los de ese día, ya leídos y por hora', () => {
  const dia = (hora: string, fecha: string, leidoAt: string | null): TurnoLista => ({ ...t(leidoAt), hora, fecha });
  const r = apuntadosDelDia([dia('12:00', '2027-01-03', 'x'), dia('09:45', '2027-01-03', 'x'), dia('16:00', '2027-01-03', null), dia('09:45', '2027-01-02', 'x')], '2027-01-03');
  equal(r.map((x) => x.hora).join(), '09:45,12:00', 'turnos');
  equal(apuntadosDelDia(null, '2027-01-03').length, 0, 'sin datos');
  equal(textoLeido('2026-12-29T11:55:00Z', Date.parse('2026-12-29T12:00:00Z')), 'Leído hace 5 min', 'hora');
});

test('apuntados que no están en el turno', () => {
  const ninos = [true, false, undefined].map((dentro) => ({ nombre: `TEST ${dentro}`, invitado: false, nuevo: false, dentro }));
  equal(fueraDelTurno({ ...t('x'), sesionId: 's', ninos }).map((n) => n.nombre).join(), 'TEST false', 'solo el que falta');
  equal(fueraDelTurno({ ...t('x'), sesionId: null, ninos }).length, 0, 'sin turno creado no hay fuera');
  equal(textoCuando('2026-12-27T20:21'), '27/12 20:21', 'cuándo');
  equal(textoCuando(null), '', 'sin fecha');
});

test('cargar los Baby a mano: solo si no entran solos', () => {
  const ahora = Date.parse('2026-12-30T22:23:00Z');
  const a = (turnos: TurnoLista[] | null, domingo: string) => cargaBabyAMano(turnos, domingo, '2026-12-30', ahora);
  equal(a([t('2026-12-30T20:46:00Z')], '2027-01-03'), null, 'pausa de la noche');
  equal(a([t('2026-12-30T17:00:00Z')], '2027-01-03'), 'parada', 'más de 4 h');
  equal(a([{ ...t(null), modalidad: 'OCIO' }], '2027-01-03'), null, 'Ocio no');
  equal(a(null, '2027-01-03'), null, 'sin datos todavía');
  equal(a([], '2027-01-10'), null, 'dentro de 13 días');
  equal(a([], '2027-01-17'), 'lejos', 'más allá');
});

test('tarjeta Baby: refrescar y pegar listado solo si la lectura no llega', () => {
  const ahora = Date.parse('2026-12-29T12:00:00Z');
  const a = (turnos: TurnoLista[] | null, fecha = '2026-12-30') => listadoBabyAMano(turnos, fecha, '09:30:00', ahora);
  equal(a([t('2026-12-29T11:40:00Z')]), false, 'leído hace poco');
  equal(a([t('2026-12-29T07:00:00Z')]), true, 'más de 4 h');
  equal(a([t(null)]), true, 'nunca leído');
  equal(a([{ ...t('2026-12-29T11:40:00Z'), error: 'x' }]), true, 'con error');
  equal(a([]), true, 'AimHarder no lo tiene o queda lejos');
  equal(a(null), false, 'todavía sin datos');
  equal(a([], '2026-12-28'), false, 'ya pasado');
});
