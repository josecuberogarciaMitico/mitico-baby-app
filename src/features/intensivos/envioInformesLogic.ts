// 02/12/2026 (Jose): enviar los informes PDF del Intensivo a las familias sin líos.
// Se suben los PDF (uno por niño), la app empareja cada uno con su niño por el
// nombre del archivo, junta a los hermanos por teléfono y prepara un único
// WhatsApp por familia con el enlace de cada informe.

export type NinoEnvio = { intensivoAlumnoId: string; alumnoId: string; nombre: string; telefono?: string | null };
export type ArchivoInforme = { nombreArchivo: string };

/** Mayúsculas, sin tildes y solo letras separadas por un espacio. */
export function normalizarNombre(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]+/g, ' ')
    .trim();
}

/**
 * Busca el niño cuyo nombre completo aparece en el nombre del archivo
 * (p. ej. «Informe_Olivia_Vázquez_García_Intensivo_Nov.pdf»). Si encaja más de
 * uno, gana el nombre más largo (evita confundir «ANA GARCIA» con «ANA GARCIA LOPEZ»).
 */
export function ninoDeArchivo<T extends NinoEnvio>(nombreArchivo: string, ninos: T[]): T | null {
  const archivo = ` ${normalizarNombre(nombreArchivo.replace(/\.pdf$/i, ''))} `;
  let mejor: T | null = null;
  for (const n of ninos) {
    const nombre = normalizarNombre(n.nombre);
    if (!nombre || !archivo.includes(` ${nombre} `)) continue;
    if (!mejor || nombre.length > normalizarNombre(mejor.nombre).length) mejor = n;
  }
  return mejor;
}

/** Solo dígitos; los móviles españoles de 9 cifras llevan delante el 34. */
export function telefonoWhatsapp(telefono: string | null | undefined): string {
  let t = String(telefono || '').replace(/\D/g, '');
  if (t.startsWith('00')) t = t.slice(2);
  if (t.length === 9) t = `34${t}`;
  return t;
}

export type Familia<T extends NinoEnvio> = { telefono: string; ninos: T[] };

/** Agrupa por teléfono. Los niños sin teléfono quedan aparte. */
export function agruparFamilias<T extends NinoEnvio>(ninos: T[]): { familias: Familia<T>[]; sinTelefono: T[] } {
  const porTel = new Map<string, T[]>();
  const sinTelefono: T[] = [];
  for (const n of ninos) {
    const tel = telefonoWhatsapp(n.telefono);
    if (!tel) {
      sinTelefono.push(n);
      continue;
    }
    porTel.set(tel, [...(porTel.get(tel) || []), n]);
  }
  const familias = [...porTel.entries()]
    .map(([telefono, lista]) => ({ telefono, ninos: lista }))
    .sort((a, b) => normalizarNombre(a.ninos[0].nombre).localeCompare(normalizarNombre(b.ninos[0].nombre)));
  return { familias, sinTelefono };
}

/** «OLIVIA VAZQUEZ GARCIA» -> «Olivia». */
export function nombrePila(nombre: string): string {
  const p = String(nombre || '').trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}

/** «INTENSIVO NOV DOMINGOS» -> «Intensivo Nov Domingos». */
export function tituloIntensivo(nombre: string): string {
  return String(nombre || '')
    .toLowerCase()
    .replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase())
    .trim();
}

function unir(nombres: string[]): string {
  if (nombres.length <= 1) return nombres[0] || '';
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/** Mensaje de WhatsApp para una familia, con un enlace por niño. */
export function mensajeFamilia(intensivo: string, informes: { nombre: string; url: string }[]): string {
  const nombres = informes.map((i) => nombrePila(i.nombre));
  const uno = informes.length === 1;
  const lineas = [
    `Hola 👋 Os enviamos ${uno ? 'el informe' : 'los informes'} de ${unir(nombres)} del ${tituloIntensivo(intensivo)}.`,
    '',
    ...informes.map((i) => (uno ? `📄 ${i.url}` : `📄 ${nombrePila(i.nombre)}: ${i.url}`)),
    '',
    '¡Gracias por confiar en Mítico Club! 💚',
  ];
  return lineas.join('\n');
}

/**
 * 03/12: mensaje para los informes de temporada (Ocio / Baby).
 * «Hola 👋 Os enviamos el informe de Navidad de Valeria en Mítico Ocio.»
 */
export function mensajeFamiliaCurso(detalle: string, curso: string, informes: { nombre: string; url: string }[]): string {
  const nombres = informes.map((i) => nombrePila(i.nombre));
  const uno = informes.length === 1;
  const que = `${uno ? 'el informe' : 'los informes'}${detalle ? ` ${detalle}` : ''}`;
  const lineas = [
    `Hola 👋 Os enviamos ${que} de ${unir(nombres)} en ${curso}.`,
    '',
    ...informes.map((i) => (uno ? `📄 ${i.url}` : `📄 ${nombrePila(i.nombre)}: ${i.url}`)),
    '',
    '¡Gracias por confiar en Mítico Club! 💚',
  ];
  return lineas.join('\n');
}
