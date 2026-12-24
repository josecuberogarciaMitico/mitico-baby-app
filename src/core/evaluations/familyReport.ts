/**
 * Informe para las familias (02/12/2026, Jose): «quiero que salga de la app ya
 * listo, con botón de enviar a WhatsApp, sin pasar por Claude».
 *
 * Este archivo es la parte pura (sin pantalla ni red):
 * - el modelo de datos del informe que pinta el PDF con el diseño aprobado;
 * - cómo se construye para un Intensivo con lo que ya hay en la app
 *   (resumen final, reportes, días y asistencia);
 * - cómo se guarda lo que coordinación revisa (valoración, fase técnica,
 *   próximo reto, objetivos y «aprobado») en las columnas que ya existen
 *   (intensivo_alumnos.texto_familia y mensaje_familia), sin migraciones.
 *
 * Reglas de contenido (Jose): solo datos de los reportes, nunca comentarios
 * internos ni nombres de entrenadores, sin diario por sesión, cercano pero
 * técnico y profesional.
 */
import { construirInformeIntensivo, nombreBonito } from './intensiveFamilyReport';
import type { ReporteDetalleIntensivoApp, ResumenFinalIntensivoApp } from './evaluationTypes';
import type { HistorialReporteAlumnoFichaApp } from '../reports/reportTypes';
import { classifyReportModality } from '../reports/reportHistory';
import { TECHNICAL_LEVELS } from '../levels/levelContract';
import { habilidadesDelNivel } from '../../lib/adaptiveReport';
import { textoArchivoSeguro } from '../text/normalizeText';

export type EstadoObjetivo = 'conseguido' | 'en_progreso';
export type DiaInforme = { jornada: number; etiqueta: string; asistio: boolean | null };
export type KpiInforme = { valor: string; sufijo?: string; etiqueta: string };
export type RetoInforme = { titulo: string; texto: string };

export type InformeFamilia = {
  /** Nombre completo, bonito («Ainhoa Montero Calzadilla»). */
  nombre: string;
  nombrePila: string;
  /** «Intensivo Nov Domingos» o «Mítico Ocio». */
  modalidad: string;
  /** «Domingos 8, 15, 22 y 29 de noviembre de 2026». */
  periodo: string;
  dias: DiaInforme[];
  kpis: KpiInforme[];
  faseTecnica: string;
  objetivos: { texto: string; estado: EstadoObjetivo }[];
  valoracion: string;
  reto: RetoInforme | null;
  /** 03/12: qué se ofrece en «Por si os interesa» (por defecto, el del intensivo). */
  promo?: 'intensivo' | 'ocio' | 'baby';
  /** 11/12: nivel actual («B+»): va en el título de los objetivos y se resalta en la escala. */
  nivel?: string;
  /** 11/12: añade la hoja «Los niveles de la escuela» con el botón «Ver escala de niveles». */
  escala?: boolean;
  /** 11/12: «Pregúntale a Lucía: …», dentro del recuadro del reto. */
  preguntale?: string;
  /** 21/12: ya consigue los focos de D+ y los objetivos son los de perfeccionamiento avanzado. */
  perfeccionamiento?: boolean;
};

/** Lo que coordinación revisa y se guarda por niño. */
export type EdicionFamilia = {
  valoracion: string;
  faseTecnica: string;
  reto: RetoInforme | null;
  /** Cambios de estado de objetivos hechos a mano: { «Viraje fundamental»: 'conseguido' }. */
  objetivos: Record<string, EstadoObjetivo>;
  /**
   * 03/12: objetivos propuestos por la IA a partir de los reportes (técnica de cada
   * jornada y recomendaciones). Se usan cuando los reportes no traen habilidades valoradas.
   */
  lista: { texto: string; estado: EstadoObjetivo }[];
  /** 11/12: frase de «Pregúntale a …» (la propone la IA y se puede editar). */
  preguntale: string;
  aprobado: boolean;
};

export const EDICION_VACIA: EdicionFamilia = { valoracion: '', faseTecnica: '', reto: null, objetivos: {}, lista: [], preguntale: '', aprobado: false };

