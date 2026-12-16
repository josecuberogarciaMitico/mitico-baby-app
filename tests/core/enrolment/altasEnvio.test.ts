import { altasParaRecordar, combinarEnvioAltas, lineasAvisoAltas, textoRecordatorioAltaTest, vistaEnvioAlta } from '../../../src/core/enrolment/altasEnvio';
import type { AltaNivelInicialApp } from '../../../src/core/enrolment/enrolmentTypes';

function equal<T>(actual: T, expected: T, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, recibido ${a}`);
}
function test(name: string, run: () => void) {
  run();
  console.log(`OK  ${name}`);
}

const alta = (id: string, estado: AltaNivelInicialApp['estado'], enviado: string | null): AltaNivelInicialApp =>
  ({ id, nombre_completo: id, estado, enviado_at: enviado, creado_at: '2026-12-10T10:00:00Z' } as AltaNivelInicialApp);

test('sin datos del servidor: todo igual que antes', () => {
  const altas = [alta('a', 'ENVIADO', '2026-12-10T10:00:00Z')];
  equal(combinarEnvioAltas(altas, null), altas, 'sin envio');
  equal(vistaEnvioAlta(altas[0]).vista, 'sin_dato', 'sin dato => no avisa');
});

test('confirmado por WhatsApp', () => {
  const [a] = combinarEnvioAltas([alta('a', 'ENVIADO', '2026-12-10T10:00:00Z')], {
    altas: [{ id: 'a', whatsapp_confirmado_at: '2026-12-10T10:00:05Z' }],
  });
  equal(vistaEnvioAlta(a).vista, 'confirmado', 'confirmado');
});

test('enviado sin confirmar (después de conectar la bandeja)', () => {
  const [a, b, c] = combinarEnvioAltas(
    [alta('a', 'ENVIADO', '2026-12-10T10:00:00Z'), alta('b', 'ENVIADO', '2026-09-13T10:00:00Z'), alta('c', 'RESPONDIDO', '2026-12-10T10:00:00Z')],
    { altas: [{ id: 'a', whatsapp_confirmado_at: null }, { id: 'b', whatsapp_confirmado_at: null }, { id: 'c', whatsapp_confirmado_at: null }] }
  );
  equal(vistaEnvioAlta(a).vista, 'sin_confirmar', 'reciente sin confirmar');
  equal(vistaEnvioAlta(b).vista, 'sin_dato', 'antes de la bandeja no se sabe');
  equal(vistaEnvioAlta(c).vista, 'sin_dato', 'ya respondió: llegó seguro');
});

test('pendiente de enviar: nada que enseñar', () => {
  equal(vistaEnvioAlta(alta('a', 'PENDIENTE_ENVIO', null)).vista, 'sin_dato', 'pendiente');
});

test('recordar: enviados hace 2 días o más, sin contestar, contando desde el último recordatorio', () => {
  const ahora = Date.parse('2026-12-16T12:00:00Z');
  const altas = [
    { ...alta('hace3', 'ENVIADO', '2026-12-13T10:00:00Z'), whatsapp_confirmado_at: '2026-12-13T10:00:05Z' },
    alta('hace1', 'ENVIADO', '2026-12-15T10:00:00Z'),
    alta('contesto', 'RESPONDIDO', '2026-12-10T10:00:00Z'),
    { ...alta('recordadoAyer', 'ENVIADO', '2026-12-10T10:00:00Z'), recordatorio_whatsapp_at: '2026-12-15T09:00:00Z' },
    { ...alta('recordadoHace2', 'ENVIADO', '2026-12-10T10:00:00Z'), recordatorio_whatsapp_at: '2026-12-14T09:00:00Z' },
    alta('viejo', 'ENVIADO', '2026-09-13T10:00:00Z'),
  ] as AltaNivelInicialApp[];
  const r = altasParaRecordar(altas, ahora);
  equal(r.map((x) => x.alta.id), ['hace3', 'recordadoHace2'], 'lista');
  equal(r.map((x) => x.dias), [3, 2], 'días');
  equal(r[1].yaRecordado, true, 'ya recordado');
});

test('texto del recordatorio: nombre de pila y enlace', () => {
  const t = textoRecordatorioAltaTest('GUILLERMO CALERO MOTA', 'https://x/?test_nivel=abc');
  equal(t.includes('valoración de Guillermo?'), true, 'nombre');
  equal(t.includes('por favor'), true, 'por favor');
  equal(t.includes('https://x/?test_nivel=abc'), true, 'enlace');
});

test('intensivo de origen: llega del servidor al alta', () => {
  const [a] = combinarEnvioAltas([alta('a', 'VALIDADO', null)], {
    altas: [{ id: 'a', whatsapp_confirmado_at: null, intensivo_id: 'int-1' }],
  });
  equal(a.intensivo_id, 'int-1', 'intensivo');
});

test('aviso único: líneas por tipo y nombres cortos', () => {
  const l = lineasAvisoAltas({
    para_enviar: [{ nombre: 'LUCAS PEREZ GARCIA' }, { nombre: 'ANA RUIZ' }],
    para_recordar: [],
    falta_dato: [{ nombre: 'PABLO OCANA', motivo: 'no está en AimHarder con ese nombre' }],
    revisar: [],
    respondidas: 1,
  });
  equal(l, [
    '📨 2 para enviar: Lucas Perez, Ana Ruiz',
    '⚠ 1 con un dato que falta: Pablo Ocana',
    '✅ 1 respondido para revisar',
  ], 'líneas');
  equal(lineasAvisoAltas({ para_enviar: [], respondidas: 0 }), [], 'nada que hacer');
});
