// «Para aprobar» (28/12/2026): lógica pura, sin red ni React.
//
// Con lo que la IA ha entendido del WhatsApp de una familia (LecturaWa) y los datos
// reales de los turnos, decide qué cambio se propone y qué respuesta se deja escrita.
// La IA solo lee: el niño, el turno, el grupo y el hueco se buscan siempre aquí.
// Nada de esto escribe: se ejecuta solo si Jose pulsa «Aprobar» (paraAprobarService).
import { babyGroupMaximum } from '../baby/babyPolicy';
import { addIsoDays, isBabyAgendaSession, mondayOfIsoWeek, normalizeAgendaModality } from '../agenda/agendaRelocation';
import { applyOcioRelocationsToStableGroup, activeOcioRelocationsForWindow, type OcioCambioPuntualApp } from '../ocio/ocioRelocation';
import type { OcioAlumnoApp, OcioGrupoApp } from '../ocio/ocioTypes';
import type { IntensivoAsistenciaApp } from '../intensivos/intensiveTypes';
import type { AgendaAlumnoSesionApp } from '../agenda/agendaTypes';
import {
  alumnosSinColocar,
  buscarAlumnos,
  diaDesdeTexto,
  etiquetaTurno,
  filtrarTurnos,
  horaCorta,
  limpiarIntent,
  nombreBonito,
  sinNivel,
  sugerirGrupoDestino,
  type IntentAccion,
  type TurnoBaby,
} from './pacoAccionesLogic';

const TIPOS = ['cambio_dia', 'falta_en_lista', 'apuntar', 'ausencia', 'recuperar', 'otro', 'nada'] as const;
export type TipoLectura = (typeof TIPOS)[number];

export type LecturaWa = Pick<
  IntentAccion,
  'dia_destino' | 'fecha_destino' | 'hora_destino' | 'dia_origen' | 'fecha_origen' | 'hora_origen'
> & {
  tipo: TipoLectura;
  ninos: string[];
  enfermo: boolean;
  delicado: boolean;
  /** Además de eso pregunta o pide otra cosa: la respuesta corta no basta. */
  pide_mas: boolean;
};

export function limpiarLectura(crudo: unknown): LecturaWa {
  const o = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
  const { dia_destino, fecha_destino, hora_destino, dia_origen, fecha_origen, hora_origen } = limpiarIntent(o);
  return {
    tipo: TIPOS.find((t) => t === o.tipo) || 'otro',
    ninos: Array.isArray(o.ninos) ? o.ninos.map((n) => String(n ?? '').trim()).filter(Boolean).slice(0, 5) : [],
    dia_destino: diaDesdeTexto(dia_destino),
    fecha_destino,
    hora_destino,
    dia_origen: diaDesdeTexto(dia_origen),
    fecha_origen,
    hora_origen,
    enfermo: o.enfermo === true,
    delicado: o.delicado === true,
    pide_mas: o.pide_mas === true,
  };
}

export const LECTURA_VACIA: LecturaWa = limpiarLectura({ tipo: 'otro' });

/** Lo que se elige cuando el mensaje vale para todos los hermanos. */
export const TODOS = 'todos';

export type NinoWa = { id: string; nombre: string; seccion: string | null };

export type CambioNino = {
  alumno_id: string;
  nombre: string;
  quitar: { sesion_alumno_id: string; sesion_id: string; turno: string } | null;
  meter: { sesion_id: string; grupo_id: string | null; grupo: string | null; turno: string; nivel: string } | null;
  /** Ocio con grupos de la semana sin crear: «cambio puntual», como en la pantalla de Ocio. */
  reubicar?: { fecha: string; grupo_id: string } | null;
  /** Intensivos: «No viene» de ese día (deja la recuperación) y, si se puede, grupo donde recupera. */
  falta?: { intensivo_id: string; intensivo_dia_id: string; dia: string; recuperar: { grupo_id: string; turno: string } | null } | null;
};

/** Grupos fijos de Ocio, sus alumnos y los cambios puntuales. */
export type DatosOcio = { grupos: OcioGrupoApp[]; alumnos: OcioAlumnoApp[]; cambios: OcioCambioPuntualApp[] };
export type DiaIntensivoNino = Pick<
  IntensivoAsistenciaApp,
  'intensivo_id' | 'intensivo_dia_id' | 'intensivo' | 'numero_dia' | 'fecha' | 'hora_inicio' | 'hora_fin' | 'alumno_id' | 'estado'
>;

export type PlanAprobar = {
  titulo: string;
  cambios: CambioNino[];
  /** «Qué hará», en frases para Jose. */
  lineas: string[];
  /** Lo que Jose tiene que saber o decidir. */
  avisos: string[];
  /** Respuesta ya escrita. null = que la redacte Paco (con `instruccion` si la hay). */
  respuesta: string | null;
  instruccion: string | null;
  elegirNino: NinoWa[];
  /** Otros turnos en los que también cabe. */
  alternativas: { sesion_id: string; label: string }[];
};

export type EntradaPlan = {
  lectura: LecturaWa;
  ninos: NinoWa[];
  /** Todos los turnos próximos (Baby, Ocio e Intensivos). */
  turnos: TurnoBaby[];
  ocio?: DatosOcio;
  /** Días de intensivo de los niños de este teléfono. */
  intensivos?: DiaIntensivoNino[];
  /** alumno_id → código de nivel de la ficha. */
  niveles: Record<string, string>;
  /** Hora de Madrid. */
  ahora: { fecha: string; hora: string };
  /** Textos que Jose ya tiene escritos para las ausencias. */
  textos?: { enfermo?: string | null; ausencia?: string | null };
  elegido?: { alumnoId?: string; sesionId?: string };
};

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const SALUDO = '¡Muy buenas familia!';

