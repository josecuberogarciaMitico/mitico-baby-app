import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { obtenerAccessTokenSupabaseApp } from '../auth/authService';
import { createSupabaseRestClient } from '../supabase/restClient';
import type { InformeIntensivoFamilia } from '../../core/evaluations/intensiveFamilyReport';

// Evaluación del Intensivo para la familia (10/11): texto por IA y enlace al PDF.

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

export type TextoFamilia = {
  intensivo_alumno_id: string;
  texto_familia: string | null;
  mensaje_familia: string | null;
  texto_familia_at: string | null;
};

export function cargarTextosFamilia(intensivoId: string) {
  return api.rpcRows<TextoFamilia>('textos_familia_intensivo_app', { p_intensivo_id: intensivoId });
}

export function guardarTextoFamilia(intensivoAlumnoId: string, texto: string, mensaje: string) {
  return api.rpcVoid('guardar_texto_familia_intensivo_app', {
    p_intensivo_alumno_id: intensivoAlumnoId,
    p_texto: texto,
    p_mensaje: mensaje,
  });
}

type RespuestaFuncion = { ok?: boolean; error?: string; texto_familia?: string; mensaje_familia?: string; url?: string };

async function llamar(body: object) {
  const r = await api.edgeJson<RespuestaFuncion>('mitico-evaluacion-familia', body);
  if (!r?.ok) throw new Error(r?.error || 'No se ha podido completar.');
  return r;
}

export async function redactarConIA(informe: InformeIntensivoFamilia) {
  const r = await llamar({
    action: 'redactar',
    intensivo_alumno_id: informe.intensivoAlumnoId,
    // Solo datos estructurados: nada de observaciones internas.
    informe: {
      nombre: informe.nombre,
      intensivo: informe.intensivo,
      fechas: informe.fechas,
      asistencia: informe.asistencia,
      nivelInicio: informe.nivelInicio,
      nivelFinal: informe.nivelFinal,
      habilidades: informe.habilidades,
      actitud: informe.actitud,
      autonomia: informe.autonomia,
      objetivos: informe.objetivos,
    },
  });
  return { texto: String(r.texto_familia || ''), mensaje: String(r.mensaje_familia || '') };
}

function base64DeBytes(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Sube el PDF al almacén privado y devuelve un enlace (caduca en 180 días). */
/** 26/12: `informe` = los datos exactos con los que se hizo el PDF; se archivan con el envío. */
export async function subirPdfFamilia(intensivoAlumnoId: string, nombre: string, bytes: Uint8Array, informe?: object) {
  const r = await llamar({
    action: 'subir_pdf',
    intensivo_alumno_id: intensivoAlumnoId,
    nombre,
    pdf_base64: base64DeBytes(bytes),
    ...(informe ? { informe } : {}),
  });
  return String(r.url || '');
}

/** 02/12: teléfono de la ficha de cada niño, para el WhatsApp de la familia. */
export async function cargarTelefonosAlumnos(alumnoIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(alumnoIds.filter(Boolean))];
  if (!ids.length) return {};
  const filas = await api.query<{ alumno_id: string; telefono: string | null }>(
    'v_resumen_alumno_v2',
    `select=alumno_id,telefono&alumno_id=in.(${ids.map(encodeURIComponent).join(',')})`
  );
  return Object.fromEntries(filas.map((f) => [f.alumno_id, String(f.telefono || '')]));
}

/**
 * 03/12: informe nuevo («Informes para familias»). La IA devuelve valoración,
 * fase técnica y próximo reto a partir de datos estructurados (sin comentarios
 * internos ni entrenadores). No guarda nada: lo guarda la pantalla tras revisarlo.
 */
export async function redactarInformeFamiliaIA(datos: object, intensivoAlumnoId?: string) {
  // Con el alumno, la función lee sus informes anteriores y los últimos aprobados (memoria).
  const r = (await llamar({ action: 'redactar_v2', datos, intensivo_alumno_id: intensivoAlumnoId })) as RespuestaFuncion & {
    valoracion?: string;
    fase_tecnica?: string;
    reto_titulo?: string;
    reto_texto?: string;
    preguntale?: string;
    objetivos?: { texto?: string; estado?: string }[];
  };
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
