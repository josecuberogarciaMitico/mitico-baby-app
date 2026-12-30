import { altasPorPreparar, textoAlta, type IntensivoNuevos, type NuevoIntensivo } from '../../../src/features/intensivos/intensivosNuevosLogic';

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
  equal(textoAlta(lista[0].nuevos[1]), 'Ya tiene ficha: falta añadirlo al intensivo', 'ficha');
  equal(textoAlta(n('A', { alta: 'PENDIENTE_ENVIO' })), 'Nuevo: su Alta/Test está lista para enviar', 'enviar');
  equal(textoAlta(n('A'), 'falta el teléfono'), 'Nuevo: no puedo preparar su Alta/Test (falta el teléfono)', 'motivo');
});
