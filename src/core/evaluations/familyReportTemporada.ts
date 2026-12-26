/**
 * Informes de TEMPORADA para familias (03/12/2026, Jose): Ocio (Navidad y final
 * de temporada) y Baby (solo si la familia lo pide). Mismo formato que el del
 * intensivo, «un poquillo más largo y más profundo porque son más sesiones».
 *
 * Parte pura (sin pantalla ni red): de los reportes de la ficha del niño
 * (obtener_historial_reportes_adaptativo_alumno_app) al modelo que pinta el PDF.
 *  · Sin tira de asistencia (son muchas sesiones): se cuenta el nº de sesiones.
 *  · Objetivos técnicos = habilidades REALES de su nivel valoradas por los
 *    entrenadores (conseguidas y en progreso); si no hay, los que proponga la IA.
 *  · Nunca entrenadores, incidencias ni «revisar nivel».
 */
import type { HistorialReporteAlumnoFichaApp } from '../reports/reportTypes';
import { classifyReportModality, sortReportHistory } from '../reports/reportHistory';
import { progresoHabilidadesNivel, type EstadoHabilidad } from '../reports/skillProgress';
import { nivelParaFamilia, nombreBonito } from './intensiveFamilyReport';
import {
  autonomiaCorta,
  objetivosLogrados,
  tecnicaParaFamilia,
  type EdicionFamilia,
  type EstadoObjetivo,
  type InformeFamilia,
} from './familyReport';

export type TipoInformeTemporada = 'NAVIDAD' | 'FINAL' | 'PUNTUAL';
export type ModalidadTemporada = 'OCIO' | 'BABY';

