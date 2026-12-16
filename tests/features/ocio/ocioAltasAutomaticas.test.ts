import { altasOcioAutomaticas, diaFijoOcio } from '../../../src/features/ocio/ocioAltasAutomaticas';
import type { OcioAimHarderTurnoApp } from '../../../src/services/aimharder/aimHarderContract';

function equal<T>(actual: T, expected: T, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, recibido ${a}`);
}
function test(name: string, run: () => void) {
  run();
  console.log(`OK  ${name}`);
}

const turno = (fecha: string, asistentes: OcioAimHarderTurnoApp['asistentes']): OcioAimHarderTurnoApp => ({
  fecha, horaInicio: '10:00', horaFin: '12:00', claseId: 1, claseNombre: 'OCIO', ocupacion: asistentes.length, asistentes,
});
const a = (nombre: string, telefono = '600111222', fechaNacimiento = '2018-05-01') => ({ nombre, telefono, fechaNacimiento, clientId: '1' });

test('día fijo de Ocio desde la fecha', () => {
  equal([diaFijoOcio('2026-12-17'), diaFijoOcio('2026-12-19'), diaFijoOcio('2026-12-20'), diaFijoOcio('2026-12-16')], ['Jueves', 'Sábado', 'Domingo', ''], 'días');
});

test('solo nuevos con teléfono y fecha, una vez cada uno', () => {
  const r = altasOcioAutomaticas(
    [
      turno('2026-12-19', [a('LUCAS NUEVO'), a('ANA CONOCIDA'), a('PABLO SIN TEL', ''), a('LUCIA SIN FECHA', '600111222', '')]),
      turno('2026-12-20', [a('LUCAS NUEVO')]),
      turno('2026-12-16', [a('MIERCOLES NUEVO')]),
    ],
    { 'ANA CONOCIDA': { alumno: 'ANA CONOCIDA', nivel: 'B', resultado: 'EXISTENTE' } }
  );
  equal(r.map((x) => `${x.nombre}|${x.diaFijo}`), ['LUCAS NUEVO|Sábado'], 'lista');
});
