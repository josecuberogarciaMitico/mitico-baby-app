// «Para aprobar» (28/12/2026): acceso a datos.
//
// Leer va con las mismas vistas que la Agenda. Los cambios usan SOLO funciones de la
// base de datos que la Agenda ya usa a mano, y solo tras pulsar «Aprobar»:
//   - incorporar_alumno_fuera_plazo_grupo_app (meter en un grupo)
//   - anadir_alumno_sesion_fuera_plazo_app (meter en un turno sin grupos todavía)
//   - quitar_alumno_sesion_operativa_app (quitar de un turno)
//   - crear_reubicacion_ocio_app («cambio puntual» de Ocio)
//   - marcar_asistencia_intensivo_app («No viene») y asignar_recuperacion_grupo_intensivo_app
// Primero se mete y después se quita: si algo falla, el niño nunca se queda sin plaza.
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { obtenerAccessTokenSupabaseApp } from '../../services/auth/authService';
import { createSupabaseRestClient } from '../../services/supabase/restClient';
import { addLateStudentToSession } from '../../services/agenda/lateStudentSessionService';
import type { AgendaAlumnoSesionApp, AgendaGrupoSesionApp, AgendaSesionDirectaApp } from '../agenda/agendaTypes';
import { addIsoDays } from '../agenda/agendaRelocation';
import type { TurnoBaby } from './pacoAccionesLogic';
import type { OcioAlumnoApp, OcioGrupoApp } from '../ocio/ocioTypes';
import type { OcioCambioPuntualApp } from '../ocio/ocioRelocation';
import { limpiarLectura, type CambioNino, type DatosOcio, type DiaIntensivoNino, type LecturaWa } from './paraAprobarLogic';
import { hoyMadrid, registrarAccion } from './pacoAccionesService';

const supabase = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

const ACCION = 'paco_para_aprobar';

/**
 * Modo prueba (solo si se arranca con VITE_PARA_APROBAR_PRUEBAS=1): lee los datos reales,
 * pero «Aprobar» ni cambia, ni envía, ni apunta nada. La lectura va a una función aparte.
 */
export const MODO_PRUEBA = import.meta.env.VITE_PARA_APROBAR_PRUEBAS === '1';
const FUNCION_LECTURA = MODO_PRUEBA ? 'mitico-paco-acciones-pruebas' : 'mitico-paco-acciones';
const filtroIn = (ids: string[]) => encodeURIComponent(`in.(${ids.join(',')})`);

export function ahoraMadrid() {
  const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  return { fecha: hoyMadrid(), hora };
}

/** Todos los turnos (Baby, Ocio e Intensivos) desde hoy, con su lista y sus grupos. */
export async function cargarTurnosProximos(dias = 21): Promise<TurnoBaby[]> {
  const desde = hoyMadrid();
  const sesiones = await supabase.query<AgendaSesionDirectaApp>(
    'v_agenda_sesiones_operativa_app',
    `select=*&fecha=gte.${desde}&fecha=lte.${addIsoDays(desde, dias)}&order=fecha.asc,hora_inicio.asc`
  );
  if (!sesiones.length) return [];
  const ids = filtroIn(sesiones.map((s) => s.sesion_id));
  const [alumnos, grupos] = await Promise.all([
    supabase.query<AgendaAlumnoSesionApp>('v_sesion_alumnos_operativa_app', `select=*&sesion_id=${ids}&order=orden.asc,sesion_alumno_id.asc`),
    supabase.query<AgendaGrupoSesionApp>('v_grupos_sesion_operativa_app', `select=*&sesion_id=${ids}&order=nombre_grupo.asc,grupo_id.asc`),
  ]);
  return sesiones.map((sesion) => ({
    sesion,
    roster: alumnos.filter((a) => a.sesion_id === sesion.sesion_id),
    grupos: grupos.filter((g) => g.sesion_id === sesion.sesion_id),
  }));
}

/** Grupos fijos de Ocio, sus alumnos y los cambios puntuales desde la semana pasada. */
export async function cargarOcio(): Promise<DatosOcio> {
  const [grupos, alumnos, cambios] = await Promise.all([
    supabase.query<OcioGrupoApp>('v_ocio_grupos_estables_app', 'select=*&activo=eq.true&order=nombre_grupo.asc,grupo_id.asc'),
    supabase.query<OcioAlumnoApp>('v_ocio_alumnos_app', 'select=*&order=alumno.asc,alumno_id.asc'),
    supabase.query<OcioCambioPuntualApp>('v_ocio_reubicaciones_app', `select=*&fecha=gte.${addIsoDays(hoyMadrid(), -7)}`),
  ]);
  return { grupos, alumnos, cambios };
}

/** Días de intensivo, de hoy en adelante, de esos niños. */
export async function cargarDiasIntensivo(alumnoIds: string[]): Promise<DiaIntensivoNino[]> {
  if (!alumnoIds.length) return [];
  return supabase.query<DiaIntensivoNino>(
    'v_intensivo_asistencias_app',
    `select=intensivo_id,intensivo_dia_id,intensivo,numero_dia,fecha,hora_inicio,hora_fin,alumno_id,estado&fecha=gte.${hoyMadrid()}&alumno_id=${filtroIn([...new Set(alumnoIds)])}&order=fecha.asc,hora_inicio.asc`
  );
}

