// Memoria de Paco (lógica pura, sin red): valida las notas que prepara el
// agente antes de guardarlas con el botón Confirmar, y decide qué mensajes van
// al agente en vez de a la Secretaría.
import { sinAcentosMinusculas as sinTildes } from '../../core/text/normalizeText';

export type PropuestaNotaAgente =
  | {
      tipo: 'nota';
      alumno_id: string;
      nombre: string;
      entrenador_id: string | null;
      entrenador: string | null;
      texto: string;
      una_vez: boolean;
      etiqueta: string;
    }
  | { tipo: 'cerrar_nota'; nota_id: string; nombre: string; texto: string; etiqueta: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texto = (x: unknown, min: number, max: number) =>
  typeof x === 'string' && x.trim().length >= min && x.length <= max;

export function esPropuestaNotaAgente(x: unknown): x is PropuestaNotaAgente {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  if (!texto(p.nombre, 1, 120) || !texto(p.etiqueta, 1, 240) || !texto(p.texto, 3, 500)) return false;
  if (p.tipo === 'cerrar_nota') return UUID.test(String(p.nota_id));
  if (p.tipo !== 'nota') return false;
  if (!UUID.test(String(p.alumno_id))) return false;
  if (p.entrenador_id !== null && !UUID.test(String(p.entrenador_id))) return false;
  return typeof p.una_vez === 'boolean';
}

/**
 * «Apunta que la familia de Martina…», «que no esté con Nico», «el próximo día
 * a pista grande»: es una nota sobre un niño o su familia (va al agente, que
 * la liga al niño). «Apunta llamar a la tienda» sigue siendo de Secretaría.
 */
export function pareceNotaDeNino(mensaje: string): boolean {
  const n = sinTildes(mensaje);
  if (!/\b(apunta|apuntame|anota|anotame|recuerda|recuerdame|ten en cuenta|tenlo en cuenta|memoriza)\b/.test(n)) return false;
  return (
    /\b(familia|padre|madre|papa|mama|nino|nina|hijo|hija|crio|cria)\b/.test(n) ||
    /\bno (le|la|lo|les)? ?(pongas|metas|juntes)\b/.test(n) ||
    /\b(que no (este|vaya|coincida)|con el entrenador|con la entrenadora|pista grande|pista pequena|proximo dia|la proxima vez|prefiere|mejor (el|los) )/.test(n)
  );
}

type NotaVista = { id: string; alumno: string; grupo: string | null; entrenador: string | null; conflicto: boolean };

/** Un niño en dos grupos del turno trae su nota dos veces: se enseña una, y manda la que avisa. */
export function notasSinRepetir<T extends NotaVista>(notas: T[]): T[] {
  const porId = new Map<string, T>();
  for (const n of notas) if (!porId.has(n.id) || (n.conflicto && !porId.get(n.id)!.conflicto)) porId.set(n.id, n);
  return [...porId.values()];
}

/** Lo que se lee con el desplegable cerrado. null = todavía no se han podido leer. */
export function resumenNotas(notas: NotaVista[] | null, nombre: (x: string) => string): { texto: string; ojo: boolean } {
  if (!notas) return { texto: 'Leyendo…', ojo: false };
  const lista = notasSinRepetir(notas);
  const choque = lista.find((n) => n.conflicto);
  const corto = (n: NotaVista) => nombre(n.alumno).split(/\s+/).slice(0, 2).join(' ');
  if (choque) return { texto: `Ojo: ${corto(choque)} está con ${nombre(choque.entrenador || '')}`, ojo: true };
  if (!lista.length) return { texto: 'Ninguna todavía', ojo: false };
  const ninos = [...new Set(lista.map(corto))];
  return {
    texto: `${lista.length} ${lista.length === 1 ? 'nota' : 'notas'}: ${ninos.slice(0, 3).join(', ')}${ninos.length > 3 ? ` y ${ninos.length - 3} más` : ''}`,
    ojo: false,
  };
}

/** Niños con ficha (los que están a la espera de alta no la tienen), sin repetir y por orden. */
export function ninosParaNota<T extends { alumno_id: string; alumno: string }>(ninos: T[]): T[] {
  const porId = new Map(ninos.filter((n) => UUID.test(String(n.alumno_id || ''))).map((n) => [n.alumno_id, n]));
  return [...porId.values()].sort((a, b) => a.alumno.localeCompare(b.alumno, 'es'));
}