// ---------------------------------------------------------------------------
// Guardado en las columnas existentes:
//   texto_familia   = la valoración (texto normal, legible desde cualquier sitio);
//   mensaje_familia = {"v":2, fase, reto, objetivos, aprobado} en JSON.
// mensaje_familia era el WhatsApp redactado por la IA (10/11); desde la app 249 el
// mensaje lo pone la app, así que ese campo queda libre. Si contiene texto antiguo
// (no JSON), se ignora y se trata como «sin revisar».
// ---------------------------------------------------------------------------
export function leerEdicion(textoFamilia: string | null | undefined, mensajeFamilia: string | null | undefined): EdicionFamilia {
  const valoracion = String(textoFamilia || '').trim();
  let extra: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(String(mensajeFamilia || ''));
    if (parsed && typeof parsed === 'object' && (parsed as { v?: unknown }).v === 2) extra = parsed as Record<string, unknown>;
  } catch {
    /* texto antiguo: se ignora */
  }
  const retoCrudo = extra.reto as { titulo?: unknown; texto?: unknown } | null | undefined;
  const reto =
    retoCrudo && (String(retoCrudo.titulo || '').trim() || String(retoCrudo.texto || '').trim())
      ? { titulo: String(retoCrudo.titulo || '').trim(), texto: String(retoCrudo.texto || '').trim() }
      : null;
  const objetivos: Record<string, EstadoObjetivo> = {};
  const crudos = (extra.objetivos || {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(crudos)) if (v === 'conseguido' || v === 'en_progreso') objetivos[k] = v;
  const lista = (Array.isArray(extra.objetivos_lista) ? (extra.objetivos_lista as { texto?: unknown; estado?: unknown }[]) : [])
    .map((o) => ({ texto: String(o?.texto || '').trim(), estado: (o?.estado === 'conseguido' ? 'conseguido' : 'en_progreso') as EstadoObjetivo }))
    .filter((o) => o.texto)
    .slice(0, 6);
  return {
    valoracion,
    faseTecnica: String(extra.fase || '').trim(),
    reto,
    objetivos,
    lista,
    preguntale: String(extra.preguntale || '').trim(),
    aprobado: Boolean(extra.aprobado) && Boolean(valoracion),
  };
}

export function guardarEdicion(e: EdicionFamilia): { texto: string; mensaje: string } {
  return {
    texto: e.valoracion.trim(),
    mensaje: JSON.stringify({
      v: 2,
      fase: e.faseTecnica.trim(),
      reto: e.reto && (e.reto.titulo.trim() || e.reto.texto.trim()) ? { titulo: e.reto.titulo.trim(), texto: e.reto.texto.trim() } : null,
      objetivos: e.objetivos,
      objetivos_lista: e.lista.filter((o) => o.texto.trim()).slice(0, 6),
      preguntale: (e.preguntale || '').trim(),
      aprobado: e.aprobado && Boolean(e.valoracion.trim()),
    }),
  };
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function fechaIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

/** «2026-11-08» → «Dom 08/11». */
export function etiquetaDia(iso: string): string {
  const d = fechaIso(iso);
  if (!d) return '';
  return `${DIAS_CORTOS[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function unirY(partes: string[]) {
  return partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/**
 * «Domingos 8, 15, 22 y 29 de noviembre de 2026» si todos caen el mismo día de la
 * semana y mes; si no, «8, 9 y 10 de diciembre de 2026» o «Del 28 de diciembre de
 * 2026 al 3 de enero de 2027».
 */
export function textoPeriodo(fechas: string[]): string {
  const ds = fechas.map(fechaIso).filter((d): d is Date => Boolean(d)).sort((a, b) => a.getTime() - b.getTime());
  if (!ds.length) return '';
  const primero = ds[0];
  const ultimo = ds[ds.length - 1];
  const mismoMes = ds.every((d) => d.getUTCMonth() === primero.getUTCMonth() && d.getUTCFullYear() === primero.getUTCFullYear());
  if (mismoMes) {
    const numeros = unirY(ds.map((d) => String(d.getUTCDate())));
    const cola = `de ${MESES[primero.getUTCMonth()]} de ${primero.getUTCFullYear()}`;
    const mismoDia = ds.length > 1 && ds.every((d) => d.getUTCDay() === primero.getUTCDay());
    if (mismoDia) {
      const dia = DIAS[primero.getUTCDay()];
      const plural = dia.endsWith('s') ? dia : `${dia}s`;
      return `${plural.charAt(0).toUpperCase()}${plural.slice(1)} ${numeros} ${cola}`;
    }
    return `${numeros} ${cola}`;
  }
  const f = (d: Date) => `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
  return `Del ${f(primero)} al ${f(ultimo)}`;
}

// ---------------------------------------------------------------------------
// Textos de los reportes, tal como deben leerse en un informe
// ---------------------------------------------------------------------------
/** «Fundamental» → «Viraje fundamental» (resto igual). */
export function tecnicaParaFamilia(tecnica: string | null | undefined): string {
  const t = String(tecnica || '').trim();
  if (/^fundamental$/i.test(t)) return 'Viraje fundamental';
  return t;
}

/** Autonomía corta para la tarjeta del PDF (como en los informes aprobados). */
export function autonomiaCorta(autonomia: string | null | undefined): string {
  const t = String(autonomia || '').trim();
  if (!t) return '';
  if (/total/i.test(t)) return 'Total';
  if (/pista grande/i.test(t)) return 'Pista grande';
  if (/pista peque/i.test(t)) return 'Pista pequeña';
  if (/constante/i.test(t)) return 'Con ayuda';
  if (/puntual/i.test(t)) return 'Apoyo puntual';
  return t;
}

/** Recomendaciones que son de uso interno y no van a la familia. */
const RECOMENDACION_INTERNA = /revisar nivel/i;

// ---------------------------------------------------------------------------
// Intensivo
// ---------------------------------------------------------------------------
export type DiaIntensivo = { intensivo_dia_id: string; numero_dia: number; fecha: string };
/** Estado de asistencia guardado para ese niño y día (PRESENTE, NO_PRESENTADO, BAJA_AVISADA) o null si no hay registro. */
export type AsistenciaPorDia = Record<string, string | null | undefined>;

const ESTADOS_FALTA = new Set(['NO_PRESENTADO', 'BAJA_AVISADA', 'AUSENTE']);

/** Quita la palabra «Intensivo» repetida y pone mayúscula inicial en cada palabra. */
export function modalidadIntensivo(nombre: string): string {
  const t = String(nombre || '')
    .toLowerCase()
    .replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase())
    .trim();
  return /^intensivo\b/i.test(t) ? t : `Intensivo ${t}`.trim();
}