export const ETIQUETA_TIPO: Record<TipoInformeTemporada, string> = {
  NAVIDAD: 'Navidad',
  FINAL: 'Final de temporada',
  PUNTUAL: 'Resumen',
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const RECOMENDACION_INTERNA = /revisar nivel/i;

export type TemporadaInforme = { id: string; nombre: string; fecha_inicio?: string | null; fecha_fin?: string | null };

/** Reportes de esa modalidad dentro de la temporada, del más antiguo al más reciente. */
export function reportesDeTemporada(
  reportes: HistorialReporteAlumnoFichaApp[],
  modalidad: ModalidadTemporada,
  temporada?: TemporadaInforme | null
): HistorialReporteAlumnoFichaApp[] {
  const ini = String(temporada?.fecha_inicio || '').slice(0, 10);
  const fin = String(temporada?.fecha_fin || '').slice(0, 10);
  return sortReportHistory(reportes)
    .filter((r) => classifyReportModality(r.modalidad) === modalidad)
    .filter((r) => {
      const f = String(r.fecha || '').slice(0, 10);
      return f && (!ini || f >= ini) && (!fin || f <= fin);
    })
    .reverse();
}

function mesDe(iso: string) {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
  return m ? { anio: Number(m[1]), mes: Number(m[2]) - 1 } : null;
}

/** «Temporada 2026/2027 · de septiembre a diciembre». */
export function periodoTemporada(temporadaNombre: string, fechas: string[]): string {
  const orden = fechas.filter(Boolean).sort();
  const a = mesDe(orden[0] || '');
  const b = mesDe(orden[orden.length - 1] || '');
  const base = temporadaNombre ? `Temporada ${temporadaNombre}` : '';
  if (!a || !b) return base;
  const tramo = a.mes === b.mes && a.anio === b.anio ? MESES[a.mes] : `de ${MESES[a.mes]} a ${MESES[b.mes]}`;
  return [base, tramo].filter(Boolean).join(' · ');
}

export function tituloModalidad(modalidad: ModalidadTemporada, tipo: TipoInformeTemporada): string {
  const curso = modalidad === 'OCIO' ? 'Mítico Ocio' : 'Mítico Baby';
  return tipo === 'PUNTUAL' ? curso : `${curso} · ${ETIQUETA_TIPO[tipo]}`;
}

function remontesCorto(r: string | null | undefined) {
  const t = String(r || '').toLowerCase();
  if (!t) return '';
  if (t.includes('silla')) return 'Percha y silla';
  if (t.includes('percha')) return 'Percha';
  if (t.includes('cinta')) return 'Cinta';
  return '';
}

function pistaCorta(p: string | null | undefined) {
  const t = String(p || '').trim();
  if (/grande/i.test(t)) return 'Grande';
  if (/peque/i.test(t)) return 'Pequeña';
  return t;
}

const estadoObjetivo = (e: EstadoHabilidad): EstadoObjetivo | null =>
  e === 'conseguido' ? 'conseguido' : e === 'va_apareciendo' || e === 'todavia_no' ? 'en_progreso' : null;

export function informeFamiliaTemporada(args: {
  alumno: string;
  modalidad: ModalidadTemporada;
  tipo: TipoInformeTemporada;
  temporada: TemporadaInforme | null;
  reportes: HistorialReporteAlumnoFichaApp[];
  edicion: EdicionFamilia;
}): InformeFamilia {
  const { edicion } = args;
  const reps = reportesDeTemporada(args.reportes, args.modalidad, args.temporada);
  const ultimo = reps[reps.length - 1];
  const nivelActual = nivelParaFamilia(ultimo?.nivel_reportado);
  const masReciente = [...reps].reverse();
  const progreso = progresoHabilidadesNivel(masReciente, ultimo?.nivel_reportado);
  const valoradas = progreso
    .map((p) => ({ p, estado: estadoObjetivo(p.estado) }))
    .filter((x): x is { p: (typeof progreso)[number]; estado: EstadoObjetivo } => Boolean(x.estado));

  // 21/12 (Jose): en D+ con todos los focos conseguidos y perfeccionamiento valorado,
  // los objetivos que ve la familia son los de perfeccionamiento avanzado.
  const focos = progreso.filter((p) => p.habilidad.foco);
  const perfValoradas = valoradas.filter((x) => x.p.habilidad.perfeccionamiento);
  const perfeccionamiento = focos.length > 0 && focos.every((p) => p.estado === 'conseguido') && perfValoradas.length > 0;
  const objetivos = perfeccionamiento
    ? perfValoradas
        .slice(0, 6)
        .map(({ p, estado }) => ({ texto: p.habilidad.nombre, estado: edicion.objetivos[p.habilidad.nombre] || estado }))
    : valoradas.some((x) => !x.p.habilidad.perfeccionamiento)
    ? valoradas
        .filter((x) => !x.p.habilidad.perfeccionamiento)
        .sort((a, b) => Number(b.p.habilidad.foco) - Number(a.p.habilidad.foco) || (a.estado === 'conseguido' ? -1 : 1) - (b.estado === 'conseguido' ? -1 : 1))
        .slice(0, 5)
        .map(({ p, estado }) => ({ texto: p.habilidad.nombre, estado: edicion.objetivos[p.habilidad.nombre] || estado }))
    : edicion.lista.slice(0, 6).map((o) => ({ texto: o.texto, estado: edicion.objetivos[o.texto] || o.estado }));

  const ultimaAutonomia = masReciente.map((r) => r.autonomia).find((v) => String(v || '').trim());
  const ultimaTecnica = masReciente.map((r) => r.tecnica).find((v) => String(v || '').trim());
  const nombre = nombreBonito(args.alumno);
  const faseTecnica = edicion.faseTecnica || tecnicaParaFamilia(ultimaTecnica);
  // 11/12 (Jose): «Pista y remontes» (dónde esquía y qué remonte usa solo). Si no hay datos, su autonomía.
  const pista = pistaCorta(masReciente.slice(0, 4).map((r) => r.pista).find((v) => String(v || '').trim()));
  const remontes = remontesCorto(masReciente.slice(0, 4).map((r) => (r.remontes || []).join(' ')).find((v) => v.trim()));
  const pistaRemontes = [pista, remontes.toLowerCase()].filter(Boolean).join(' · ');
  const pistaValor = pistaRemontes ? pistaRemontes.charAt(0).toUpperCase() + pistaRemontes.slice(1) : '';
  return {
    nombre,
    nombrePila: nombre.split(' ')[0] || '',
    modalidad: tituloModalidad(args.modalidad, args.tipo),
    periodo: periodoTemporada(args.temporada?.nombre || '', reps.map((r) => r.fecha)),
    dias: [],
    // 03/12 (Jose): nunca el nº de sesiones (el cálculo puede fallar).
    // 11/12 (Jose): solo el nivel que tiene (sin «Empezó en»), la técnica actual, pista y remontes
    // y los objetivos logrados de la lista de abajo («3 de 5»).
    kpis: [
      { valor: nivelActual || '—', etiqueta: 'Nivel' },
      { valor: faseTecnica || '—', etiqueta: 'Técnica actual' },
      pistaValor ? { valor: pistaValor, etiqueta: 'Pista y remontes' } : { valor: autonomiaCorta(ultimaAutonomia) || '—', etiqueta: 'Autonomía' },
      perfeccionamiento ? { ...objetivosLogrados(objetivos), etiqueta: 'Perfeccionamiento' } : objetivosLogrados(objetivos),
    ],
    faseTecnica,
    objetivos,
    valoracion: edicion.valoracion,
    reto: edicion.reto,
    promo: args.modalidad === 'OCIO' ? 'ocio' : 'baby',
    nivel: nivelActual || '',
    // La escala de niveles (A a D+) es la de Ocio; Baby no la lleva.
    escala: args.modalidad === 'OCIO',
    preguntale: edicion.preguntale,
    ...(perfeccionamiento ? { perfeccionamiento: true } : {}),
  };
}

const plural = (d: string) => (d.endsWith('s') ? d : `${d}s`);

/** Lo más repetido de una lista (de más a menos), sin vacíos. */
function masRepetidos(valores: (string | null | undefined)[], n: number): string[] {
  const cuenta = new Map<string, number>();
  for (const v of valores) {
    const t = String(v || '').replace(/\s+/g, ' ').trim();
    if (t) cuenta.set(t, (cuenta.get(t) || 0) + 1);
  }
  return [...cuenta.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([t]) => t);
}

/** Notas negativas o internas que nunca deben llegar a la IA (Jose: nada que preocupe a los padres). */
const NOTA_DELICADA = /ca[ií]d|cay[oóe]|golpe|retras|m[aá]s peque|ritmo de la clase|se queja|compa[nñ]er|lesi|dolor|llor|mied|cansad|no escucha|dispers|distra|bloque|enfad|pelea|castig|ba[ñn]o|revisar nivel|no le gusta/i;

/**
 * Datos para la IA (03/12, versión Ocio). Jose: «Ocio pasa todo el año con nosotros, que sea
 * bien elaborado; no digas las sesiones que ha venido». Se manda la EVOLUCIÓN de la
 * temporada por tramos (inicio / mitad / ahora), lo que más se ha trabajado, cómo encaja en
 * su grupo estable y las notas positivas. Nunca: nº de sesiones, entrenadores, incidencias,
 * actitudes negativas ni «Revisar nivel».
 */
export function datosParaIATemporada(args: {
  alumno: string;
  modalidad: ModalidadTemporada;
  tipo: TipoInformeTemporada;
  temporada: TemporadaInforme | null;
  reportes: HistorialReporteAlumnoFichaApp[];
  informe: InformeFamilia;
  /** Grupo estable y día fijo de Ocio, si se conocen. */
  grupo?: { dia?: string | null; nombre?: string | null } | null;
}) {
  const reps = reportesDeTemporada(args.reportes, args.modalidad, args.temporada);
  const limpio = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const progreso = progresoHabilidadesNivel([...reps].reverse(), reps[reps.length - 1]?.nivel_reportado);
  // Tres tramos de la temporada (o los que haya): cómo empezó, cómo siguió y cómo está ahora.
  const n = reps.length;
  const cortes = n >= 6 ? [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n] : n >= 2 ? [0, Math.ceil(n / 2), n] : [0, n];
  const nombresTramo = cortes.length === 4 ? ['al empezar', 'a mitad', 'ahora'] : cortes.length === 3 ? ['al empezar', 'ahora'] : ['ahora'];
  const tramos = nombresTramo.map((nombre, i) => {
    const t = reps.slice(cortes[i], cortes[i + 1]);
    const meses = [...new Set(t.map((r) => MESES[Number(String(r.fecha).slice(5, 7)) - 1]).filter(Boolean))];
    return {
      cuando: `${nombre}${meses.length ? ` (${meses.join(', ')})` : ''}`,
      nivel: masRepetidos(t.map((r) => nivelParaFamilia(r.nivel_reportado)), 1)[0] || '',
      tecnica: masRepetidos(t.map((r) => tecnicaParaFamilia(r.tecnica)), 2).join(' / '),
      autonomia: masRepetidos(t.map((r) => r.autonomia), 1)[0] || '',
      lo_que_mas_mejoraba: masRepetidos(t.flatMap((r) => r.mejoras_hoy || [r.mejora_hoy]), 3),
    };
  });
  const actitud = masRepetidos(reps.map((r) => r.actitud), 1)[0] || '';
  const ritmo = masRepetidos(reps.map((r) => r.ritmo_grupo), 1)[0] || '';
  const notas = [...reps]
    .reverse()
    .flatMap((r) => [r.observaciones_generales, r.actitud_comentario, ...Object.values(r.notas_habilidades || {})])
    .map(limpio)
    .filter((t) => t.length > 8 && !NOTA_DELICADA.test(t))
    .slice(0, 14);
  const recomendaciones = masRepetidos(
    [...reps].reverse().slice(0, 6).map((r) => (RECOMENDACION_INTERNA.test(String(r.recomendacion || '')) ? '' : r.recomendacion)),
    2
  );
  return {
    nombre: args.informe.nombrePila,
    curso: args.modalidad === 'OCIO' ? 'Mítico Ocio' : 'Mítico Baby',
    tipo_informe: args.tipo,
    periodo: args.informe.periodo,
    grupo_estable: args.modalidad === 'OCIO' && args.grupo?.dia ? `grupo estable de los ${plural(String(args.grupo.dia).toLowerCase())}` : '',
    nivel_inicio_temporada: nivelParaFamilia(reps[0]?.nivel_reportado),
    nivel_actual: nivelParaFamilia(reps[n - 1]?.nivel_reportado),
    evolucion_por_tramos: tramos,
    lo_que_mas_ha_trabajado: masRepetidos(reps.flatMap((r) => r.mejoras_hoy || [r.mejora_hoy]), 5),
    habilidades_conseguidas: progreso.filter((p) => p.estado === 'conseguido').map((p) => p.habilidad.nombre),
    habilidades_en_progreso: progreso.filter((p) => p.estado === 'va_apareciendo' || p.estado === 'todavia_no').map((p) => p.habilidad.nombre),
    remontes: remontesCorto(reps.slice(-4).map((r) => (r.remontes || []).join(' ')).find((v) => v.trim())),
    pista: masRepetidos(reps.slice(-4).map((r) => pistaCorta(r.pista)), 1)[0] || '',
    // Solo si es claramente positivo; si no, no se manda.
    actitud_habitual: /muy buena|buena/i.test(actitud) ? actitud : '',
    encaje_en_su_grupo: /podr[ií]a ir con nivel superior|r[aá]pido/i.test(ritmo) ? 'va por delante de su grupo' : '',
    recomendacion_entrenadores: recomendaciones,
    // Notas de trabajo (correcciones técnicas incluidas): la IA las usa para entender en qué está,
    // nunca para contar lo que no le sale (lo dice el prompt).
    notas_entrenadores: notas,
  };
}

/**
 * 21/12 (Jose: «ponía que era una C y en la hoja de niveles una D»): niveles de la escala (A-D+)
 * que el texto nombra, como «en C+», «nivel D» o «de B+ a C». Solo letras mayúsculas detrás de
 * esas palabras, para no confundir la preposición «A» con el nivel.
 */
export function nivelesEnTexto(texto: string): string[] {
  const re = /(?:^|[^\p{L}])(?:nivel(?:es)?|en|a|al|de|del|un|una|el|su|y|o|entre|hasta|desde|como)\s+([A-D]\+?)(?![\p{L}\d])/gu;
  return [...new Set([...String(texto || '').matchAll(re)].map((m) => m[1]))];
}

/** El texto nombra niveles pero ninguno es el actual (el que sale en el recuadro y en la escala). */
export function nivelContradice(valoracion: string, nivelActual: string): string {
  const actual = String(nivelActual || '').trim();
  if (!/^[A-D]\+?$/.test(actual)) return '';
  const nombrados = nivelesEnTexto(valoracion);
  return nombrados.length && !nombrados.includes(actual) ? nombrados[nombrados.length - 1] : '';
}

export function avisosTemporada(informe: InformeFamilia, sesiones: number): string[] {
  const avisos: string[] = [];
  const otro = nivelContradice(informe.valoracion, informe.nivel || '');
  if (otro)
    avisos.push(`El texto dice nivel ${otro} pero su nivel actual es ${informe.nivel}: pulsa «Rehacer con IA» o corrígelo`);
  if (!sesiones) avisos.push('Sin reportes en esta temporada');
  else if (sesiones < 3) avisos.push('Tiene muy pocos reportes: revisa bien el texto');
  if (sesiones && !informe.objetivos.length) avisos.push('Faltan los objetivos técnicos: pulsa «Rehacer con IA»');
  if (informe.valoracion && informe.reto && !String(informe.reto.texto || '').trim())
    avisos.push('Falta «Por qué es importante»: pulsa «Rehacer con IA» o escríbelo');
  return avisos;
}

/** Qué informe toca por la fecha: hasta el 15 de febrero, Navidad; después, final. */
export function tipoSugerido(hoyIso: string): Exclude<TipoInformeTemporada, 'PUNTUAL'> {
  const m = mesDe(hoyIso);
  if (!m) return 'NAVIDAD';
  const dia = Number(String(hoyIso).slice(8, 10)) || 1;
  if (m.mes >= 8 || m.mes === 0 || (m.mes === 1 && dia <= 15)) return 'NAVIDAD';
  return 'FINAL';
}
