import { fichasQueCoinciden, repartirOpciones, turnosDistintos } from '../../../src/features/agenda/buscarSitioLogic';
import { textoCambioTurno } from '../../../src/features/agenda/sinColocarMensajes';
import type { RecomendacionFueraPlazoAgendaApp as Opcion } from '../../../src/features/agenda/agendaTypes';

function equal(a: unknown, b: unknown, m: string) {
  const x = JSON.stringify(a);
  const y = JSON.stringify(b);
  if (x !== y) throw new Error(`${m}: ${x} !== ${y}`);
}
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const fichas = ['ANA PEREZ GIL', 'LUIS PÉREZ SANZ', 'PERE ROCA', 'MARTA LOPEZ'].map((alumno) => ({ alumno }));
equal(fichasQueCoinciden(fichas, 'pere', norm).map((f) => f.alumno), ['PERE ROCA', 'ANA PEREZ GIL', 'LUIS PÉREZ SANZ'], 'también por apellido');
equal(fichasQueCoinciden(fichas, 'p', norm), [], 'una letra no busca');

const o = (sesion_id: string, grupo_id: string, estado: Opcion['estado'], aqui: boolean, fecha = '2027-01-02') =>
  ({ sesion_id, grupo_id, estado, es_sesion_actual: aqui, fecha, hora_inicio: '09:45:00', hora_fin: '11:45:00' }) as Opcion;
const r = repartirOpciones(
  [o('s', '1', 'RECOMENDADO', true), o('s', '2', 'NO_ENCAJA', true), o('t', '3', 'RECOMENDADO', false), o('t', '4', 'RECOMENDADO', false), o('u', '5', 'REVISAR', false), o('v', '6', 'RECOMENDADO', false, '2026-12-30')],
  '2026-12-31',
);
equal([r.caben.length, r.revisar.length, r.noEncajan.length], [1, 0, 1], 'este turno');
equal(r.otros.map((x) => x.grupo_id), ['3', '4'], 'otros: ni dudosos ni turnos pasados');
equal(turnosDistintos(r.otros).length, 1, 'el mismo turno una sola vez');

const origen = { fecha: '2027-01-03', hora_inicio: '12:00:00', hora_fin: '14:00:00' };
const uno = textoCambioTurno('ANA PEREZ GIL', origen, [o('t', '3', 'RECOMENDADO', false)]);
equal([uno.includes('del nivel de Ana.'), uno.includes('¿Os viene bien?'), uno.includes('1️⃣')], [true, true, false], 'un turno');
const dos = textoCambioTurno('ANA PEREZ GIL', origen, [o('t', '3', 'RECOMENDADO', false), o('u', '5', 'RECOMENDADO', false)]);
equal([dos.includes('2️⃣'), dos.includes('Contestadme con el número')], [true, true], 'dos turnos');
console.log('ok - buscar sitio a un niño');