export function informeFamiliaIntensivo(args: {
  registro: ResumenFinalIntensivoApp;
  reportes: ReporteDetalleIntensivoApp[];
  dias: DiaIntensivo[];
  asistencia: AsistenciaPorDia;
  edicion: EdicionFamilia;
}): InformeFamilia {
  const { registro, reportes, edicion } = args;
  const base = construirInformeIntensivo(registro, reportes, { fechas: '' });
  const diasOrden = [...args.dias].sort((a, b) => (a.numero_dia || 0) - (b.numero_dia || 0) || String(a.fecha).localeCompare(String(b.fecha)));
  const fechasConReporte = new Set(reportes.map((r) => String(r.fecha).slice(0, 10)));

  const todos: DiaInforme[] = diasOrden.map((d, i) => {
    const estado = String(args.asistencia[d.intensivo_dia_id] || '').toUpperCase();
    const fecha = String(d.fecha).slice(0, 10);
    let asistio: boolean | null;
    if (estado === 'PRESENTE') asistio = true;
    else if (ESTADOS_FALTA.has(estado)) asistio = false;
    else if (fechasConReporte.has(fecha)) asistio = true;
    else asistio = null; // sin pasar lista todavía: «Pendiente»
    return { jornada: d.numero_dia || i + 1, etiqueta: etiquetaDia(fecha), asistio };
  });
  // 03/12 (Jose, caso Javier): los primeros días sin asistencia ni reporte, antes del primer día
  // con datos, son de antes de que se apuntara (alta tardía): no cuentan para ese niño.
  const primero = todos.findIndex((d) => d.asistio !== null);
  const inicio = primero > 0 ? primero : 0;
  const dias = todos.slice(inicio);
  const fechasNino = diasOrden.slice(inicio).map((d) => d.fecha);

  const hechos = dias.filter((d) => d.asistio !== null);
  const asistidos = hechos.filter((d) => d.asistio).length;

  // Habilidades valoradas en los reportes; si no hay, los objetivos que propuso la IA
  // a partir de la técnica de cada jornada (03/12).
  // 09/12 (Jose: «siempre repites lo del pie exterior»): con las habilidades reales, hasta 3
  // conseguidas y hasta 2 que está trabajando, para que se vea el siguiente paso de verdad.
  const conseguidas = base.habilidades.filter((h) => h.estado === 'Lo consigue');
  const trabajando = base.habilidades.filter((h) => h.estado !== 'Lo consigue');
  const elegidas = [...conseguidas.slice(0, 5 - Math.min(2, trabajando.length)), ...trabajando.slice(0, 2)];
  const objetivos = base.habilidades.length
    ? elegidas.map((h) => {
        const automatico: EstadoObjetivo = h.estado === 'Lo consigue' ? 'conseguido' : 'en_progreso';
        return { texto: h.nombre, estado: edicion.objetivos[h.nombre] || automatico };
      })
    : edicion.lista.slice(0, 6).map((o) => ({ texto: o.texto, estado: edicion.objetivos[o.texto] || o.estado }));
  const ordenRep = [...reportes].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const ultimaTecnica = [...ordenRep].reverse().map((r) => r.tecnica).find((v) => String(v || '').trim());
  const faseTecnica = edicion.faseTecnica || tecnicaParaFamilia(ultimaTecnica);

  return {
    nombre: nombreBonito(registro.alumno),
    nombrePila: base.nombre,
    modalidad: modalidadIntensivo(registro.intensivo),
    periodo: textoPeriodo(fechasNino),
    dias,
    // 11/12 (Jose): nivel primero; la asistencia, solo un recuadro (sin la línea de jornadas en el PDF).
    kpis: [
      { valor: base.nivelFinal || '—', etiqueta: 'Nivel' },
      { valor: faseTecnica || '—', etiqueta: 'Técnica actual' },
      objetivosLogrados(objetivos),
      { valor: `${asistidos} de ${hechos.length || dias.length} días`, etiqueta: 'Asistencia' },
    ],
    faseTecnica,
    objetivos,
    valoracion: edicion.valoracion,
    reto: edicion.reto,
    nivel: base.nivelFinal || '',
    escala: true,
    preguntale: edicion.preguntale,
  };
}