/** Nivel de la ficha: el actual y, si no hay, el estimado. */
export async function cargarNiveles(alumnoIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(alumnoIds)];
  if (!ids.length) return {};
  const [niveles, fichas] = await Promise.all([
    supabase.query<{ id: string; codigo: string }>('niveles', 'select=id,codigo'),
    supabase.query<{ id: string; nivel_actual_id: string | null; nivel_estimado_id: string | null }>(
      'alumnos',
      `select=id,nivel_actual_id,nivel_estimado_id&id=${filtroIn(ids)}`
    ),
  ]);
  const codigo = new Map(niveles.map((n) => [n.id, n.codigo]));
  const out: Record<string, string> = {};
  for (const f of fichas) {
    const c = codigo.get(f.nivel_actual_id || f.nivel_estimado_id || '');
    if (c) out[f.id] = c;
  }
  return out;
}

/** Qué pide la familia. null = el servidor todavía no sabe leer mensajes de familias. */
export async function leerMensajeFamilia(entrada: { mensaje: string; enviado_at: string; anteriores: string }): Promise<LecturaWa | null> {
  const r = await supabase.edgeJson<{ lectura?: unknown }>(FUNCION_LECTURA, {
    contexto: 'whatsapp',
    message: entrada.mensaje,
    enviado_at: entrada.enviado_at,
    anteriores: entrada.anteriores,
  });
  return r?.lectura ? limpiarLectura(r.lectura) : null;
}

// ---- Solo en modo prueba: examen de lectura con varias IA ----

export type NotaExamen = {
  modelo: string; total: number; bien: number; corto: number; mal: number; error: number;
  ms_mediana: number | null; dolares_por_mil: number | null;
  casos: { caso: number; nota: string; fallo: string }[];
};

/** Sin `modelo`, la función devuelve la lista de modelos que sabe examinar. */
async function pedirExamen<T>(modelo: string): Promise<T> {
  const r = await supabase.edgeJson<{ resultado?: T }>(FUNCION_LECTURA, { contexto: 'examen', message: 'examen', modelo });
  if (!r?.resultado) throw new Error('El examen no ha contestado.');
  return r.resultado;
}

export async function hacerExamen(alAcabarUno: (nota: NotaExamen) => void) {
  const { modelos } = await pedirExamen<{ modelos: { id: string }[] }>('');
  for (const m of modelos) alAcabarUno(await pedirExamen<NotaExamen>(m.id));
}

async function estaEnTurno(alumnoId: string, sesionId: string) {
  const filas = await supabase.query<{ sesion_alumno_id: string }>(
    'v_sesion_alumnos_operativa_app',
    `select=sesion_alumno_id&alumno_id=eq.${encodeURIComponent(alumnoId)}&sesion_id=eq.${encodeURIComponent(sesionId)}`
  );
  return filas.length > 0;
}

async function estaEnGrupo(alumnoId: string, grupoId: string) {
  const filas = await supabase.query<{ grupo_id: string }>(
    'grupo_alumnos',
    `select=grupo_id&alumno_id=eq.${encodeURIComponent(alumnoId)}&grupo_id=eq.${encodeURIComponent(grupoId)}`
  );
  return filas.length > 0;
}

/** «No viene» de un día de intensivo y, si se eligió grupo, la recuperación. */
async function aplicarFalta(alumnoId: string, nombre: string, f: NonNullable<CambioNino['falta']>, hecho: string[]) {
  await supabase.rpcVoid('marcar_asistencia_intensivo_app', {
    p_intensivo_id: f.intensivo_id,
    p_intensivo_dia_id: f.intensivo_dia_id,
    p_alumno_id: alumnoId,
    p_estado: 'BAJA_AVISADA',
    p_falta_genera_recuperacion: true,
  });
  const quien = encodeURIComponent(alumnoId);
  const recs = await supabase.query<{ recuperacion_id: string; estado: string }>(
    'v_intensivo_recuperaciones_app',
    `select=recuperacion_id,estado&alumno_id=eq.${quien}&intensivo_dia_origen_id=eq.${encodeURIComponent(f.intensivo_dia_id)}`
  );
  if (!recs[0]) throw new Error(`Al volver a leer los datos no veo la recuperación de ${nombre}.`);
  hecho.push(`${nombre} figura como «No viene» el ${f.dia}, con la recuperación pendiente`);
  if (!f.recuperar) return;
  // La base de datos solo admite los grupos que ella misma recomienda.
  await supabase.rpcVoid('asignar_recuperacion_grupo_intensivo_app', { p_recuperacion_id: recs[0].recuperacion_id, p_grupo_destino_id: f.recuperar.grupo_id });
  if (!(await estaEnGrupo(alumnoId, f.recuperar.grupo_id))) throw new Error(`No veo a ${nombre} en el grupo donde recupera.`);
  hecho.push(`${nombre} recupera el ${f.recuperar.turno}`);
}