const pila = (nombre: string) => nombreBonito(nombre).split(' ')[0];

function lista(nombres: string[]) {
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : nombres[0] || '';
}

/** «domingo 3 a las 12:00» */
export function turnoParaFamilia(sesion: { fecha: string; hora_inicio: string }) {
  const f = new Date(`${sesion.fecha}T12:00:00`);
  return `${DIAS[f.getDay()]} ${f.getDate()} a las ${horaCorta(sesion.hora_inicio)}`;
}

const filaDe = (turno: TurnoBaby, alumnoId: string) => turno.roster.find((a) => a.alumno_id === alumnoId) || null;
const modalidadDe = (turno: TurnoBaby): 'BABY' | 'OCIO' | 'INTENSIVOS' => {
  if (isBabyAgendaSession(turno.sesion)) return 'BABY';
  const m = normalizeAgendaModality(turno.sesion.modalidad_codigo || turno.sesion.modalidad);
  return m.includes('OCIO') ? 'OCIO' : 'INTENSIVOS';
};

// ---- Ocio antes de crear los grupos de la semana ----
const PREVISTO = 'ocio-previsto:';
const esPrevisto = (turno: TurnoBaby) => turno.sesion.sesion_id.startsWith(PREVISTO);

/**
 * Días de Ocio de las próximas dos semanas que todavía no tienen turno creado, con los
 * grupos fijos y los cambios puntuales ya apuntados (igual que la pantalla de Ocio).
 */
export function turnosOcioPrevistos(ocio: DatosOcio | undefined, turnos: TurnoBaby[], desde: string): TurnoBaby[] {
  if (!ocio) return [];
  const creados = new Set(turnos.filter((t) => modalidadDe(t) === 'OCIO').map((t) => t.sesion.fecha));
  const out: TurnoBaby[] = [];
  for (let i = 0; i < 14; i += 1) {
    const fecha = addIsoDays(desde, i);
    if (creados.has(fecha)) continue;
    const dia = diaDesdeTexto(DIAS[new Date(`${fecha}T12:00:00`).getDay()]);
    const grupos = ocio.grupos.filter((g) => g.activo && diaDesdeTexto(g.dia_semana) === dia);
    if (!grupos.length) continue;
    const lunes = mondayOfIsoWeek(fecha);
    const cambios = activeOcioRelocationsForWindow(ocio.cambios, lunes, addIsoDays(lunes, 6));
    const sesion_id = `${PREVISTO}${fecha}`;
    const roster: AgendaAlumnoSesionApp[] = [];
    out.push({
      sesion: {
        sesion_id, fecha, hora_inicio: grupos[0].hora_inicio, hora_fin: grupos[0].hora_fin, lugar: '', tipo_sesion: '', estado_sesion: '',
        modalidad_codigo: 'OCIO', modalidad: 'OCIO', semana: '', semana_inicio: '', semana_fin: '', total_alumnos: 0, total_nuevos: 0,
        total_conocidos: 0, total_grupos: grupos.length, grupos_publicados: 0, alumnos_en_grupos: 0, alumnos_sin_grupo: 0,
      },
      roster,
      grupos: grupos.map((g) => {
        const ninos = applyOcioRelocationsToStableGroup(g.grupo_id, ocio.alumnos, cambios);
        ninos.forEach((n) =>
          roster.push({
            sesion_alumno_id: `${sesion_id}:${n.alumno_id}`, sesion_id, alumno_id: n.alumno_id, alumno: n.alumno, orden: roster.length,
            estado_en_listado: 'CONOCIDO', nivel_usado: n.nivel, orden_nivel: null, pista_recomendada: null, origen_nivel: null,
            estado_ficha: n.estado_ficha || '', observacion: null,
          })
        );
        return {
          sesion_id, grupo_id: g.grupo_id, nombre_grupo: g.nombre_grupo, nivel_grupo: g.nivel_grupo, pista: g.pista,
          punto_encuentro: g.punto_encuentro, estado_grupo: '', publicado: false, trabajo_diario: null, observaciones_importantes: null,
          entrenador_id: g.entrenador_fijo_id ?? null, entrenador: g.entrenador_fijo ?? null, estado_confirmacion: null,
          total_alumnos: ninos.length, alumnos_lista: ninos.map((n) => `${n.alumno} · ${n.nivel || '-'} · ${g.pista || ''}`).join(' || '),
        };
      }),
    });
  }
  return out;
}

/** «OCIO DOMINGO · Grupo 2» → el grupo fijo «Grupo 2» del domingo. */
function grupoFijoDe(ocio: DatosOcio, fecha: string, nombre: string) {
  const dia = diaDesdeTexto(DIAS[new Date(`${fecha}T12:00:00`).getDay()]);
  const corto = (n: string) => n.split('·').pop()!.trim().toLowerCase();
  const iguales = ocio.grupos.filter((g) => g.activo && diaDesdeTexto(g.dia_semana) === dia && corto(g.nombre_grupo) === corto(nombre));
  return iguales.length === 1 ? iguales[0] : null;
}

function misma(a: string, b: string) {
  return mondayOfIsoWeek(a) === mondayOfIsoWeek(b);
}

/** Está en el turno y, si los grupos están hechos, también en uno de ellos. */
const estaColocado = (turno: TurnoBaby, alumnoId: string) =>
  Boolean(filaDe(turno, alumnoId)) && (!turno.grupos.length || !alumnosSinColocar(turno).some((a) => a.alumno_id === alumnoId));