/**
 * Recuadro «Objetivos», con los mismos objetivos que salen en la lista.
 * 21/12 (Jose: «veo 0 de 4… no tiene sentido y desmotiva»): antes decía «Objetivos logrados ·
 * 0 de 4». Ahora se llama «Objetivos del nivel», usa las mismas palabras que las etiquetas de
 * la lista y nunca pone un cero: lo conseguido («2 conseguidos») o, si todavía no hay ninguno,
 * lo que está trabajando («4 en progreso»). El detalle va en la lista de debajo.
 */
export function objetivosLogrados(objetivos: { estado: EstadoObjetivo }[]): KpiInforme {
  const hechos = objetivos.filter((o) => o.estado === 'conseguido').length;
  const valor = !objetivos.length
    ? '—'
    : hechos
      ? `${hechos} ${hechos === 1 ? 'conseguido' : 'conseguidos'}`
      : `${objetivos.length} en progreso`;
  return { valor, etiqueta: 'Objetivos del nivel' };
}

/**
 * 11/12 (Jose: «hazlo profesional»): nombre de cada habilidad del catálogo como lo diría una
 * escuela de esquí a los padres. Solo cambia cómo se ve (PDF y editor): los objetivos se
 * siguen guardando con el nombre del catálogo, así no se pierde nada de lo ya revisado.
 */
const NOMBRE_FAMILIA: Record<string, string> = {
  'Confianza y adaptación': 'Confianza en la nieve',
  'Equilibrio y deslizamiento': 'Equilibrio al deslizarse',
  'Posición y flexión básica': 'Posición fundamental',
  'Cuña y frenada': 'Frenada en cuña',
  'Dirección y giro': 'Giro hacia los dos lados',
  'Control de velocidad': 'Control de la velocidad con el viraje',
  'Giros en cuña encadenados': 'Virajes en cuña enlazados',
  'Flexión-extensión básica': 'Flexión de piernas en cada viraje',
  Paralelismo: 'Paralelismo de los esquís',
  'Equilibrio / centralidad': 'Posición centrada sobre los esquís',
  'Apoyo exterior / presión': 'Apoyo en el esquí exterior',
  'Rotación de piernas': 'Giro con las piernas y el tronco estable',
  Canteo: 'Uso de los cantos',
  'Flexión-extensión': 'Flexión-extensión en el cambio de viraje',
  'Flexión-extensión / gestión de presión': 'Absorción del terreno',
  'Radio / trayectoria': 'Tamaño y trayectoria del viraje',
  Transición: 'Enlace entre virajes',
  'Ritmo / coordinación': 'Ritmo y coordinación',
  'Angulación / inclinación': 'Angulación',
  'Uso de bastón': 'Uso del bastón',
  'Conducción y presión': 'Conducción del viraje',
  'Adaptación a terreno y velocidad': 'Adaptación al terreno y la velocidad',
  // 21/12: perfeccionamiento avanzado de D+.
  'Giro corto conducido': 'Viraje corto conducido',
  'Disociación tronco-piernas': 'Disociación entre tronco y piernas',
  'Angulación de cadera y rodilla': 'Angulación de cadera y rodilla en el viraje',
  'Toma de canto al inicio del giro': 'Toma de canto al inicio del viraje',
  'Independencia de piernas (esquí interior)': 'Independencia de piernas',
  'Posición centrada en velocidad': 'Posición centrada a más velocidad',
};

