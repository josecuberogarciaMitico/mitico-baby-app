import {
  claveMayusculas,
  claveMinusculas,
  quitarAcentos,
  sinAcentosMinusculas,
  textoArchivoSeguro,
} from '../../../src/core/text/normalizeText';
import { lunesDeIso } from '../../../src/core/dates/isoWeek';

function equal<T>(actual: T, expected: T, label: string) {
  if (!Object.is(actual, expected)) {
    throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
  }
}

function test(name: string, run: () => void) {
  try {
    run();
    console.log(`OK  ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

test('quita tildes y respeta mayúsculas', () => {
  equal(quitarAcentos('Iniciación Pequeña'), 'Iniciacion Pequena', 'texto');
  equal(quitarAcentos(null), '', 'null');
  equal(quitarAcentos(undefined), '', 'undefined');
});

test('minúsculas sin tildes, sin recortar espacios', () => {
  equal(sinAcentosMinusculas(' Pista Pequeña '), ' pista pequena ', 'espacios');
  equal(claveMinusculas(' Pista Pequeña '), 'pista pequena', 'recortado');
});

test('mayúsculas sin tildes y recortado', () => {
  equal(claveMayusculas('  Iniciación '), 'INICIACION', 'nivel');
  equal(claveMayusculas('Ñoño'), 'NONO', 'eñe');
  equal(claveMayusculas(null), '', 'null');
});

test('nombre de archivo seguro', () => {
  equal(textoArchivoSeguro('Martín  Pérez / B+'), 'Martin Perez B', 'archivo');
});

test('lunes de la semana', () => {
  equal(lunesDeIso('2026-12-04'), '2026-11-30', 'viernes');
  equal(lunesDeIso('2026-11-30'), '2026-11-30', 'lunes');
  equal(lunesDeIso('2026-12-06'), '2026-11-30', 'domingo');
  equal(lunesDeIso('2027-01-01T10:00:00'), '2026-12-28', 'con hora y cambio de año');
  equal(lunesDeIso('2026-03-29'), '2026-03-23', 'cambio de hora');
});
