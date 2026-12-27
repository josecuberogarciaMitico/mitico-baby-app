import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { obtenerAccessTokenSupabaseApp } from '../auth/authService';
import { createSupabaseRestClient } from '../supabase/restClient';
import { guardarEdicion, leerEdicion, type EdicionFamilia } from '../../core/evaluations/familyReport';
import type {
  ModalidadTemporada,
  TemporadaInforme,
  TipoInformeTemporada,
} from '../../core/evaluations/familyReportTemporada';

// 03/12: informes de temporada para familias (Ocio: Navidad y final; Baby: si lo piden).
// Se guardan en informes_familia_temporada (solo coordinación, vía RPC).

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

export type FilaInformeTemporada = {
  id: string;
  alumno_id: string;
  temporada_id: string;
  modalidad: ModalidadTemporada;
  tipo: TipoInformeTemporada;
  texto: string | null;
  mensaje: Record<string, unknown> | null;
  aprobado: boolean;
  updated_at: string;
};

export async function cargarTemporadaActiva(): Promise<TemporadaInforme | null> {
  const filas = await api.query<TemporadaInforme & { activa: boolean }>(
    'temporadas',
    'select=id,nombre,fecha_inicio,fecha_fin,activa&activa=eq.true&order=fecha_inicio.desc'
  );
  return filas[0] || null;
}

export function cargarInformesTemporada(temporadaId: string, alumnoId?: string) {
  return api.rpcRows<FilaInformeTemporada>('obtener_informes_familia_temporada_app', {
    p_temporada_id: temporadaId,
    p_alumno_id: alumnoId || null,
  });
}

export function edicionDeFila(f: FilaInformeTemporada | null | undefined): EdicionFamilia {
  return leerEdicion(f?.texto, f?.mensaje ? JSON.stringify(f.mensaje) : '');
}

export async function guardarInformeTemporada(args: {
  alumnoId: string;
  temporadaId: string;
  modalidad: ModalidadTemporada;
  tipo: TipoInformeTemporada;
  edicion: EdicionFamilia;
}): Promise<string> {
  const g = guardarEdicion(args.edicion);
  const id = await api.rpcJson<string>('guardar_informe_familia_temporada_app', {
    p_alumno_id: args.alumnoId,
    p_temporada_id: args.temporadaId,
    p_modalidad: args.modalidad,
    p_tipo: args.tipo,
    p_texto: g.texto,
    p_mensaje: JSON.parse(g.mensaje),
    p_aprobado: args.edicion.aprobado && Boolean(g.texto),
  });
  return String(id || '');
}

/**
 * 26/12 (Jose): biblioteca de informes de un alumno (Ocio, Baby e intensivos).
 * ENVIADO = copia de lo que recibió la familia (texto exacto, datos y PDF original).
 * SIN_COPIA = informe aprobado de antes del archivo: solo queda el texto guardado.
 */
export type InformeBiblioteca = {
  id: string;
  /** RESUMEN: resumen de una temporada cerrada (va en «informe»). */
  estado: 'ENVIADO' | 'SIN_COPIA' | 'RESUMEN';
  origen: 'TEMPORADA' | 'INTENSIVO';
  titulo: string;
  fecha: string | null;
  texto: string | null;
  texto_exacto: boolean;
  tiene_pdf: boolean;
  informe: Record<string, unknown> | null;
};

export function cargarBibliotecaInformes(alumnoId: string) {
  return api.rpcRows<InformeBiblioteca>('obtener_biblioteca_informes_alumno_app', { p_alumno_id: alumnoId });
}

type Respuesta = {
  ok?: boolean;
  error?: string;
  url?: string;
  valoracion?: string;
  fase_tecnica?: string;
  reto_titulo?: string;
  reto_texto?: string;
  preguntale?: string;
  objetivos?: { texto?: string; estado?: string }[];
};

async function llamar(body: object) {
  const r = await api.edgeJson<Respuesta>('mitico-evaluacion-familia', body);
  if (!r?.ok) throw new Error(r?.error || 'No se ha podido completar.');
  return r;
}

/** La IA redacta (no guarda). Lee el informe de Navidad / intensivos anteriores del niño. */
export async function redactarInformeTemporadaIA(
  datos: object,
  ctx: { alumnoId: string; temporadaId: string; tipo: TipoInformeTemporada }
) {
  const r = await llamar({
    action: 'redactar_temporada',
    datos,
    alumno_id: ctx.alumnoId,
    temporada_id: ctx.temporadaId,
    tipo: ctx.tipo,
  });
  return {
    lista: (Array.isArray(r.objetivos) ? r.objetivos : [])
      .map((o) => ({ texto: String(o?.texto || '').trim(), estado: (o?.estado === 'conseguido' ? 'conseguido' : 'en_progreso') as 'conseguido' | 'en_progreso' }))
      .filter((o) => o.texto),
    valoracion: String(r.valoracion || ''),
    faseTecnica: String(r.fase_tecnica || ''),
    reto: r.reto_titulo || r.reto_texto ? { titulo: String(r.reto_titulo || ''), texto: String(r.reto_texto || '') } : null,
    // 11/12: «Pregúntale a …» (vacío si la función todavía no lo devuelve).
    preguntale: String(r.preguntale || '').trim(),
  };
}

function base64DeBytes(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Sube el PDF (se guarda hasta fin de temporada) y devuelve el enlace corto. */
/** 26/12: `informe` = los datos exactos con los que se hizo el PDF; se archivan con el envío. */
export async function subirPdfTemporada(informeId: string, nombre: string, bytes: Uint8Array, informe?: object) {
  const r = await llamar({
    action: 'subir_pdf_temporada',
    informe_id: informeId,
    nombre,
    pdf_base64: base64DeBytes(bytes),
    ...(informe ? { informe } : {}),
  });
  return String(r.url || '');
}

/** 26/12: enlace (1 hora) al PDF exacto que se envió a la familia. */
export async function urlPdfEnviado(enviadoId: string) {
  const r = await llamar({ action: 'pdf_enviado', enviado_id: enviadoId });
  return String(r.url || '');
}

/** Reportes del niño (la misma función que usa la ficha). */
export function cargarReportesAlumno(alumnoId: string) {
  return api.rpcRows<import('../../core/reports/reportTypes').HistorialReporteAlumnoFichaApp>(
    'obtener_historial_reportes_adaptativo_alumno_app',
    { p_alumno_id: alumnoId }
  );
}