type Colocacion = { turno: TurnoBaby; meter: CambioNino['meter'][]; detalle: string[]; puntos: number };

/** Intenta colocar a TODOS los niños en ese turno (hermanos juntos en día y hora). null = no caben. */
function colocarEn(turno: TurnoBaby, ninos: { id: string; nombre: string; nivel: string }[], preferido?: (id: string) => string | null): Colocacion | null {
  // Copia: el segundo hermano ya cuenta con el primero dentro.
  // Una clase particular nunca es un hueco.
  let grupos = turno.grupos.filter((g) => !/^\s*particular/i.test(g.nombre_grupo));
  const out: Colocacion = { turno, meter: [], detalle: [], puntos: 0 };
  for (const n of ninos) {
    const base = { sesion_id: turno.sesion.sesion_id, turno: etiquetaTurno(turno.sesion), nivel: n.nivel };
    if (estaColocado(turno, n.id)) {
      out.meter.push(null);
      out.detalle.push('ya está');
      continue;
    }
    if (!turno.grupos.length) {
      out.meter.push({ ...base, grupo_id: null, grupo: null });
      out.detalle.push('entra en el turno; los grupos todavía no están hechos');
      continue;
    }
    const suyo = preferido?.(n.id)?.toLowerCase();
    const sugerir = (gs: TurnoBaby['grupos']) => sugerirGrupoDestino({ alumno_id: n.id, alumno: n.nombre, nivel_usado: n.nivel }, turno.sesion.fecha, { ...turno, grupos: gs }).mejor;
    const mejor = (suyo && sugerir(grupos.filter((g) => g.nombre_grupo.split('·').pop()!.trim().toLowerCase() === suyo))) || sugerir(grupos);
    const grupo = mejor && grupos.find((g) => g.grupo_id === mejor.grupo_id);
    if (!mejor || !grupo) return null;
    const entrenadores = new Set([grupo.entrenador_id, grupo.entrenador_apoyo_id].filter(Boolean)).size;
    const maximo = babyGroupMaximum(grupo.pista, Math.max(1, entrenadores));
    out.meter.push({ ...base, grupo_id: grupo.grupo_id, grupo: grupo.nombre_grupo });
    out.detalle.push(`${grupo.nombre_grupo}: serían ${mejor.total_final} de ${maximo}`);
    out.puntos += mejor.score;
    grupos = grupos.map((g) => (g === grupo ? { ...g, total_alumnos: mejor.total_final } : g));
  }
  return out;
}

