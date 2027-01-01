// Estado real del envío de las Altas / Test (16/12/2026, Jose).
// «Enviado» de la app = se pulsó el botón. «Confirmado» = WhatsApp vio salir
// de nuestro número un mensaje con el enlace del test (copia de la bandeja).
// Lógica pura, sin red.
import type { AltaNivelInicialApp, EnvioAltasApp } from './enrolmentTypes';

// Desde aquí la bandeja de WhatsApp guarda lo que sale del móvil: antes no se
// puede confirmar nada, así que no se avisa de «sin confirmar».
export const BANDEJA_WHATSAPP_DESDE = '2026-12-04T11:00:00Z';

export function combinarEnvioAltas(
  altas: AltaNivelInicialApp[],
  envio: EnvioAltasApp | null | undefined
): AltaNivelInicialApp[] {
  if (!envio || !Array.isArray(envio.altas)) return altas;
  const porId = new Map(envio.altas.map((x) => [x.id, x]));
  return altas.map((alta) => {
    const e = porId.get(alta.id);
    return e
      ? {
          ...alta,
          whatsapp_confirmado_at: e.whatsapp_confirmado_at ?? null,
          recordatorio_whatsapp_at: e.recordatorio_whatsapp_at ?? null,
          intensivo_id: e.intensivo_id ?? null,
          tiene_ficha_activa: e.tiene_ficha_activa === true,
        }
      : alta;
  });
}

export type EnvioAltaVista = 'confirmado' | 'sin_confirmar' | 'sin_dato';

/** Cómo enseñar el envío de un alta. sin_dato = no aplica o no se sabe. */
export function vistaEnvioAlta(alta: AltaNivelInicialApp): { vista: EnvioAltaVista; texto: string } {
  if (alta.estado === 'PENDIENTE_ENVIO') return { vista: 'sin_dato', texto: '' };
  if (alta.whatsapp_confirmado_at) return { vista: 'confirmado', texto: '✓ Salió por WhatsApp' };
  if (
    alta.estado === 'ENVIADO' &&
    alta.whatsapp_confirmado_at === null &&
    alta.enviado_at &&
    Date.parse(alta.enviado_at) >= Date.parse(BANDEJA_WHATSAPP_DESDE)
  ) {
    return { vista: 'sin_confirmar', texto: 'No consta que saliera por WhatsApp: reenvíalo.' };
  }
  return { vista: 'sin_dato', texto: '' };
}

// ---- Recordatorios (16/12, Jose): «cuando pasen dos días» ------------------
export const DIAS_PARA_RECORDAR = 2;
const DIA_MS = 24 * 60 * 60 * 1000;

export type AltaParaRecordar = {
  alta: AltaNivelInicialApp;
  /** Días desde el último envío (el test o el último recordatorio). */
  dias: number;
  /** Ya se le mandó algún recordatorio antes. */
  yaRecordado: boolean;
};

/**
 * Familias con el test enviado y sin contestar desde hace 2 días o más
 * (contando desde el último recordatorio, si lo hubo). Las más antiguas primero.
 */
export function altasParaRecordar(
  altas: AltaNivelInicialApp[],
  ahora: number = Date.now(),
  dias: number = DIAS_PARA_RECORDAR
): AltaParaRecordar[] {
  const lista: AltaParaRecordar[] = [];
  for (const alta of altas) {
    if (alta.estado !== 'ENVIADO') continue;
    const base = alta.recordatorio_whatsapp_at || alta.whatsapp_confirmado_at || alta.enviado_at;
    const t = Date.parse(String(base || ''));
    if (!Number.isFinite(t)) continue;
    // Más de 30 días sin contestar: ya no se insiste (decide Jose en la ficha).
    const primero = Date.parse(String(alta.whatsapp_confirmado_at || alta.enviado_at || base));
    if (Number.isFinite(primero) && ahora - primero > 30 * DIA_MS) continue;
    const transcurrido = ahora - t;
    if (transcurrido < dias * DIA_MS) continue;
    lista.push({ alta, dias: Math.floor(transcurrido / DIA_MS), yaRecordado: Boolean(alta.recordatorio_whatsapp_at) });
  }
  return lista.sort((a, b) => b.dias - a.dias);
}

