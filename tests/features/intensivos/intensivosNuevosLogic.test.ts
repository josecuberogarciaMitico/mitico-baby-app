import { altaDelNuevo, altasPorPreparar, pasoDelNuevo, resumenLectura, textoAlta, type IntensivoNuevos, type NuevoIntensivo } from '../../../src/features/intensivos/intensivosNuevosLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }
const n = (nombre: string, x: Partial<NuevoIntensivo> = {}): NuevoIntensivo => ({ nombre, invitado: false, alumnoId: null, alta: null, desde: null, ...x });
const lista: IntensivoNuevos[] = [{ intensivoId: 'i1', intensivo: 'TEST', leidoAt: '', apuntados: 3, nuevos: [n('A'), n('B', { alumnoId: 'x' }), n('C', { alta: 'ENVIADO' })] }];

test('solo se prepara el alta de quien no tiene ficha ni alta', () => {
  equal(JSON.stringify(altasPorPreparar(lista, new Set())), '[{"intensivoId":"i1","nombres":["A"]}]', 'altas');
});
test('no se pide dos veces', () => equal(altasPorPreparar(lista, new Set(['i1|A'])).length, 0, 'repetida'));
test('el texto dice qué falta', () => {
  equal(textoAlta(lista[0].nuevos[1]), 'Ya tiene ficha y no necesita test: ya puedes añadirlo', 'ficha');
  equal(textoAlta(n('A', { alta: 'PENDIENTE_ENVIO' })), 'Nuevo: su Alta/Test está lista para enviar', 'enviar');
  equal(textoAlta(n('A'), 'falta el teléfono'), 'Nuevo: no puedo preparar su Alta/Test (falta el teléfono)', 'motivo');
});
test('cada estado tiene un solo paso', () => {
  equal(pasoDelNuevo(lista[0].nuevos[1], false), 'anadir_ficha', 'ficha');
  equal(pasoDelNuevo(n('A', { alta: 'PENDIENTE_ENVIO' }), true), 'enviar', 'enviar');
  equal(pasoDelNuevo(n('A', { alta: 'RESPONDIDO' }), true), 'validar', 'validar');
  equal(pasoDelNuevo(n('A', { alta: 'VALIDADO' }), true), 'anadir_alta', 'añadir');
  equal(pasoDelNuevo(n('A', { alta: 'VALIDADO' }), false), 'ver_altas', 'sin alta a mano');
  equal(pasoDelNuevo(n('A', { alta: 'DESCARTADO' }), true), 'ver_altas', 'descartado');
});
test('el alta es la de ese niño y ese intensivo', () => {
  const a = (id: string, x: object = {}) => ({ id, nombre_completo: 'JOSÉ PÉREZ-GIL', modalidad: 'INTENSIVOS', estado: 'ENVIADO', creado_at: '2026-12-01', intensivo_id: 'i1' as string | null, ...x });
  const nino = n('Jose Perez Gil', { alta: 'ENVIADO' });
  equal(altaDelNuevo(nino, 'i1', [a('1'), a('2', { creado_at: '2026-12-20' })])?.id, '2', 'la última');
  equal(altaDelNuevo(nino, 'i1', [a('1', { intensivo_id: 'i2' }), a('2', { modalidad: 'BABY' }), a('3', { nombre_completo: 'JOSE PEREZ' })]), null, 'ajenas');
});
test('resumen de lo leído', () => {
  equal(resumenLectura({ ...lista[0], apuntados: 16, nuevos: [n('A')], leidoAt: '2026-12-31T16:00:00Z' }).startsWith('AimHarder: 16 apuntados, 1 sin añadir al curso · leído el 31/12'), true, 'faltan');
  equal(resumenLectura({ ...lista[0], apuntados: 9, nuevos: [] }), 'AimHarder: 9 apuntados, todos están en el curso', 'completo');
});