export function prepararPlan(e: EntradaPlan): PlanAprobar {
  const { lectura } = e;
  const plan: PlanAprobar = {
    titulo: 'Contestar a la familia',
    cambios: [],
    lineas: [],
    avisos: [],
    respuesta: null,
    instruccion: null,
    elegirNino: [],
    alternativas: [],
  };

  // Mensajes sin cambio en la app: Paco deja escrita la respuesta y decide Jose.
  if (lectura.tipo === 'otro' || lectura.tipo === 'nada') {
    if (lectura.delicado) plan.avisos.push('Tema delicado: léelo con calma antes de enviar.');
    return plan;
  }
  if (lectura.tipo === 'recuperar') {
    plan.titulo = 'Piden recuperar una clase';
    plan.avisos.push('Esto lo decides tú. Paco solo deja escrita la respuesta.');
    return plan;
  }

  const sinPrometer = 'Di que lo miras y se lo confirmas hoy. No prometas el cambio.';
  const manual = (aviso: string): PlanAprobar => {
    plan.avisos.push(aviso);
    plan.instruccion = sinPrometer;
    return plan;
  };

  const futuros = [...e.turnos, ...turnosOcioPrevistos(e.ocio, e.turnos, e.ahora.fecha)].filter((t) => `${t.sesion.fecha} ${horaCorta(t.sesion.hora_inicio)}` > `${e.ahora.fecha} ${e.ahora.hora}`)
    .sort((a, b) => `${a.sesion.fecha}${a.sesion.hora_inicio}`.localeCompare(`${b.sesion.fecha}${b.sesion.hora_inicio}`));
  const origenDicho = { dia: lectura.dia_origen, fecha: lectura.fecha_origen, hora: lectura.hora_origen };
  const destinoDicho = { dia: lectura.dia_destino, fecha: lectura.fecha_destino, hora: lectura.hora_destino };

  // Los días de intensivo salen de la lista del intensivo, no del turno (puede no estar creado).
  const propiosDe = (n: NinoWa) => futuros.filter((t) => modalidadDe(t) !== 'INTENSIVOS' && filaDe(t, n.id));
  const diasIntensivoDe = (n: NinoWa) =>
    (e.intensivos || [])
      .filter((d) => d.alumno_id === n.id && !['BAJA_AVISADA', 'NO_PRESENTADO'].includes(d.estado))
      .filter((d) => `${d.fecha} ${horaCorta(d.hora_inicio)}` > `${e.ahora.fecha} ${e.ahora.hora}`)
      .map((dia) => ({ dia, sesion: dia }));
  // «El sábado» es el primero que viene. Si ahí no está pero sí el siguiente, no se da por hecho.
  const saltaSemana = (t: TurnoBaby, dicho: { dia: number | null; fecha: string | null }) => {
    if (!dicho.dia || dicho.fecha) return false;
    const primero = filtrarTurnos(futuros.filter((x) => modalidadDe(x) === modalidadDe(t)), { dia: dicho.dia, fecha: null, hora: null })[0];
    return Boolean(primero) && !misma(primero.sesion.fecha, t.sesion.fecha);
  };

  // ---- ¿De qué niño hablan? ----
  /** Tiene plaza (o intensivo) el día del que hablan. */
  const tieneEseDia = (n: NinoWa) => {
    const dicho = origenDicho.dia || origenDicho.fecha ? origenDicho : destinoDicho;
    if (!dicho.dia && !dicho.fecha) return false;
    const t = filtrarTurnos(propiosDe(n), dicho)[0];
    return Boolean(t && !saltaSemana(t, dicho)) || filtrarTurnos(diasIntensivoDe(n), dicho).length > 0;
  };
  let ninos: NinoWa[];
  let desconocidos: string[] = [];
  if (e.elegido?.alumnoId === TODOS) {
    ninos = e.ninos;
  } else if (e.elegido?.alumnoId) {
    ninos = e.ninos.filter((n) => n.id === e.elegido?.alumnoId);
  } else if (lectura.ninos.length) {
    const encontrados = lectura.ninos.map((nombre) =>
      buscarAlumnos(nombre, e.ninos.map((n) => ({ alumno_id: n.id, alumno: n.nombre })))
    );
    // «Martín y su primo»: se prepara lo del que sí es de este teléfono y se avisa del otro.
    desconocidos = lectura.ninos.filter((_, i) => !encontrados[i].length);
    if (encontrados.some((c) => c.length > 1) || desconocidos.length === encontrados.length) {
      return manual(`Hablan de ${lista(lectura.ninos)} y no me cuadra con las fichas de este teléfono. No toco nada.`);
    }
    const ids = new Set(encontrados.flatMap((c) => c.map((a) => a.alumno_id)));
    ninos = e.ninos.filter((n) => ids.has(n.id));
  } else {
    // «El sábado no podemos ir»: si solo uno de los hermanos tiene plaza ese día, es ese.
    const conPlaza = lectura.tipo === 'ausencia' || (lectura.tipo === 'cambio_dia' && (origenDicho.dia || origenDicho.fecha)) ? e.ninos.filter(tieneEseDia) : [];
    ninos = e.ninos.length > 1 && conPlaza.length === 1 ? conPlaza : e.ninos;
    if (e.ninos.length > 1 && ninos.length === 1) plan.avisos.push(`No dicen de qué niño hablan, pero ese día solo está ${pila(ninos[0].nombre)}.`);
    if (ninos.length > 1) {
      plan.avisos.push('No dicen de qué niño hablan. Elígelo y lo preparo.');
      plan.elegirNino = e.ninos;
      plan.instruccion = 'Pregunta de cuál de los hermanos hablan.';
      return plan;
    }
  }
  if (!ninos.length) return manual('No encuentro la ficha del niño. No toco nada.');

  const pideMas = lectura.pide_mas || desconocidos.length > 0;
  const delOtro = desconocidos.length ? ` De ${lista(desconocidos)} di que lo miras y se lo confirmas.` : '';
  if (desconocidos.length) plan.avisos.push(`${lista(desconocidos)} no sale en las fichas de este teléfono: ${desconocidos.length > 1 ? 'míralos' : 'míralo'} tú.`);
  const nombres = lista(ninos.map((n) => pila(n.nombre)));
  const varios = ninos.length > 1;
  const TITULOS = {
    ausencia: `${nombres} no ${varios ? 'vienen' : 'viene'}`,
    cambio_dia: `Cambiar a ${nombres} de turno`,
    falta_en_lista: `${nombres} no ${varios ? 'salen' : 'sale'} en la lista`,
    apuntar: `Apuntar a ${nombres}`,
  };
  plan.titulo = TITULOS[lectura.tipo];

  if (lectura.delicado) return manual('Tema delicado: no preparo ningún cambio, decide tú.');

  const nombreDia = (d: DiaIntensivoNino) => `${etiquetaTurno(d)} (día ${d.numero_dia} de ${nombreBonito(d.intensivo)})`;
  const esOcio = (n: NinoWa) => String(n.seccion || '').toUpperCase() === 'OCIO';

  // ---- No viene ----
  if (lectura.tipo === 'ausencia') {
    const dicho = origenDicho.dia || origenDicho.fecha ? origenDicho : destinoDicho;
    for (const n of ninos) {
      const propios = propiosDe(n);
      const dias = diasIntensivoDe(n);
      let suyos = filtrarTurnos(propios, dicho);
      const susDias = dicho.dia || dicho.fecha ? filtrarTurnos(dias, dicho).slice(0, 1) : dias.length === 1 ? dias : [];
      if (susDias.length && !suyos.some((t) => t.sesion.fecha === susDias[0].dia.fecha)) {
        // En un intensivo no se le quita: se marca «No viene», igual que en la Agenda.
        const d = susDias[0].dia;
        if (!suyos.length || suyos[0].sesion.fecha > d.fecha) {
          plan.cambios.push({
            alumno_id: n.id, nombre: nombreBonito(n.nombre), quitar: null, meter: null,
            falta: { intensivo_id: d.intensivo_id, intensivo_dia_id: d.intensivo_dia_id, dia: etiquetaTurno(d), recuperar: null },
          });
          plan.lineas.push(`Marca que ${pila(n.nombre)} no viene el ${nombreDia(d)}`, 'Le deja la recuperación pendiente');
          continue;
        }
      } else if (susDias.length) {
        plan.avisos.push(`${pila(n.nombre)} tiene ese día un turno y un intensivo: hazlo tú en la Agenda.`);
        continue;
      }
      const sinDia = !dicho.dia && !dicho.fecha;
      if (!sinDia && suyos.length > 1) suyos = suyos.filter((t) => t.sesion.fecha === suyos[0].sesion.fecha);
      if (sinDia && propios.length + dias.length > 1) {
        // «Este finde no podemos»: vale si esta semana solo tiene un turno.
        const semana = dias.length ? [] : propios.filter((t) => misma(t.sesion.fecha, e.ahora.fecha));
        suyos = semana.length === 1 ? semana : [];
        if (suyos.length) plan.avisos.push(`No dicen el día: esta semana ${pila(n.nombre)} solo está el ${etiquetaTurno(suyos[0].sesion)}.`);
      }
      if (suyos.length !== 1) {
        plan.avisos.push(
          propios.length + dias.length === 0
            ? `No veo a ${pila(n.nombre)} apuntado en los próximos turnos: no hay nada que quitar.`
            : `No tengo claro de qué turno quitar a ${pila(n.nombre)}: hazlo tú en la Agenda.`
        );
        continue;
      }
      const t = suyos[0];
      if (saltaSemana(t, dicho)) {
        plan.avisos.push(`Este primer día ${pila(n.nombre)} no está apuntado, pero sí el ${etiquetaTurno(t.sesion)}. No sé a cuál se refieren: hazlo tú.`);
        continue;
      }
      if (esPrevisto(t)) {
        plan.avisos.push(`Los grupos de Ocio del ${etiquetaTurno(t.sesion)} no están creados: acuérdate de no poner a ${pila(n.nombre)} al hacerlos.`);
        continue;
      }
      plan.cambios.push({
        alumno_id: n.id,
        nombre: nombreBonito(n.nombre),
        quitar: { sesion_alumno_id: filaDe(t, n.id)!.sesion_alumno_id, sesion_id: t.sesion.sesion_id, turno: etiquetaTurno(t.sesion) },
        meter: null,
      });
      plan.lineas.push(`Quita a ${pila(n.nombre)} del ${etiquetaTurno(t.sesion)} y libera su plaza`);
    }
    if (plan.cambios.some((c) => c.quitar)) {
      plan.avisos.push('Al quitarlo no quedará apuntado como falta. Si quieres que conste, usa «Solo contestar».');
    }
    const texto = (lectura.enfermo ? e.textos?.enfermo : e.textos?.ausencia) || '¡Gracias por avisar! Lo tenemos en cuenta.';
    if (!pideMas) plan.respuesta = texto.replace(/\{nino\}/g, nombres);
    else plan.instruccion = `Agradece el aviso de que ${nombres} no ${varios ? 'vienen' : 'viene'} y responde a lo demás sin prometer nada que no conste.${delOtro}`;
    return plan;
  }

  // ---- Cambio de día, no sale en la lista o apuntarse ----
  const esCambio = lectura.tipo === 'cambio_dia';

  // Cambiar un día de intensivo = «No viene» ese día + recuperarlo en otro intensivo.
  if (esCambio) {
    const conOrigen = Boolean(origenDicho.dia || origenDicho.fecha);
    const suDia = new Map(ninos.map((n) => [n.id, conOrigen && !filtrarTurnos(propiosDe(n), origenDicho).length ? filtrarTurnos(diasIntensivoDe(n), origenDicho)[0]?.dia : undefined]));
    if (ninos.some((n) => suDia.get(n.id))) {
      if (varios) return manual('Son varios hermanos y hay un intensivo por medio: hazlo tú en Intensivos.');
      const n = ninos[0];
      const d = suDia.get(n.id)!;
      const nivel = e.niveles[n.id] || '';
      const mios = new Set((e.intensivos || []).filter((x) => x.alumno_id === n.id).map((x) => `${x.fecha} ${horaCorta(x.hora_inicio)}`));
      const posibles = filtrarTurnos(
        futuros.filter(
          (t) =>
            modalidadDe(t) === 'INTENSIVOS' && t.grupos.length > 0 && t.sesion.fecha > d.fecha &&
            !mios.has(`${t.sesion.fecha} ${horaCorta(t.sesion.hora_inicio)}`) && !filaDe(t, n.id)
        ),
        destinoDicho
      ).filter((t) => !e.elegido?.sesionId || t.sesion.sesion_id === e.elegido.sesionId);
      const pideDia = Boolean(destinoDicho.dia || destinoDicho.fecha);
      const hueco = pideDia && nivel ? posibles.map((t) => colocarEn(t, [{ id: n.id, nombre: n.nombre, nivel }])).find((c) => c !== null) : null;
      const meter = hueco?.meter[0];
      plan.titulo = `Cambiar a ${nombres} de día de intensivo`;
      plan.lineas.push(`Marca que ${nombres} no viene el ${nombreDia(d)}`);
      plan.cambios.push({
        alumno_id: n.id, nombre: nombreBonito(n.nombre), quitar: null, meter: null,
        falta: {
          intensivo_id: d.intensivo_id, intensivo_dia_id: d.intensivo_dia_id, dia: etiquetaTurno(d),
          recuperar: meter?.grupo_id ? { grupo_id: meter.grupo_id, turno: meter.turno } : null,
        },
      });
      if (hueco && meter?.grupo_id) {
        plan.lineas.push(`Recupera el ${meter.turno} · ${hueco.detalle[0]}`);
        const dato = `Sin problema, ${nombres} recupera el ${turnoParaFamilia(hueco.turno.sesion)}.`;
        if (pideMas) plan.instruccion = `Diles esto: ${dato} Responde también a lo demás sin prometer nada que no conste.${delOtro}`;
        else plan.respuesta = `${SALUDO} ${dato} ¡Nos vemos en pista!`;
      } else {
        plan.lineas.push('Le deja la recuperación pendiente');
        plan.avisos.push('No veo un grupo de otro intensivo donde recuperar ese día: la recuperación la decides tú en Intensivos.');
        plan.instruccion = 'Di que apuntas que ese día no viene y que miras dónde puede recuperar. No prometas el día.';
      }
      return plan;
    }
  }

  // Ocio va con Ocio y Baby con Baby: nunca se cruza a un niño de una sección a otra.
  const modalidad = esOcio(ninos[0]) ? 'OCIO' : 'BABY';
  if (ninos.some((n) => (esOcio(n) ? 'OCIO' : 'BABY') !== modalidad)) return manual('Son hermanos de Baby y de Ocio: hazlo tú en la Agenda.');
  const NOMBRE = modalidad === 'OCIO' ? 'Ocio' : 'Baby';
  const delTipo = futuros.filter((t) => modalidadDe(t) === modalidad);
  // «No las veo en la lista», escrito un día de clase: hablan de hoy.
  const estaEnAlguno = ninos.some((n) => propiosDe(n).some((t) => !esPrevisto(t)));
  if (lectura.tipo === 'falta_en_lista' && !estaEnAlguno && !destinoDicho.dia && !destinoDicho.fecha && delTipo.some((t) => t.sesion.fecha === e.ahora.fecha)) {
    destinoDicho.fecha = e.ahora.fecha;
    plan.avisos.push('No dicen el día: entiendo que hablan de hoy.');
  }
  const hayDestino = Boolean(destinoDicho.dia || destinoDicho.fecha || destinoDicho.hora);
  if (!hayDestino) {
    const suyos = ninos.length === 1 && !esCambio ? propiosDe(ninos[0]) : [];
    if (lectura.tipo === 'falta_en_lista' && suyos.length && !esPrevisto(suyos[0])) {
      const t = suyos[0];
      plan.lineas.push(`No hace falta cambiar nada: ya está el ${etiquetaTurno(t.sesion)}`);
      const dato = `${nombres} está en el listado del ${turnoParaFamilia(t.sesion)}.`;
      if (pideMas) plan.instruccion = `Diles esto: ${dato} Responde también a lo demás sin prometer nada que no conste.${delOtro}`;
      else plan.respuesta = `${SALUDO} ${dato} ¡Nos vemos en pista!`;
      return plan;
    }
    plan.avisos.push('No dicen a qué día quieren ir.');
    plan.instruccion = 'Pregunta qué día y a qué hora quieren venir. No prometas nada.';
    return plan;
  }

  // De dónde sale cada uno (solo en los cambios de día).
  const primeroDestino = filtrarTurnos(delTipo, destinoDicho)[0];
  const origenes = new Map<string, TurnoBaby>();
  if (esCambio) {
    for (const n of ninos) {
      const conOrigen = Boolean(origenDicho.dia || origenDicho.fecha || origenDicho.hora);
      let suyos = filtrarTurnos(propiosDe(n), origenDicho);
      if (!origenDicho.fecha && suyos.length > 1) {
        const ref = destinoDicho.fecha || (conOrigen ? suyos[0].sesion.fecha : primeroDestino?.sesion.fecha) || suyos[0].sesion.fecha;
        suyos = suyos.filter((t) => misma(t.sesion.fecha, ref));
      }
      // Lo que ya está en el día al que quieren ir no es de donde sale.
      if (!conOrigen) suyos = suyos.filter((t) => !filtrarTurnos([t], destinoDicho).length);
      if (suyos.length > 1) return manual(`${pila(n.nombre)} está en varios turnos y no sé de cuál sacarlo. Hazlo tú en la Agenda.`);
      if (suyos[0] && modalidadDe(suyos[0]) !== modalidad) return manual(`${pila(n.nombre)} está en un turno que no es de ${NOMBRE}. Hazlo tú en la Agenda.`);
      if (suyos[0] && saltaSemana(suyos[0], origenDicho)) return manual(`Este primer día ${pila(n.nombre)} no está apuntado, pero sí el ${etiquetaTurno(suyos[0].sesion)}. No sé a cuál se refieren: hazlo tú.`);
      if (suyos[0]) origenes.set(n.id, suyos[0]);
      else plan.avisos.push(`No veo a ${pila(n.nombre)} apuntado en el turno del que hablan: solo haría falta meterlo en el nuevo.`);
    }
  }
  const origen = [...origenes.values()][0];

  let candidatos = e.elegido?.sesionId ? delTipo.filter((t) => t.sesion.sesion_id === e.elegido?.sesionId) : [];
  const buscados = (() => {
    const soloHora = !destinoDicho.dia && !destinoDicho.fecha;
    // «A las 12 en vez de a las 10»: el mismo día.
    if (soloHora && !origen) return [];
    const base = soloHora ? delTipo.filter((t) => t.sesion.fecha === origen.sesion.fecha) : delTipo;
    const semana = !destinoDicho.fecha && origen ? base.filter((t) => misma(t.sesion.fecha, origen.sesion.fecha)) : base;
    // Primero el día (el más próximo que cumpla) y después la hora.
    const dia = filtrarTurnos(semana, { ...destinoDicho, hora: null });
    const delDia = dia.filter((t) => t.sesion.fecha === dia[0].sesion.fecha);
    return filtrarTurnos(delDia, { dia: null, fecha: null, hora: destinoDicho.hora }).filter(
      (t) => ![...origenes.values()].includes(t)
    );
  })();
  if (!candidatos.length) candidatos = buscados;
  if (!candidatos.length) {
    return manual(`No veo ningún turno de ${NOMBRE} para el día y la hora que piden. Cuando esté, vuelve a abrir esta pantalla.`);
  }

  // Si ya están colocados en uno de esos turnos, no hay que meterlos otra vez.
  const dentro = candidatos.find((t) => ninos.every((n) => estaColocado(t, n.id)));
  const quitarDe = (n: NinoWa): CambioNino['quitar'] => {
    const t = origenes.get(n.id);
    return t && !esPrevisto(t) ? { sesion_alumno_id: filaDe(t, n.id)!.sesion_alumno_id, sesion_id: t.sesion.sesion_id, turno: etiquetaTurno(t.sesion) } : null;
  };
  const lineaQuitar = (n: NinoWa) => {
    const q = quitarDe(n);
    if (q) plan.lineas.push(`Quita a ${pila(n.nombre)} del ${q.turno}`);
  };

  let turnoFinal: TurnoBaby;
  if (dentro && esPrevisto(dentro)) {
    if (origenes.size) return manual(`${nombres} ya figura en Ocio el ${etiquetaTurno(dentro.sesion)}, pero también en otro día. Revísalo tú en Ocio.`);
    plan.avisos = plan.avisos.filter((a) => !a.startsWith('No veo a'));
    plan.lineas.push(`Ya le toca el ${etiquetaTurno(dentro.sesion)}: saldrá al crear los grupos de Ocio`);
    plan.instruccion = `Diles que ${nombres} ${varios ? 'están apuntados' : 'está en la lista prevista'} para el ${turnoParaFamilia(dentro.sesion)} y que los grupos todavía no están publicados.`;
    return plan;
  }
  if (dentro) {
    turnoFinal = dentro;
    plan.avisos = plan.avisos.filter((a) => !a.startsWith('No veo a'));
    plan.lineas.push(`${nombres} ya ${varios ? 'están' : 'está'} en el ${etiquetaTurno(dentro.sesion)}`);
    for (const n of ninos) {
      const quitar = quitarDe(n);
      if (!quitar) continue;
      lineaQuitar(n);
      plan.cambios.push({ alumno_id: n.id, nombre: nombreBonito(n.nombre), quitar, meter: null });
    }
  } else {
    const conNivel: { id: string; nombre: string; nivel: string }[] = [];
    for (const n of ninos) {
      const filas = futuros.map((t) => filaDe(t, n.id)).filter((f) => f !== null);
      if (candidatos.every((t) => estaColocado(t, n.id))) {
        conNivel.push({ id: n.id, nombre: n.nombre, nivel: '' });
        continue;
      }
      const pendienteTest = filas.some((f) => String(f.estado_en_listado || '').toUpperCase() === 'PENDIENTE_TEST');
      const nivel = e.niveles[n.id] || filas.find((f) => !sinNivel(f))?.nivel_usado || '';
      if (pendienteTest || !nivel) return manual(`${pila(n.nombre)} no tiene el nivel puesto (falta el test o completar la ficha), así que no puedo elegir grupo.`);
      conNivel.push({ id: n.id, nombre: n.nombre, nivel });
    }
    const horaOrigen = origen ? horaCorta(origen.sesion.hora_inicio) : '';
    // En Ocio, si es su día, primero su grupo de siempre.
    const preferido = (id: string) => (esCambio ? null : e.ocio?.alumnos.find((a) => a.alumno_id === id)?.grupo_estable) || null;
    const valorar = (ts: TurnoBaby[]) =>
      ts
        .map((t) => colocarEn(t, conNivel, preferido))
        .filter((c): c is Colocacion => c !== null)
        .sort(
          (a, b) =>
            Number(horaCorta(b.turno.sesion.hora_inicio) === horaOrigen) - Number(horaCorta(a.turno.sesion.hora_inicio) === horaOrigen) ||
            Number(b.turno.grupos.length > 0) - Number(a.turno.grupos.length > 0) ||
            b.puntos - a.puntos
        );
    const opciones = valorar(candidatos);
    // Sin hora y con hueco a varias horas, la hora la elige Jose: a la familia no se le dice una al azar.
    const horas = new Set(opciones.map((c) => horaCorta(c.turno.sesion.hora_inicio)));
    if (!destinoDicho.hora && !e.elegido?.sesionId && horas.size > 1 && !horas.has(horaOrigen)) {
      plan.alternativas = opciones.map((c) => ({ sesion_id: c.turno.sesion.sesion_id, label: etiquetaTurno(c.turno.sesion) })).slice(0, 4);
      plan.instruccion = 'Pregunta a qué hora, de estas: ' + [...horas].sort().join(' o ') + '. No prometas nada.';
      plan.avisos.push('No dicen la hora y hay sitio en varios turnos. Elige uno y lo preparo.');
      return plan;
    }
    const mejor = opciones[0];
    // Si no cabe a esa hora, otros turnos del mismo día por si Jose los quiere ofrecer.
    const fecha = candidatos[0].sesion.fecha;
    const usados = new Set([...origenes.values()].map((t) => t.sesion.sesion_id));
    plan.alternativas = valorar(delTipo.filter((t) => t.sesion.fecha === fecha && !usados.has(t.sesion.sesion_id)))
      .filter((c) => c !== mejor && c.turno.sesion.sesion_id !== mejor?.turno.sesion.sesion_id)
      .map((c) => ({ sesion_id: c.turno.sesion.sesion_id, label: etiquetaTurno(c.turno.sesion) }))
      .slice(0, 3);
    if (!mejor) {
      return manual(`No veo hueco de su nivel en ${NOMBRE} el ${candidatos.map((t) => etiquetaTurno(t.sesion)).join(' ni el ')}. Decide tú.`);
    }
    turnoFinal = mejor.turno;
    // Algún turno de Ocio sin crear: además se apunta el «cambio puntual» para que salga al crearlo.
    const previstos = [turnoFinal, ...origenes.values()].some(esPrevisto);
    const reubicaciones: CambioNino['reubicar'][] = [];
    if (previstos) {
      if (!esCambio || !origen) return manual(`Los grupos de Ocio del ${etiquetaTurno(turnoFinal.sesion)} no están creados todavía. Créalos y vuelve a abrir esta pantalla.`);
      for (const [i, n] of ninos.entries()) {
        const fijo = e.ocio!.alumnos.find((a) => a.alumno_id === n.id)?.grupo_id;
        const m = mejor.meter[i];
        const destino = esPrevisto(turnoFinal) ? m?.grupo_id : grupoFijoDe(e.ocio!, turnoFinal.sesion.fecha, m?.grupo || '')?.grupo_id;
        const lunes = mondayOfIsoWeek(turnoFinal.sesion.fecha);
        const yaCambiado = activeOcioRelocationsForWindow(e.ocio!.cambios, lunes, addIsoDays(lunes, 6)).some((c) => c.alumno_id === n.id);
        const suTurno = origenes.get(n.id);
        if (!fijo || !destino || fijo === destino || yaCambiado || !suTurno || !misma(suTurno.sesion.fecha, turnoFinal.sesion.fecha)) {
          return manual(`El cambio de ${pila(n.nombre)} no es un cambio puntual sencillo (${yaCambiado ? 'ya tiene otro esa semana' : 'revisa su grupo fijo'}). Hazlo tú en Ocio.`);
        }
        reubicaciones[i] = { fecha: turnoFinal.sesion.fecha, grupo_id: destino };
      }
      plan.avisos.push('Los grupos de Ocio de esa semana no están todos creados: lo apunto como cambio puntual y saldrá solo al crearlos.');
    }
    ninos.forEach((n, i) => {
      if (previstos && esPrevisto(origenes.get(n.id)!)) plan.lineas.push(`${pila(n.nombre)} no va el ${etiquetaTurno(origenes.get(n.id)!.sesion)}, solo esa semana`);
      lineaQuitar(n);
      if (!mejor.meter[i]) {
        plan.lineas.push(`${pila(n.nombre)} ya está en el ${etiquetaTurno(turnoFinal.sesion)}`);
        if (quitarDe(n)) plan.cambios.push({ alumno_id: n.id, nombre: nombreBonito(n.nombre), quitar: quitarDe(n), meter: null });
        return;
      }
      plan.lineas.push(`Mete a ${pila(n.nombre)} (nivel ${conNivel[i].nivel}) el ${etiquetaTurno(turnoFinal.sesion)} · ${mejor.detalle[i]}`);
      plan.cambios.push({ alumno_id: n.id, nombre: nombreBonito(n.nombre), quitar: quitarDe(n), meter: esPrevisto(turnoFinal) ? null : mejor.meter[i], ...(reubicaciones[i] ? { reubicar: reubicaciones[i] } : {}) });
    });
    if (!esCambio) {
      for (const n of ninos) {
        const otro = propiosDe(n).find((t) => t !== turnoFinal && misma(t.sesion.fecha, turnoFinal.sesion.fecha));
        if (otro) plan.avisos.push(`Ojo: esa semana ${pila(n.nombre)} también está el ${etiquetaTurno(otro.sesion)}. No lo quito de ahí.`);
      }
    }
    plan.avisos.push(
      esCambio
        ? 'La reserva de AimHarder no la cambia Paco: cámbiala tú allí.'
        : 'Paco no ve si tiene la reserva en AimHarder: compruébalo tú.'
    );
  }

  const cuando = turnoParaFamilia(turnoFinal.sesion);
  const dato = dentro
    ? `${nombres} ${varios ? 'están' : 'está'} en el listado del ${cuando}.`
    : esCambio
      ? `Sin problema, cambiamos a ${nombres} al ${cuando}.`
      : `Ya está todo: contamos con ${nombres} el ${cuando}.`;
  if (pideMas) plan.instruccion = `Diles esto: ${dato} Responde también a lo demás sin prometer nada que no conste.${delOtro}`;
  else plan.respuesta = `${SALUDO} ${dato} ¡Nos vemos en pista!`;
  return plan;
}

