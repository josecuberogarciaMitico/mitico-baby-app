import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { pedirIA } from "./ia.ts";

// ---------------------------------------------------------------------------
// mitico-whatsapp-webhook  (recibe; solo envía las respuestas automáticas que Jose encienda)
// YCloud llama aquí con cada novedad del WhatsApp Business de la empresa:
//   · whatsapp.inbound_message.received  → mensaje de una familia
//   · whatsapp.smb.message.echoes        → Jose contesta desde el móvil
//   · whatsapp.message.updated           → estado de un mensaje enviado
// Además, cuando Jose contesta desde el móvil a una familia o a un entrenador
// con ficha, se guarda como ejemplo para Paco (paco_respuestas_ejemplos, tipo
// «manual»): así Paco aprende también de lo que escribe fuera de la app.
// Y si Jose tiene encendidas las respuestas automáticas (whatsapp_auto_config),
// a los avisos de que el niño no viene y a los «gracias/ok» de familias con
// ficha les contesta solo con SU texto fijo. La IA solo clasifica el mensaje;
// ante cualquier duda o pregunta no contesta y lo deja para Jose.
// Se comprueba la firma YCloud-Signature (HMAC-SHA256 con el secreto del
// endpoint) y se guarda en public.whatsapp_mensajes. Se despliega SIN
// verificación de JWT (YCloud no tiene sesión): la firma es la protección.
// Secretos: YCLOUD_WEBHOOK_SECRET.
// ---------------------------------------------------------------------------

const U = Deno.env.get("SUPABASE_URL") || "";
const S = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const SECRETO = Deno.env.get("YCLOUD_WEBHOOK_SECRET") || "";
const TOLERANCIA_S = 10 * 60;
const YKEY = Deno.env.get("YCLOUD_API_KEY") || "";
const YFROM = Deno.env.get("YCLOUD_FROM") || "";
const YCLOUD_SEND = "https://api.ycloud.com/v2/whatsapp/messages/sendDirectly";
// Espera antes de contestar solo: por si la familia manda otro mensaje seguido
// («... y otra cosa, ¿puede recuperar?») o Jose contesta él.
const ESPERA_AUTO_MS = 40_000;
// Como mucho una respuesta automática por chat en este tiempo (evita bucles «gracias» ↔ «a vosotros»).
const PAUSA_AUTO_MS = 6 * 60 * 60 * 1000;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

