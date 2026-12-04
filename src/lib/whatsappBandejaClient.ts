import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/supabase';
import { comprobarAccesoPaco, tokenSesionPacoActual } from './pacoClient';

// Cliente de la bandeja de WhatsApp de familias (Edge Function mitico-whatsapp).
// Solo lee y envía; enviar es siempre una acción de Jose (botón «Enviar»).

const ENDPOINT = `${SUPABASE_URL}/functions/v1/mitico-whatsapp`;

export type WaMensaje = {
  id: string;
  telefono: string;
  nombre_perfil: string | null;
  direccion: 'entrante' | 'saliente';
  origen: 'familia' | 'movil' | 'app';
  tipo: string;
  texto: string | null;
  estado: string | null;
  error: string | null;
  enviado_at: string;
};

export type WaNino = { id: string; nombre: string; seccion: string | null };

export type WaTipoChat = 'familia' | 'entrenador' | 'otro';

export type WaChat = {
  tipo: WaTipoChat;
  entrenador: string | null;
  telefono: string;
  nombre_perfil: string | null;
  ultimo: WaMensaje;
  sin_leer: number;
  pendiente: boolean;
  ninos: WaNino[];
};

export type WaHilo = {
  tipo: WaTipoChat;
  entrenador: string | null;
  telefono: string;
  mensajes: WaMensaje[];
  ninos: WaNino[];
  ventana: { abierta: boolean; cierra_at: string | null };
  configurado: boolean;
};

async function peticion(payload: Record<string, unknown>) {
  const token = tokenSesionPacoActual();
  if (!token) return null;
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

async function llamar(payload: Record<string, unknown>) {
  let respuesta = await peticion(payload);
  if (!respuesta || respuesta.status === 401) {
    await comprobarAccesoPaco();
    respuesta = await peticion(payload);
  }
  if (!respuesta) throw new Error('Tu sesión ha caducado. Vuelve a entrar.');
  const texto = await respuesta.text();
  let datos: any = null;
  try {
    datos = texto ? JSON.parse(texto) : null;
  } catch {
    datos = null;
  }
  if (!respuesta.ok || datos?.ok === false) {
    throw new Error(String(datos?.error || 'WhatsApp no ha respondido ahora mismo. Inténtalo de nuevo.'));
  }
  return datos;
}

export async function cargarChats(): Promise<{ chats: WaChat[]; configurado: boolean }> {
  const d = await llamar({ action: 'chats' });
  return { chats: Array.isArray(d.chats) ? d.chats : [], configurado: Boolean(d.configurado) };
}

export async function cargarHilo(telefono: string): Promise<WaHilo> {
  const d = await llamar({ action: 'hilo', telefono });
  return {
    tipo: d.tipo === 'familia' || d.tipo === 'entrenador' ? d.tipo : 'otro',
    entrenador: d.entrenador || null,
    telefono: d.telefono,
    mensajes: Array.isArray(d.mensajes) ? d.mensajes : [],
    ninos: Array.isArray(d.ninos) ? d.ninos : [],
    ventana: d.ventana || { abierta: false, cierra_at: null },
    configurado: Boolean(d.configurado),
  };
}

export async function enviarWhatsapp(telefono: string, texto: string): Promise<WaMensaje> {
  const d = await llamar({ action: 'enviar', telefono, texto });
  return d.mensaje as WaMensaje;
}

/** Lo que la familia ha escrito desde la última respuesta de Mítico (para redactar). */
export function mensajesSinContestar(mensajes: WaMensaje[]): string {
  const out: string[] = [];
  for (let i = mensajes.length - 1; i >= 0; i--) {
    const m = mensajes[i];
    if (m.direccion === 'saliente') break;
    if (m.texto) out.unshift(m.texto);
  }
  return out.join('\n');
}

/** +34 600 11 22 33 */
export function telefonoBonito(t: string) {
  const d = String(t || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('34')) return `+34 ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)} ${d.slice(9)}`;
  return d ? `+${d}` : '';
}