async function aplicarCambioPuntualOcio(alumnoId: string, nombre: string, r: NonNullable<CambioNino['reubicar']>, hecho: string[]) {
  await supabase.rpcJson('crear_reubicacion_ocio_app', { p_alumno_id: alumnoId, p_fecha: r.fecha, p_grupo_destino_id: r.grupo_id, p_motivo: 'Lo pidió la familia por WhatsApp' });
  const filas = await supabase.query<{ grupo_destino_id: string; estado: string }>(
    'v_ocio_reubicaciones_app',
    `select=grupo_destino_id,estado&alumno_id=eq.${encodeURIComponent(alumnoId)}&fecha=eq.${r.fecha}`
  );
  if (!filas.some((f) => f.grupo_destino_id === r.grupo_id && f.estado !== 'cancelada')) throw new Error(`No veo el cambio puntual de ${nombre} al volver a leer.`);
  hecho.push(`el cambio puntual de ${nombre} en Ocio está apuntado`);
}

/** Aplica los cambios y vuelve a leer los datos. Si algo falla, el error dice qué quedó hecho. */
export async function aplicarCambios(cambios: CambioNino[]): Promise<void> {
  if (MODO_PRUEBA) return;
  const hecho: string[] = [];
  try {
    for (const c of cambios) {
      if (c.falta) await aplicarFalta(c.alumno_id, c.nombre, c.falta, hecho);
      if (c.reubicar) await aplicarCambioPuntualOcio(c.alumno_id, c.nombre, c.reubicar, hecho);
      if (c.meter) {
        const m = c.meter;
        if (m.grupo_id) {
          await supabase.rpcRows('incorporar_alumno_fuera_plazo_grupo_app', {
            p_sesion_id: m.sesion_id,
            p_grupo_id: m.grupo_id,
            p_alumno_id: c.alumno_id,
            p_nombre_completo: c.nombre,
            p_nivel_codigo: m.nivel,
          });
        } else {
          await addLateStudentToSession({ sessionId: m.sesion_id, studentId: c.alumno_id, fullName: c.nombre, level: m.nivel });
        }
        const dentro = m.grupo_id ? await estaEnGrupo(c.alumno_id, m.grupo_id) : await estaEnTurno(c.alumno_id, m.sesion_id);
        if (!dentro) throw new Error(`Al volver a leer los datos no veo a ${c.nombre} en el ${m.turno}.`);
        hecho.push(`${c.nombre} ya está en el ${m.turno}`);
      }
      if (c.quitar) {
        await supabase.rpcVoid('quitar_alumno_sesion_operativa_app', { p_sesion_alumno_id: c.quitar.sesion_alumno_id });
        if (await estaEnTurno(c.alumno_id, c.quitar.sesion_id)) throw new Error(`${c.nombre} sigue saliendo en el ${c.quitar.turno}.`);
        hecho.push(`${c.nombre} ya no está en el ${c.quitar.turno}`);
      }
    }
  } catch (error) {
    const detalle = error instanceof Error ? error.message : 'Error desconocido.';
    throw new Error(
      `${detalle} ${hecho.length ? `Sí quedó hecho: ${hecho.join('; ')}. Termínalo en la Agenda.` : 'Comprueba el turno en la Agenda.'} No he contestado a la familia.`
    );
  }
}

// ---- Registro (tabla paco_acciones, la misma que ya usa Paco) ----

export type HechoHoy = { id: string; created_at: string; resumen: string };

export function apuntarDecision(input: {
  mensajeId: string;
  estado: 'ok' | 'error' | 'cancelada';
  resumen: string;
  cambios?: CambioNino[];
  error?: string;
}) {
  if (MODO_PRUEBA) return Promise.resolve();
  return registrarAccion({
    accion: ACCION,
    estado: input.estado,
    resumen: input.resumen,
    parametros: { mensaje_id: input.mensajeId, cambios: input.cambios ?? [] },
    error: input.error,
  });
}

/** Mensajes a los que Jose ya dijo que sí o que no, y lo que Paco ha hecho hoy. */
export async function cargarDecisiones(): Promise<{ decididos: Set<string>; hoy: HechoHoy[] }> {
  const desde = new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString();
  const filas = await supabase.query<HechoHoy & { accion: string; estado: string; parametros: { mensaje_id?: string } | null }>(
    'paco_acciones',
    `select=id,created_at,accion,estado,resumen,parametros&created_at=gte.${encodeURIComponent(desde)}&order=created_at.desc`
  );
  const dia = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(iso));
  return {
    decididos: new Set(
      filas.filter((f) => f.accion === ACCION && f.estado !== 'error').map((f) => String(f.parametros?.mensaje_id || '')).filter(Boolean)
    ),
    hoy: filas.filter((f) => f.estado === 'ok' && dia(f.created_at) === hoyMadrid()),
  };
}
