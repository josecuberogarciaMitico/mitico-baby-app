// Tanda 4 (04/12/2026): una sola versión de «quitar tildes» para toda la app.
// Antes había copias idénticas repartidas por muchos archivos. Cada función de
// aquí hace EXACTAMENTE lo mismo que las copias a las que sustituye; las
// variantes que hacen algo distinto (quitar signos, espacios, etc.) siguen en
// su sitio a propósito.

const MARCAS_ACENTO = /[̀-ͯ]/g;

/** «Iniciación» → «Iniciacion». Acepta cualquier valor (null/undefined → ''). */
export function quitarAcentos(valor: unknown): string {
  return String(valor ?? '').normalize('NFD').replace(MARCAS_ACENTO, '');
}

/** «Pista Pequeña» → «pista pequena» (sin recortar espacios). */
export function sinAcentosMinusculas(valor: unknown): string {
  return quitarAcentos(valor).toLowerCase();
}

/** «  Iniciación » → «iniciacion». */
export function claveMinusculas(valor: unknown): string {
  return sinAcentosMinusculas(valor).trim();
}

/** «  Pista pequeña » → «PISTA PEQUENA». */
export function claveMayusculas(valor: unknown): string {
  return quitarAcentos(valor).toUpperCase().trim();
}

/** Texto apto para nombre de archivo: sin tildes ni símbolos raros. */
export function textoArchivoSeguro(valor: unknown): string {
  return quitarAcentos(valor).replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
