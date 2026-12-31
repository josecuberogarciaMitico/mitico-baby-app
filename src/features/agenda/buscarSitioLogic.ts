// Buscar sitio a un niño (lógica pura, sin red).
import type { RecomendacionFueraPlazoAgendaApp as Opcion } from './agendaTypes';

/** Fichas cuyo nombre o apellidos empiezan por lo escrito; primero las que empiezan por el nombre. */
export function fichasQueCoinciden<T extends { alumno: string }>(fichas: T[], escrito: string, normalizar: (x: string) => string, maximo = 6): T[] {
  const q = normalizar(escrito);
  if (q.length < 2) return [];
  const empiezan: T[] = [];
  const contienen: T[] = [];
  for (const f of fichas) {
    const n = normalizar(f.alumno);
    if (n.startsWith(q)) empiezan.push(f);
    else if (` ${n}`.includes(` ${q}`)) contienen.push(f);
  }
  return [...empiezan, ...contienen].slice(0, maximo);
}

export const hoyMadrid = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });

/** Este turno por un lado; de los otros, solo los que encajan de verdad y no han pasado ya. */
export function repartirOpciones(opciones: Opcion[], hoy: string) {
  const aqui = opciones.filter((o) => o.es_sesion_actual);
  return {
    caben: aqui.filter((o) => o.estado === 'RECOMENDADO'),
    revisar: aqui.filter((o) => o.estado === 'REVISAR'),
    noEncajan: aqui.filter((o) => o.estado === 'NO_ENCAJA'),
    otros: opciones.filter((o) => !o.es_sesion_actual && o.estado === 'RECOMENDADO' && o.fecha >= hoy).slice(0, 5),
  };
}

/** Un turno con dos grupos que valen se le ofrece a la familia una sola vez; tres como mucho. */
export function turnosDistintos<T extends { sesion_id: string }>(opciones: T[], maximo = 3): T[] {
  const vistos = new Set<string>();
  return opciones.filter((o) => !vistos.has(o.sesion_id) && Boolean(vistos.add(o.sesion_id))).slice(0, maximo);
}