export function soloDigitos(x: unknown): string {
  return String(x ?? "").replace(/\D/g, "").slice(0, 15);
}

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function igualSeguro(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Cabecera: t=TIMESTAMP,s=FIRMA. Firma = HMAC_SHA256(secreto, `${t}.${cuerpo}`).
export async function firmaValida(cabecera: string | null, cuerpo: string, secreto: string, ahora = Date.now()) {
  if (!cabecera || !secreto) return false;
  const partes = Object.fromEntries(cabecera.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = partes.t;
  const s = String(partes.s || "").toLowerCase();
  if (!t || !s || !/^\d+$/.test(t)) return false;
  if (Math.abs(ahora / 1000 - Number(t)) > TOLERANCIA_S) return false;
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = hex(await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(`${t}.${cuerpo}`)));
  return igualSeguro(firma, s);
}

// Texto legible de cualquier tipo de mensaje (solo guardamos texto, no archivos).
export function textoDe(m: any): string {
  const tipo = String(m?.type || "");
  if (tipo === "text") return String(m?.text?.body || "");
  const pie = (o: any) => (o?.caption ? `: ${String(o.caption)}` : "");
  if (tipo === "image") return `[Foto${pie(m.image)}]`;
  if (tipo === "video") return `[Vídeo${pie(m.video)}]`;
  if (tipo === "audio") return "[Audio]";
  if (tipo === "document") return `[Documento${m?.document?.filename ? `: ${m.document.filename}` : ""}]`;
  if (tipo === "sticker") return "[Sticker]";
  if (tipo === "location") return "[Ubicación]";
  if (tipo === "contacts") return "[Contacto]";
  if (tipo === "button") return String(m?.button?.text || "[Botón]");
  if (tipo === "interactive") return String(m?.interactive?.button_reply?.title || m?.interactive?.list_reply?.title || "[Respuesta]");
  if (tipo === "reaction") return `[Reacción ${m?.reaction?.emoji || ""}]`.trim();
  return tipo ? `[${tipo}]` : "";
}

// Convierte un evento de YCloud en la fila a guardar (o null si no interesa).
export function filaDeEvento(ev: any): { tipo: "insertar"; fila: Record<string, unknown> } | { tipo: "estado"; ycloud_id: string; wamid: string | null; estado: string; error: string | null } | null {
  const t = String(ev?.type || "");
  if (t === "whatsapp.inbound_message.received") {
    const m = ev.whatsappInboundMessage || {};
    const tel = soloDigitos(m.from);
    if (!tel) return null;
    return { tipo: "insertar", fila: {
      ycloud_id: m.id || null, wamid: m.wamid || null, telefono: tel,
      nombre_perfil: m.customerProfile?.name ? String(m.customerProfile.name).slice(0, 120) : null,
      direccion: "entrante", origen: "familia", tipo: String(m.type || "text"),
      texto: textoDe(m).slice(0, 8000), enviado_at: m.sendTime || ev.createTime || new Date().toISOString(),
    } };
  }
  if (t === "whatsapp.smb.message.echoes") {
    const m = ev.whatsappMessage || {};
    const tel = soloDigitos(m.to);
    if (!tel) return null;
    return { tipo: "insertar", fila: {
      ycloud_id: m.id || null, wamid: m.wamid || null, telefono: tel,
      direccion: "saliente", origen: "movil", tipo: String(m.type || "text"),
      texto: textoDe(m).slice(0, 8000), estado: m.status || "sent",
      enviado_at: m.sendTime || m.createTime || ev.createTime || new Date().toISOString(),
    } };
  }
  if (t === "whatsapp.message.updated") {
    const m = ev.whatsappMessage || {};
    if (!m.id || !m.status) return null;
    const err = m.errorMessage || m.whatsappApiError?.message || null;
    return { tipo: "estado", ycloud_id: String(m.id), wamid: m.wamid || null, estado: String(m.status), error: err ? String(err).slice(0, 300) : null };
  }
  return null;
}

async function db(method: string, path: string, body?: unknown, prefer?: string) {
  const r = await fetch(U + path, {
    method,
    headers: { apikey: S, Authorization: `Bearer ${S}`, "Content-Type": "application/json", Accept: "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  // 409 = ya estaba guardado (reintento de YCloud): no es un error.
  if (!r.ok && r.status !== 409) throw new Error(`DB ${r.status}: ${t.slice(0, 160)}`);
  try { return t ? JSON.parse(t) : null; } catch { return null; }
}

// ---- Paco aprende de las respuestas desde el móvil ----
const MIN_RESPUESTA = 15; // «ok», «gracias», «👍» no enseñan nada.
const clave9 = (x: unknown) => soloDigitos(x).slice(-9);

type MsgCorto = { direccion: string; tipo: string; texto: string | null };

// Lo que escribió la otra persona desde la última respuesta de Mítico
// (mensajes más recientes primero, sin contar la respuesta nueva).
export function preguntaSinContestar(previos: MsgCorto[]): string {
  const out: string[] = [];
  for (const m of previos) {
    if (m.direccion === "saliente") break;
    if (m.tipo === "text" && m.texto) out.unshift(m.texto);
  }
  return out.join("\n").trim();
}

export function ejemploDeRespuesta(pregunta: string, respuesta: string, destino: "familias" | "entrenadores" | null) {
  const r = respuesta.trim();
  if (!destino || !pregunta || r.length < MIN_RESPUESTA) return null;
  return { mensaje_familia: pregunta.slice(0, 4000), borrador_paco: null, respuesta_final: r.slice(0, 3000), tipo: "manual", modo: "respuesta", destino };
}

async function aprenderDeRespuestaMovil(fila: Record<string, unknown>) {
  const tel = String(fila.telefono || "");
  const k = clave9(tel);
  if (fila.tipo !== "text" || !fila.texto || k.length !== 9) return;
  const [previos, alumnos, entrenadores] = await Promise.all([
    db("GET", `/rest/v1/whatsapp_mensajes?select=direccion,tipo,texto&telefono=eq.${tel}&enviado_at=lt.${encodeURIComponent(String(fila.enviado_at))}&order=enviado_at.desc&limit=20`),
    // Las fichas guardan el teléfono con espacios a veces: se comparan los 9 últimos dígitos.
    db("GET", "/rest/v1/alumnos?select=telefono&activo=eq.true&telefono=not.is.null&limit=3000"),
    db("GET", "/rest/v1/entrenadores?select=telefono&activo=eq.true&telefono=not.is.null&limit=1000"),
  ]);
  const esFamilia = (alumnos || []).some((r: any) => clave9(r.telefono) === k);
  const esEntrenador = (entrenadores || []).some((r: any) => clave9(r.telefono) === k);
  // Solo chats con ficha: proveedores y desconocidos no enseñan el estilo del club.
  const destino = esFamilia ? "familias" : esEntrenador ? "entrenadores" : null;
  const ejemplo = ejemploDeRespuesta(preguntaSinContestar(previos || []), String(fila.texto), destino);
  if (ejemplo) await db("POST", "/rest/v1/paco_respuestas_ejemplos", ejemplo, "return=minimal");
}

// ---- Respuestas automáticas (solo lo repetitivo) ----
type AutoConfig = { activo: boolean; texto_enfermo: string; texto_ausencia: string; texto_gracias: string };
type Clase = { tipo: "ausencia" | "agradecimiento" | "otro"; enfermo: boolean; pide_algo: boolean };
type MsgAuto = { ycloud_id: string | null; direccion: string; origen: string; tipo: string; texto: string | null; enviado_at: string };

// Filtro previo sin IA: si hay pregunta, es largo o no es texto, no se contesta solo.
export function candidatoAuto(texto: string): boolean {
  const t = texto.trim();
  if (!t || t.length > 300) return false;
  if (/[?¿]/.test(t)) return false;
  return true;
}

export function clasificacionValida(x: any): Clase | null {
  if (!x || typeof x !== "object") return null;
  const tipo = x.tipo === "ausencia" || x.tipo === "agradecimiento" ? x.tipo : "otro";
  return { tipo, enfermo: x.enfermo === true, pide_algo: x.pide_algo !== false };
}

// Texto fijo de Jose para esa clase. null = no se contesta solo.
export function textoAutomatico(c: Clase | null, cfg: AutoConfig, ninos: string[]): string | null {
  if (!c || c.pide_algo || c.tipo === "otro") return null;
  const base = c.tipo === "agradecimiento" ? cfg.texto_gracias : c.enfermo ? cfg.texto_enfermo : cfg.texto_ausencia;
  const nombres = ninos.map((n) => n.split(/\s+/)[0]).filter(Boolean).map((n) => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase());
  const nino = nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}` : nombres[0] || "";
  const t = base.replace(/\{nino\}/g, nino).replace(/\s+([!.,💪😊])/gu, " $1").replace(/\s{2,}/g, " ").replace(/ ([!.,])/g, "$1").trim();
  return t || null;
}

async function clasificar(texto: string): Promise<Clase | null> {
  const sys = `Clasificas mensajes de WhatsApp que una familia manda a una escuela deportiva infantil. Devuelve SOLO JSON:
{"tipo": "ausencia" | "agradecimiento" | "otro", "enfermo": true|false, "pide_algo": true|false}
- "ausencia": SOLO avisa de que el niño o la niña no vendrá (o llegará tarde) a la clase, sin pedir nada.
- "agradecimiento": SOLO da las gracias, dice ok/vale/perfecto o se despide, sin añadir nada más.
- "otro": cualquier otra cosa (preguntas, dudas, quejas, cambios de grupo, recuperar clases, pagos, información nueva, enfados, temas delicados, o si no estás seguro).
- "enfermo": true si dice que está malo, enfermo, con fiebre, lesionado, en el médico, etc.
- "pide_algo": true si pide, pregunta o propone cualquier cosa (recuperar, cambiar, que le avisen, que le guarden plaza...).
Ante la mínima duda: "otro" y pide_algo true.`;
  try {
    const r = await pedirIA({ system: sys, user: texto.slice(0, 1200), json: true, nivel: "rapido", temperatura: 0, maxTokens: 200, totalMs: 25000 });
    return clasificacionValida(JSON.parse(r.texto));
  } catch (e) {
    console.error("mitico-whatsapp-webhook clasificar", e);
    return null;
  }
}

async function enviarYCloud(telefono: string, texto: string) {
  const r = await fetch(YCLOUD_SEND, {
    method: "POST",
    headers: { "X-API-Key": YKEY, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ from: YFROM, to: `+${telefono}`, type: "text", text: { body: texto } }),
  });
  const t = await r.text();
  let d: any = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = null; }
  if (!r.ok || d?.status === "failed") throw new Error(`ycloud ${r.status}: ${String(t).slice(0, 200)}`);
  return d;
}

async function responderSolo(fila: Record<string, unknown>) {
  if (!YKEY || !YFROM || fila.tipo !== "text") return;
  const cfgRows = await db("GET", "/rest/v1/whatsapp_auto_config?select=activo,texto_enfermo,texto_ausencia,texto_gracias&id=eq.1");
  const cfg: AutoConfig | undefined = Array.isArray(cfgRows) ? cfgRows[0] : undefined;
  if (!cfg?.activo) return;
  await new Promise((r) => setTimeout(r, ESPERA_AUTO_MS));
  const tel = String(fila.telefono);
  const k = clave9(tel);
  const [ultimos, alumnos, cfg2] = await Promise.all([
    db("GET", `/rest/v1/whatsapp_mensajes?select=ycloud_id,direccion,origen,tipo,texto,enviado_at&telefono=eq.${tel}&order=enviado_at.desc&limit=30`),
    db("GET", "/rest/v1/alumnos?select=nombre_completo,telefono&activo=eq.true&telefono=not.is.null&limit=3000"),
    db("GET", "/rest/v1/whatsapp_auto_config?select=activo&id=eq.1"),
  ]);
  if (!Array.isArray(cfg2) || !cfg2[0]?.activo) return; // lo apagó mientras esperaba
  const lista: MsgAuto[] = Array.isArray(ultimos) ? ultimos : [];
  // Solo el último mensaje lanza la respuesta (si después llegó otro, ese se encarga),
  // y nada si Jose ya ha contestado.
  if (!lista.length || lista[0].direccion !== "entrante" || lista[0].ycloud_id !== fila.ycloud_id) return;
  // Solo familias con ficha.
  const ninos = (Array.isArray(alumnos) ? alumnos : []).filter((a: any) => clave9(a.telefono) === k).map((a: any) => String(a.nombre_completo || ""));
  if (!ninos.length) return;
  // Una automática como mucho cada 6 h por chat.
  const ahora = Date.now();
  if (lista.some((m) => m.origen === "auto" && ahora - Date.parse(m.enviado_at) < PAUSA_AUTO_MS)) return;
  // Todo lo que han escrito sin contestar, y que sea solo texto.
  const sinContestar: MsgAuto[] = [];
  for (const m of lista) {
    if (m.direccion === "saliente") break;
    sinContestar.unshift(m);
  }
  if (sinContestar.some((m) => m.tipo !== "text")) return;
  const texto = sinContestar.map((m) => m.texto || "").join("\n").trim();
  if (!candidatoAuto(texto)) return;
  const respuesta = textoAutomatico(await clasificar(texto), cfg, ninos);
  if (!respuesta) return;
  const d = await enviarYCloud(tel, respuesta);
  await db("POST", "/rest/v1/whatsapp_mensajes", {
    ycloud_id: d?.id || null, wamid: d?.wamid || null, telefono: tel, direccion: "saliente", origen: "auto", tipo: "text",
    texto: respuesta, estado: d?.status || "accepted", enviado_at: new Date().toISOString(),
  }, "return=minimal");
  console.log("mitico-whatsapp-webhook auto enviado", tel.slice(-4));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok", { status: 200 });
  if (!U || !S || !SECRETO) return new Response("no configurado", { status: 503 });
  const cuerpo = await req.text();
  if (!(await firmaValida(req.headers.get("YCloud-Signature"), cuerpo, SECRETO))) {
    return new Response("firma no válida", { status: 401 });
  }
  let ev: any = null;
  try { ev = JSON.parse(cuerpo); } catch { return new Response("json no válido", { status: 400 }); }
  try {
    const x = filaDeEvento(ev);
    if (x?.tipo === "insertar") {
      // Reintentos de YCloud: ycloud_id (y wamid) únicos evitan duplicados.
      const nuevos = await db("POST", "/rest/v1/whatsapp_mensajes?on_conflict=ycloud_id", x.fila, "resolution=ignore-duplicates,return=representation");
      // Solo la primera vez (un reintento de YCloud no vuelve a enseñar a Paco).
      if (x.fila.origen === "movil" && Array.isArray(nuevos) && nuevos.length) {
        await aprenderDeRespuestaMovil(x.fila).catch((e) => console.error("mitico-whatsapp-webhook aprender", e));
      }
      // Respuesta automática: se contesta 200 a YCloud ya y se sigue en segundo plano.
      if (x.fila.origen === "familia" && Array.isArray(nuevos) && nuevos.length) {
        const tarea = responderSolo(x.fila).catch((e) => console.error("mitico-whatsapp-webhook auto", e));
        if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(tarea);
      }
    } else if (x?.tipo === "estado") {
      const cambios: Record<string, unknown> = { estado: x.estado, error: x.error };
      if (x.wamid) cambios.wamid = x.wamid;
      await db("PATCH", `/rest/v1/whatsapp_mensajes?ycloud_id=eq.${encodeURIComponent(x.ycloud_id)}`, cambios, "return=minimal");
    }
    return new Response("ok", { status: 200 });
  } catch (e) {
    console.error("mitico-whatsapp-webhook", e);
    // 500 → YCloud reintenta más tarde.
    return new Response("error", { status: 500 });
  }
});