function nombrePila(nombreCompleto: string): string {
  const primero = String(nombreCompleto || '').trim().split(/\s+/)[0] || '';
  if (!primero) return 'vuestro peque';
  return primero.charAt(0).toUpperCase() + primero.slice(1).toLowerCase();
}

/** Mensaje predefinido del recordatorio (mismo enlace del test). */
export function textoRecordatorioAltaTest(nombreCompleto: string, enlace: string): string {
  return (
    `Hola familia, ¿podéis rellenar, por favor, la pequeña valoración de ${nombrePila(nombreCompleto)}? ` +
    `La necesitamos para prepararle bien su grupo. Son 8 preguntas de respuesta cerrada y se tarda unos 2 minutos.\n\n` +
    `${enlace}\n\n¡Muchas gracias!`
  );
}

// ---- Aviso único de Altas / Test (16/12, Jose) ---------------------------
// Respuesta de preparar_altas_test_app: el servidor crea solo el alta de los
// niños nuevos y dice qué queda por hacer. La app solo avisa y lleva a
// Altas / Test (no hay botones de crear en Entrenamientos).
export type NinoAltaResumen = { nombre: string; modalidad?: string; motivo?: string };
export type PrepararAltasResultado = {
  creadas?: NinoAltaResumen[];
  falta_dato?: NinoAltaResumen[];
  revisar?: NinoAltaResumen[];
  para_enviar?: NinoAltaResumen[];
  para_recordar?: NinoAltaResumen[];
  respondidas?: number;
  /** Revisadas y pendientes de «Añadir» (16/12, bandeja). */
  validadas?: number;
};

function nombreCorto(nombre: string): string {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();
  return partes.slice(0, 2).map(cap).join(' ');
}

function listaNombres(ninos: NinoAltaResumen[], max = 4): string {
  const nombres = ninos.map((n) => nombreCorto(n.nombre));
  if (nombres.length <= max) return nombres.join(', ');
  return `${nombres.slice(0, max).join(', ')} y ${nombres.length - max} más`;
}

/** Líneas del aviso (vacío = no hay nada que hacer). */
export function lineasAvisoAltas(r: PrepararAltasResultado | null | undefined): string[] {
  if (!r) return [];
  const lineas: string[] = [];
  const enviar = r.para_enviar || [];
  const recordar = r.para_recordar || [];
  const falta = [...(r.falta_dato || []), ...(r.revisar || [])];
  if (enviar.length) lineas.push(`📨 ${enviar.length} para enviar: ${listaNombres(enviar)}`);
  if (recordar.length) lineas.push(`🔔 ${recordar.length} para recordar (2 días sin contestar): ${listaNombres(recordar)}`);
  if (falta.length) lineas.push(`⚠ ${falta.length} con un dato que falta: ${listaNombres(falta)}`);
  if (r.respondidas) lineas.push(`✅ ${r.respondidas} respondido${r.respondidas === 1 ? '' : 's'} para revisar`);
  return lineas;
}

/**
 * Aviso de Entrenamientos (16/12, bandeja): un solo número, «N por hacer».
 * Lo mismo que la pestaña «Por hacer» de Altas / Test: lo que tiene que arreglar
 * la oficina en AimHarder (falta_dato) no cuenta (01/01, Jose).
 */
export function totalPorHacerAltas(r: PrepararAltasResultado | null | undefined): number {
  if (!r) return 0;
  return (
    (r.para_enviar || []).length +
    (r.para_recordar || []).length +
    Number(r.respondidas || 0) +
    Number(r.validadas || 0)
  );
}
