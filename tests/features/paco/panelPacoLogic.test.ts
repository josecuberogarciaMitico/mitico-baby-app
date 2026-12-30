import type { CanceladoAimHarder } from '../../../src/features/agenda/canceladosAimHarderLogic';
import type { TurnoLista } from '../../../src/features/agenda/listaAutomaticaLogic';
import { canceladosDelPanel, clavePersona, cuantos, esperaDelPanel, invitadosDelPanel, mensajesDelPanel, turnosDelPanel } from '../../../src/features/paco/panelPacoLogic';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`esperado ${JSON.stringify(expected)}, recibido ${JSON.stringify(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const turno = (fecha: string, sesionId: string | null, mas: Partial<TurnoLista> = {}): TurnoLista => ({
  fecha, hora: '09:45', modalidad: 'BABY', sesionId, leidoAt: null, error: null, apuntados: 1, espera: [], ...mas,
});
const sigue = (alumno: string, sesion_id = 's1', fecha = '2027-01-02') => ({
  sesion_id, sesion_alumno_id: alumno, fecha, hora_inicio: '09:45:00', modalidad: 'BABY', alumno_id: alumno, alumno,
  cancelada_at: '2027-01-01T10:00:00', visto_at: null, grupo_id: null, grupo: null, grupo_publicado: false, protegido: false,
}) as CanceladoAimHarder;

test('el mismo niño aunque cambien tildes u orden', () => {
  equal(clavePersona('Peña López, Álvaro'), clavePersona('ALVARO PENA LOPEZ'));
});

test('quien canceló y sigue en el turno sale una sola vez, con su botón', () => {
  const t = turno('2027-01-02', 's1', { cancelados: [{ nombre: 'Alma Peña', invitado: true, cuando: null }, { nombre: 'Leo Sanz', invitado: false, cuando: null, dentro: false }] });
  const r = canceladosDelPanel([t], [sigue('PEÑA ALMA')]);
  equal(cuantos(r), 2);
  equal(r[0].filas.map((f) => [f.nombre, Boolean(f.fila), f.invitado, f.dentro]), [['PEÑA ALMA', true, true, true], ['Leo Sanz', false, false, false]]);
});

test('si AimHarder no se ha podido leer, los que siguen en la app salen igual', () => {
  equal(cuantos(canceladosDelPanel([], [sigue('ALMA')])), 1);
});

test('con un turno abierto solo sale lo suyo; sin él, de hoy en adelante', () => {
  const lista = [turno('2027-01-03', 's2'), turno('2027-01-02', 's1'), turno('2027-01-01', 's0')];
  equal(turnosDelPanel(lista, '2027-01-02').map((t) => t.sesionId), ['s1', 's2']);
  const abierto = { sesionId: 's1', fecha: '2027-01-02', hora: '09:45:00', modalidad: 'Baby' };
  equal(turnosDelPanel(lista, '2027-01-02', abierto).map((t) => t.sesionId), ['s1']);
  equal(cuantos(canceladosDelPanel([], [sigue('A'), sigue('B', 's2', '2027-01-03')], abierto)), 1);
});

test('en espera también avisa de quien tiene plaza y falta en el turno; invitados y mensajes aparte', () => {
  const t = turno('2027-01-02', 's1', {
    ninos: [{ nombre: 'A', invitado: true, nuevo: false, dentro: true, motivo: 'Suele venir a Ocio' }, { nombre: 'B', invitado: false, nuevo: false, dentro: false }],
    espera: [{ nombre: 'C', invitado: false, desde: null }],
    avisos: ['ojo, ver esto'],
  });
  equal(esperaDelPanel([t])[0].filas.map((f) => [f.nombre, Boolean(f.sinMeter)]), [['B', true], ['C', false]]);
  equal(invitadosDelPanel([t])[0].filas.map((f) => f.nombre), ['A']);
  equal(mensajesDelPanel([t])[0].texto, 'ojo, ver esto');
});