export function nombreObjetivoFamilia(texto: string): string {
  return NOMBRE_FAMILIA[String(texto || '').trim()] || texto;
}

/** Avisos que conviene mirar antes de aprobar (no bloquean). */
export function avisosIntensivo(registro: ResumenFinalIntensivoApp, informe: InformeFamilia): string[] {
  const avisos: string[] = [];
  if (!registro.nivel_final_confirmado && !registro.nivel_final_confirmado_id) avisos.push('Falta confirmar el nivel final');
  if (!Number(registro.total_reportes || 0)) avisos.push('Sin reportes de los entrenadores');
  // 03/12 (Jose): avisos que digan qué hacer. Los objetivos y el «por qué» los pone la IA:
  // si faltan, se arregla con «Rehacer con IA» (antes decía «no tienen habilidades valoradas»).
  else if (!informe.objetivos.length) avisos.push('Faltan los objetivos técnicos: pulsa «Rehacer con IA»');
  if (informe.valoracion && informe.reto && !String(informe.reto.texto || '').trim())
    avisos.push('Falta «Por qué es importante»: pulsa «Rehacer con IA» o escríbelo');
  const sinMarcar = informe.dias.filter((d) => d.asistio === null).map((d) => d.etiqueta);
  if (sinMarcar.length)
    avisos.push(`Asistencia sin marcar: ${sinMarcar.join(', ')} (se marca en el intensivo, paso 3)`);
  return avisos;
}

/**
 * Datos que se mandan a la IA (03/12, segunda versión): lo mismo que se usó para los
 * informes que Jose aprobó a mano. Por jornada: asistencia, nivel, técnica, pista,
 * autonomía, actitud, recomendación y las notas escritas de los entrenadores.
 * Nunca el nombre del entrenador. «Revisar nivel» (uso interno) no se manda.
 * La IA tiene orden de quedarse solo con lo técnico y lo positivo de las notas.
 */
