// Intensivos (02/01/2027, Jose): cómo se resume un curso en la lista y qué apartado se abre primero. Lógica pura.
import { hoyMadridIso, type SiguientePasoIntensivo } from './intensivoPasos';

export type DiaConHora = { fecha: string; hora_inicio?: string | null; hora_fin?: string | null };
export type PanelCurso = 'dias' | 'alumnos' | 'grupos' | 'asistencia' | 'diplomas';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const utc = (fecha: string) => new Date(`${fecha.slice(0, 10)}T00:00:00Z`);
const lista = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} y ${x[x.length - 1]}`);

export const diaSemana = (fecha: string) => DIAS[utc(fecha).getUTCDay()];
/** «dom 10» */
export const diaCortoCurso = (fecha: string) => `${diaSemana(fecha).slice(0, 3)} ${utc(fecha).getUTCDate()}`;

/** «4 domingos: 10, 17, 24 y 31 de enero» o «3 días: 30 y 31 de enero y 6 de febrero». */
export function textoFechas(dias: DiaConHora[]) {
  const fechas = dias.map((d) => d.fecha.slice(0, 10)).sort();
  if (!fechas.length) return 'Sin fechas todavía';
  const semana = diaSemana(fechas[0]);
  const mismo = fechas.length > 1 && fechas.every((f) => diaSemana(f) === semana);
  const plural = /s$/.test(semana) ? semana : `${semana}s`;
  const porMes: { mes: number; dias: string[] }[] = [];
  for (const f of fechas) {
    const mes = utc(f).getUTCMonth();
    const ultimo = porMes[porMes.length - 1];
    if (ultimo?.mes === mes) ultimo.dias.push(String(utc(f).getUTCDate()));
    else porMes.push({ mes, dias: [String(utc(f).getUTCDate())] });
  }
  const cuales = lista(porMes.map((m) => `${lista(m.dias)} de ${MESES[m.mes]}`));
  return fechas.length === 1 ? `1 día: ${cuales}` : `${fechas.length} ${mismo ? plural : 'días'}: ${cuales}`;
}

/** «9:45 a 11:45», solo si todos los días tienen la misma hora. */
export function textoHora(dias: DiaConHora[]) {
  const hora = (h?: string | null) => String(h || '').slice(0, 5).replace(/^0/, '');
  const horas = new Set(dias.map((d) => `${hora(d.hora_inicio)} a ${hora(d.hora_fin)}`));
  if (horas.size > 1) return 'Distinta hora según el día';
  const [unica] = horas;
  return unica && !unica.startsWith(' ') ? unica : '';
}

export type Momento = { tipo: 'sin_fechas' | 'antes' | 'en_marcha' | 'por_cerrar' | 'cerrado'; texto: string };

export function momentoCurso(dias: DiaConHora[], cerrado: boolean, hoy = hoyMadridIso()): Momento {
  if (cerrado) return { tipo: 'cerrado', texto: 'Finalizado' };
  const fechas = dias.map((d) => d.fecha.slice(0, 10)).sort();
  if (!fechas.length) return { tipo: 'sin_fechas', texto: 'Sin fechas' };
  const indice = fechas.findIndex((f) => f >= hoy);
  if (indice < 0) return { tipo: 'por_cerrar', texto: 'Por cerrar' };
  if (fechas[indice] === hoy) return { tipo: 'en_marcha', texto: `Hoy, día ${indice + 1} de ${fechas.length}` };
  if (indice > 0) return { tipo: 'en_marcha', texto: `Hechos ${indice} de ${fechas.length}` };
  const faltan = Math.round((utc(fechas[0]).getTime() - utc(hoy).getTime()) / 864e5);
  return { tipo: 'antes', texto: faltan === 1 ? 'Empieza mañana' : `Empieza en ${faltan} días` };
}

/** Los finalizados, al final; los demás, por fecha de inicio (sin fechas, primero). */
export function ordenarCursos<C extends { intensivo: string; fecha_inicio: string | null }>(cursos: C[], cerrado: (c: C) => boolean): C[] {
  return cursos.slice().sort(
    (a, b) =>
      Number(cerrado(a)) - Number(cerrado(b)) ||
      String(a.fecha_inicio || '').localeCompare(String(b.fecha_inicio || '')) ||
      a.intensivo.localeCompare(b.intensivo)
  );
}

/** El apartado donde se hace el siguiente paso. Un día ya con grupos se termina en Entrenamientos. */
export function panelDelPaso(paso: SiguientePasoIntensivo['tipo']): PanelCurso {
  if (paso === 'configurar') return 'dias';
  if (paso === 'alumnos') return 'alumnos';
  if (paso === 'recuperaciones') return 'asistencia';
  if (paso === 'evaluacion') return 'diplomas';
  return 'grupos';
}

export function moverMes(mes: string, pasos: number, hoy = hoyMadridIso()) {
  const [a, m] = (mes || hoy.slice(0, 7)).split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1 + pasos, 1));
  return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Cuando el mes elegido está vacío: el curso más cercano, mejor uno que esté por venir. */
export function cursoMasCercano<C extends { fecha_inicio: string | null }>(cursos: C[], mes: string): C | null {
  const conFecha = cursos.filter((c) => c.fecha_inicio).sort((a, b) => String(a.fecha_inicio).localeCompare(String(b.fecha_inicio)));
  return conFecha.find((c) => String(c.fecha_inicio).slice(0, 7) > mes) || conFecha.filter((c) => String(c.fecha_inicio).slice(0, 7) < mes).pop() || null;
}
export const nombreMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} de ${a}`;
};
