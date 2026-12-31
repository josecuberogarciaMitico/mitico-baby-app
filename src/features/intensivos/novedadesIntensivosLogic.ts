// Lo que cambia en AimHarder y afecta a un intensivo (31/12, Jose): lógica pura del número del menú y de los avisos.
import type { TurnoLista } from '../agenda/listaAutomaticaLogic';
import { claveNombre, type IntensivoNuevos } from './intensivosNuevosLogic';
import type { DiaCurso } from './intensivosSinCrearLogic';

export type InscritoCurso = { intensivo_id: string; intensivo: string; alumno_id: string; alumno: string };
export type CanceladoIntensivo = { intensivoId: string; intensivo: string; alumnoId: string; alumno: string; fechas: string[] };

export const claveVisto = (c: { intensivoId: string; alumnoId: string }, fecha: string) => `${fecha}|${c.intensivoId}|${c.alumnoId}`;

/** Inscritos en un curso que han cancelado su clase en AimHarder. `vistos`: los que Jose ya dijo que se quedan. */
export function canceladosDeIntensivos(turnos: TurnoLista[], dias: DiaCurso[], inscritos: InscritoCurso[], vistos: Set<string>): CanceladoIntensivo[] {
  const m = new Map<string, CanceladoIntensivo>();
  for (const t of turnos) {
    if (t.modalidad !== 'INTENSIVOS' || !t.cancelados?.length) continue;
    const siguen = new Set((t.ninos || []).map((n) => claveNombre(n.nombre)));
    const fuera = new Set(t.cancelados.filter((c) => !c.invitado).map((c) => claveNombre(c.nombre)).filter((n) => !siguen.has(n)));
    const cursos = new Set(
      dias.filter((d) => d.fecha.slice(0, 10) === t.fecha && d.hora_inicio.slice(0, 5) === t.hora.padStart(5, '0')).map((d) => d.intensivo_id)
    );
    for (const i of inscritos) {
      if (!cursos.has(i.intensivo_id) || !fuera.has(claveNombre(i.alumno))) continue;
      const base = { intensivoId: i.intensivo_id, alumnoId: i.alumno_id };
      if (vistos.has(claveVisto(base, t.fecha))) continue;
      const k = `${i.intensivo_id}|${i.alumno_id}`;
      const c = m.get(k) || { ...base, intensivo: i.intensivo, alumno: i.alumno, fechas: [] };
      if (!c.fechas.includes(t.fecha)) c.fechas.push(t.fecha);
      m.set(k, c);
    }
  }
  return [...m.values()].map((c) => ({ ...c, fechas: c.fechas.sort() }));
}

/** Nuevos en los que Jose tiene algo que hacer. Con el test enviado se espera a la familia: ese no cuenta. */
export function nuevosPorHacer(lista: IntensivoNuevos[]) {
  return lista.flatMap((i) => i.nuevos).filter((n) => n.alumnoId || (n.alta !== 'ENVIADO' && n.alta !== 'DESCARTADO'));
}

/** De esos, los que ya cuenta «altas test por hacer»: en el orbe no se dicen dos veces. */
export function yaContadosEnAltas(lista: IntensivoNuevos[]) {
  return nuevosPorHacer(lista).filter((n) => !n.alumnoId && ['PENDIENTE_ENVIO', 'RESPONDIDO', 'VALIDADO'].includes(n.alta || '')).length;
}

export function textoNovedades(nuevos: number, cancelados: number, sinCrear: number) {
  return [
    nuevos ? `${nuevos} ${nuevos === 1 ? 'niño nuevo' : 'niños nuevos'}` : '',
    cancelados ? `${cancelados} ${cancelados === 1 ? 'ha cancelado' : 'han cancelado'}` : '',
    sinCrear ? `${sinCrear} sin crear` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
