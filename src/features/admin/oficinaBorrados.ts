// 01/01 (Jose): nombres borrados de «Para la oficina» en Altas / Test.
// Se guardan en este dispositivo. No toca al niño, su reserva ni su listado.
import type { NinoAltaResumen } from '../../core/enrolment/altasEnvio';

const CLAVE = 'mitico_altas_oficina_borrados';
const MAXIMO = 500;

// Con el motivo: si luego falla otra cosa de ese niño, vuelve a salir.
export const claveOficina = (n: NinoAltaResumen) =>
  `${String(n.nombre || '').trim().replace(/\s+/g, ' ').toUpperCase()}|${n.motivo || ''}`;

export function leerBorradosOficina(): string[] {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) || '[]');
    return Array.isArray(x) ? x.map(String) : [];
  } catch {
    return [];
  }
}

/** Devuelve la lista nueva. Lanza si el dispositivo no deja guardar. */
export function borrarDeOficina(n: NinoAltaResumen): string[] {
  const lista = [...new Set([...leerBorradosOficina(), claveOficina(n)])].slice(-MAXIMO);
  localStorage.setItem(CLAVE, JSON.stringify(lista));
  return lista;
}
