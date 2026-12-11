import {
  copiaEnMarcha,
  enlaceSeguro,
  resumenCopias,
  tamanoLegible,
  type CopiaRegistro,
  type CopiasResumen,
} from '../../../src/features/salud/copiasLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const AHORA = new Date('2026-12-11T10:00:00Z');
const hace = (h: number) => new Date(AHORA.getTime() - h * 3600000).toISOString();
const copia = (h: number, estado: 'ok' | 'fallo'): CopiaRegistro =>
  ({ created_at: hace(h), estado, tamano_bytes: 1218608, detalle: null, enlace: 'https://drive.google.com/x' });
const r = (copias: CopiaRegistro[]): CopiasResumen => ({ generado_at: AHORA.toISOString(), carpeta: null, copias });

test('copias: tamaño legible', () => {
  equal(tamanoLegible(1218608), '1,2 MB', 'MB');
  equal(tamanoLegible(16447), '16 KB', 'KB');
  equal(tamanoLegible(null), '', 'nulo');
});

test('copias: solo enlaces https', () => {
  equal(enlaceSeguro('https://drive.google.com/a'), 'https://drive.google.com/a', 'https');
  equal(enlaceSeguro('javascript:alert(1)'), null, 'javascript');
  equal(enlaceSeguro(null), null, 'nulo');
});

test('copias: semáforo', () => {
  equal(resumenCopias(r([]), AHORA).color, 'gris', 'sin copias');
  equal(resumenCopias(r([copia(8, 'ok')]), AHORA).color, 'verde', 'reciente');
  equal(resumenCopias(r([copia(30, 'ok')]), AHORA).color, 'verde', 'retraso de GitHub tolerado');
  equal(resumenCopias(r([copia(40, 'ok')]), AHORA).color, 'ambar', 'más de 36 h');
  equal(resumenCopias(r([copia(2, 'fallo'), copia(26, 'ok')]), AHORA).color, 'rojo', 'última fallida');
  equal(resumenCopias(r([copia(2, 'fallo')]), AHORA).color, 'rojo', 'ninguna buena');
});

test('copias: detecta copia en marcha', () => {
  const fin = { estado: 'completed', resultado: 'success', inicio: hace(5), enlace: '', manual: false };
  equal(copiaEnMarcha([fin]), null, 'ninguna');
  equal(copiaEnMarcha([{ ...fin, estado: 'in_progress', resultado: null }, fin])?.estado, 'in_progress', 'en marcha');
});