/** ¿Sigue siendo el mismo cambio que Jose vio? (se recalcula justo antes de aplicarlo) */
export function mismosCambios(a: CambioNino[], b: CambioNino[]) {
  const huella = (cs: CambioNino[]) =>
    cs.map((c) => [c.alumno_id, c.quitar?.sesion_alumno_id, c.meter?.sesion_id, c.meter?.grupo_id, c.reubicar?.fecha, c.reubicar?.grupo_id, c.falta?.intensivo_dia_id, c.falta?.recuperar?.grupo_id].join('|')).join('#');
  return huella(a) === huella(b);
}

/** Ventana de mensajes que se preparan: los de los últimos 3 días. */
export function esReciente(enviadoAt: string, ahoraMs: number) {
  const t = new Date(enviadoAt).getTime();
  return Number.isFinite(t) && ahoraMs - t < 3 * 24 * 3600 * 1000;
}


type ChatPendiente = { tipo: string; archivado?: boolean; pendiente: boolean; ninos: unknown[]; ultimo: { enviado_at: string } };

/** Chats de familias con ficha y un mensaje reciente sin contestar. */
export function chatsParaAprobar<T extends ChatPendiente>(chats: T[], ahoraMs = Date.now()): T[] {
  return chats.filter((c) => c.tipo === 'familia' && !c.archivado && c.pendiente && c.ninos.length > 0 && esReciente(c.ultimo.enviado_at, ahoraMs));
}