export function datosParaIA(registro: ResumenFinalIntensivoApp, reportes: ReporteDetalleIntensivoApp[], informe: InformeFamilia) {
  const base = construirInformeIntensivo(registro, reportes, { fechas: informe.periodo });
  const orden = [...reportes].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const limpio = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const jornadas = informe.dias.map((d, i) => {
    const r = orden.find((x) => (x.numero_dia || 0) === d.jornada) || null;
    const asistencia = d.asistio === true ? 'asistió' : d.asistio === false ? 'no asistió' : 'sin dato';
    if (!r) return { jornada: d.jornada || i + 1, fecha: d.etiqueta, asistencia, reporte: 'sin reporte' };
    const recomendacion = RECOMENDACION_INTERNA.test(String(r.recomendacion_proxima_sesion || '')) ? '' : limpio(r.recomendacion_proxima_sesion);
    const notas = [r.tecnica_comentario, r.autonomia_comentario, r.recomendacion_comentario, r.actitud_comentario, r.observaciones_generales]
      .map(limpio)
      .filter(Boolean)
      .join(' · ')
      .slice(0, 400);
    // 09/12: lo que de verdad valoran los entrenadores en cada jornada (antes no llegaba a la IA
    // y por eso proponía siempre «apoyo en el esquí exterior»).
    const habilidades = Object.fromEntries(
      Object.entries(r.evaluacion_tecnica || {})
        .filter(([id, v]) => NOMBRE_HABILIDAD.has(id) && limpio(v))
        .map(([id, v]) => [NOMBRE_HABILIDAD.get(id) as string, limpio(v)])
    );
    const notasHabilidad = Object.fromEntries(
      Object.entries(r.notas_habilidades || {})
        .filter(([id, v]) => NOMBRE_HABILIDAD.has(id) && limpio(v).length > 5)
        .map(([id, v]) => [NOMBRE_HABILIDAD.get(id) as string, limpio(v).slice(0, 300)])
    );
    return {
      jornada: d.jornada || i + 1,
      fecha: d.etiqueta,
      asistencia,
      nivel: limpio(r.nivel_reportado),
      tecnica: tecnicaParaFamilia(r.tecnica),
      pista: limpio(r.pista),
      autonomia: limpio(r.autonomia),
      actitud: limpio(r.actitud),
      recomendacion,
      notas_entrenadores: notas,
      habilidades_valoradas: habilidades,
      notas_por_habilidad: notasHabilidad,
      lo_que_mas_mejoro: (r.mejoras_hoy || []).map(limpio).filter(Boolean).slice(0, 8),
      prioridades_siguiente_sesion: (r.prioridades_proxima_sesion || []).map(limpio).filter(Boolean).slice(0, 4),
    };
  });
  return {
    nombre: informe.nombrePila,
    modalidad: informe.modalidad,
    periodo: informe.periodo,
    // 11/12: se cuenta de los días (los recuadros ya no empiezan por la asistencia). Mismo formato: «3/4 jornadas».
    asistencia: `${informe.dias.filter((d) => d.asistio).length}/${informe.dias.filter((d) => d.asistio !== null).length || informe.dias.length} jornadas`,
    nivel_inicio: base.nivelInicio,
    nivel_final: base.nivelFinal,
    habilidades: base.habilidades.map((h) => ({ habilidad: h.nombre, como_va: h.estado, que_es: h.ayuda })),
    actitud: base.actitud,
    autonomia: base.autonomia,
    proximos_objetivos: base.objetivos,
    jornadas,
  };
}

/** Nombre de cada habilidad del catálogo por su id («angulacion_inclinacion» → «Angulación / inclinación»). */
const NOMBRE_HABILIDAD: Map<string, string> = (() => {
  const m = new Map<string, string>();
  TECHNICAL_LEVELS.forEach((nivel) => habilidadesDelNivel(nivel).forEach((h) => m.set(h.id, h.nombre)));
  return m;
})();

/**
 * 09/12 (Jose, caso Alma): la vista de reportes de intensivo no trae las habilidades valoradas,
 * las notas por habilidad ni las prioridades. Se completan con el historial del niño (la misma
 * función que usa su ficha), emparejando por fecha y solo con reportes de intensivo.
 * No cambia nada de lo que ya venía.
 */
export function completarReportesIntensivo(
  reportes: ReporteDetalleIntensivoApp[],
  historial: HistorialReporteAlumnoFichaApp[]
): ReporteDetalleIntensivoApp[] {
  if (!historial.length) return reportes;
  const porFecha = new Map<string, HistorialReporteAlumnoFichaApp>();
  for (const h of historial) {
    if (classifyReportModality(h.modalidad) !== 'INTENSIVOS') continue;
    const f = String(h.fecha || '').slice(0, 10);
    if (f && !porFecha.has(f)) porFecha.set(f, h);
  }
  return reportes.map((r) => {
    const h = porFecha.get(String(r.fecha || '').slice(0, 10));
    if (!h) return r;
    return {
      ...r,
      evaluacion_tecnica: r.evaluacion_tecnica ?? h.evaluacion_tecnica ?? null,
      mejoras_hoy: r.mejoras_hoy ?? h.mejoras_hoy ?? null,
      prioridades_proxima_sesion: r.prioridades_proxima_sesion ?? h.prioridades_proxima_sesion ?? null,
      notas_habilidades: r.notas_habilidades ?? h.notas_habilidades ?? null,
      reporte_version: r.reporte_version ?? h.reporte_version ?? null,
    };
  });
}

/** «Informe Ainhoa Montero Calzadilla - Intensivo Nov Domingos.pdf» (sin tildes). */
export function nombreArchivoFamilia(nombre: string, modalidad: string) {
  const limpio = textoArchivoSeguro;
  return `Informe ${limpio(nombre) || 'Alumno'} - ${limpio(modalidad)}.pdf`;
}
