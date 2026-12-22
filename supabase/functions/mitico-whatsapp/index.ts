import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// ---------------------------------------------------------------------------
// mitico-whatsapp  (bandeja de WhatsApp de familias · solo coordinador_jefe)
//   action "chats"  → lista de conversaciones (último mensaje, sin leer, niño,
//                     y si es familia, entrenador u otro según el teléfono)
//   action "hilo"   → mensajes de un teléfono + niños con ese teléfono
//   action "ajustar"→ marcas manuales del chat (mover de pestaña, fijar,
//                     archivar, no leído, guardar con nombre) en whatsapp_chats_ajustes
//   action "auto"   → lee o guarda las respuestas automáticas (interruptor y
//                     textos fijos de Jose) en whatsapp_auto_config
//   action "enviar" → envía UN texto por YCloud. Solo cuando Jose pulsa
//                     «Enviar» y solo si la familia escribió en las últimas 24 h
//                     (regla de WhatsApp para mensajes libres).
// La redacción NO está aquí: la hace mitico-paco-padres, como en «Respuestas».
// Secretos: YCLOUD_API_KEY, YCLOUD_FROM (número de la empresa, +34...).
// La clave de YCloud nunca sale de aquí hacia el navegador.
// ---------------------------------------------------------------------------

const U = Deno.env.get("SUPABASE_URL") || "";
const K = Deno.env.get("SUPABASE_ANON_KEY") || "";
const S = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const YKEY = Deno.env.get("YCLOUD_API_KEY") || "";
const YFROM = Deno.env.get("YCLOUD_FROM") || "";
const YCLOUD_SEND = "https://api.ycloud.com/v2/whatsapp/messages/sendDirectly";
const VENTANA_MS = 24 * 60 * 60 * 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const J = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

export const soloDigitos = (x: unknown) => String(x ?? "").replace(/\D/g, "").slice(0, 15);
// Los teléfonos de las fichas suelen ir sin prefijo: se comparan los 9 últimos.
export const clave9 = (x: unknown) => soloDigitos(x).slice(-9);

async function db(method: string, path: string, body?: unknown, prefer?: string) {
  const r = await fetch(U + path, {
    method,
    headers: { apikey: S, Authorization: `Bearer ${S}`, "Content-Type": "application/json", Accept: "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  let d: any = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(`DB ${r.status}: ${String(t).slice(0, 160)}`);
  return d;
}

async function authorize(req: Request): Promise<string | null> {
  const a = req.headers.get("Authorization") || "";
  if (!a.startsWith("Bearer ")) return null;
  const ur = await fetch(U + "/auth/v1/user", { headers: { apikey: K, Authorization: a } });
  if (!ur.ok) return null;
  const u = await ur.json();
  if (!u?.id) return null;
  const rows = await db("GET", `/rest/v1/usuarios_app?select=rol&auth_user_id=eq.${encodeURIComponent(String(u.id))}&activo=eq.true&limit=1`);
  return Array.isArray(rows) && rows[0]?.rol === "coordinador_jefe" ? String(u.id) : null;
}

type Msg = { id: string; telefono: string; nombre_perfil: string | null; direccion: "entrante" | "saliente"; origen: string; tipo: string; texto: string | null; estado: string | null; error: string | null; enviado_at: string };
type Nino = { id: string; nombre: string; seccion: string | null };

async function ninosPorTelefono(): Promise<Map<string, Nino[]>> {
  const rows = await db("GET", "/rest/v1/alumnos?select=id,nombre_completo,seccion_principal,telefono&activo=eq.true&limit=2000");
  const m = new Map<string, Nino[]>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = clave9(r.telefono);
    if (k.length !== 9) continue;
    const l = m.get(k) || [];
    l.push({ id: r.id, nombre: String(r.nombre_completo || ""), seccion: r.seccion_principal || null });
    m.set(k, l);
  }
  return m;
}

// Teléfono → nombre del entrenador (para la pestaña «Entrenadores»).
async function entrenadoresPorTelefono(): Promise<Map<string, string>> {
  const rows = await db("GET", "/rest/v1/entrenadores?select=nombre_completo,telefono&activo=eq.true&limit=1000");
  const m = new Map<string, string>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = clave9(r.telefono);
    if (k.length === 9) m.set(k, String(r.nombre_completo || ""));
  }
  return m;
}

// familia = el teléfono está en la ficha de algún niño · entrenador = en la de un entrenador.
export function tipoDeChat(telefono: string, ninos: Map<string, Nino[]>, entrenadores: Map<string, string>) {
  const k = clave9(telefono);
  if (entrenadores.has(k)) return { tipo: "entrenador" as const, entrenador: entrenadores.get(k) || null };
  if ((ninos.get(k) || []).length) return { tipo: "familia" as const, entrenador: null };
  return { tipo: "otro" as const, entrenador: null };
}

export function ventanaAbierta(msgs: Pick<Msg, "direccion" | "enviado_at">[], ahora = Date.now()) {
  const ult = msgs.filter((x) => x.direccion === "entrante").map((x) => Date.parse(x.enviado_at)).filter(Number.isFinite).sort((a, b) => b - a)[0];
  return ult ? { abierta: ahora - ult < VENTANA_MS, cierra_at: new Date(ult + VENTANA_MS).toISOString() } : { abierta: false, cierra_at: null };
}

type Ajuste = { telefono: string; tipo_manual: string | null; fijado: boolean; archivado_at: string | null; no_leido: boolean; nombre?: string | null };

const TIPOS = ["familia", "entrenador", "otro"];

// Aplica a un chat lo que Jose ha marcado a mano. Un chat archivado vuelve a la
// bandeja si la persona escribe después de archivarlo (como en WhatsApp).
export function conAjuste<T extends { tipo: string; ultimo?: Pick<Msg, "direccion" | "enviado_at"> }>(c: T, a: Ajuste | undefined) {
  const tipo_manual = a?.tipo_manual && TIPOS.includes(a.tipo_manual) ? a.tipo_manual : null;
  const archivadoMs = a?.archivado_at ? Date.parse(a.archivado_at) : NaN;
  const reaparece = c.ultimo ? c.ultimo.direccion === "entrante" && Date.parse(c.ultimo.enviado_at) > archivadoMs : false;
  return {
    ...c,
    tipo_auto: c.tipo,
    tipo: (tipo_manual || c.tipo) as T["tipo"],
    tipo_manual,
    fijado: Boolean(a?.fijado),
    archivado: Number.isFinite(archivadoMs) && !reaparece,
    no_leido: Boolean(a?.no_leido),
    nombre_guardado: a?.nombre ? String(a.nombre) : null,
  };
}

async function ajustesPorTelefono(): Promise<Map<string, Ajuste>> {
  const rows = await db("GET", "/rest/v1/whatsapp_chats_ajustes?select=telefono,tipo_manual,fijado,archivado_at,no_leido,nombre&limit=5000");
  return new Map((Array.isArray(rows) ? rows : []).map((r: Ajuste) => [r.telefono, r]));
}

// Agrupa los mensajes (más recientes primero) en conversaciones.
export function agruparChats(msgs: Msg[], leidos: Map<string, number>, ninos: Map<string, Nino[]>, entrenadores: Map<string, string> = new Map()) {
  const chats = new Map<string, any>();
  for (const x of msgs) {
    let c = chats.get(x.telefono);
    if (!c) {
      c = { telefono: x.telefono, nombre_perfil: null, ultimo: x, sin_leer: 0, ninos: ninos.get(clave9(x.telefono)) || [], ...tipoDeChat(x.telefono, ninos, entrenadores) };
      chats.set(x.telefono, c);
    }
    if (!c.nombre_perfil && x.nombre_perfil) c.nombre_perfil = x.nombre_perfil;
    // Los mensajes llegan del más reciente al más antiguo: si ya ha salido una
    // respuesta posterior (desde la app, desde el móvil o automática), lo de antes
    // está contestado y no cuenta como no leído. WhatsApp no avisa cuando Jose solo
    // lee un chat en el móvil sin contestar (22/12/2026).
    if (x.direccion === "saliente" && x.estado !== "failed") c.contestado = true;
    const leido = leidos.get(x.telefono) || 0;
    if (x.direccion === "entrante" && !c.contestado && Date.parse(x.enviado_at) > leido) c.sin_leer++;
  }
  // Si después de lo último de la familia ya contestó Mítico, no cuenta como pendiente.
  return [...chats.values()].map(({ contestado: _c, ...c }) => ({ ...c, pendiente: c.ultimo.direccion === "entrante" }));
}

async function chats() {
  const desde = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const [msgs, leidosRows, ninos, entrenadores, ajustes] = await Promise.all([
    db("GET", `/rest/v1/whatsapp_mensajes?select=id,telefono,nombre_perfil,direccion,origen,tipo,texto,estado,error,enviado_at&enviado_at=gte.${encodeURIComponent(desde)}&order=enviado_at.desc&limit=3000`),
    db("GET", "/rest/v1/whatsapp_chats_leidos?select=telefono,leido_at&limit=5000"),
    ninosPorTelefono(),
    entrenadoresPorTelefono(),
    ajustesPorTelefono(),
  ]);
  const leidos = new Map<string, number>((leidosRows || []).map((r: any) => [r.telefono, Date.parse(r.leido_at)]));
  const lista = agruparChats(msgs || [], leidos, ninos, entrenadores).slice(0, 300).map((c) => conAjuste(c, ajustes.get(c.telefono)));
  return J({ ok: true, chats: lista, configurado: Boolean(YKEY && YFROM), ajustes: true });
}

async function hilo(telefono: string, marcar = true) {
  const [msgs, ninos, entrenadores, ajustes] = await Promise.all([
    db("GET", `/rest/v1/whatsapp_mensajes?select=id,telefono,nombre_perfil,direccion,origen,tipo,texto,estado,error,enviado_at&telefono=eq.${telefono}&order=enviado_at.desc&limit=200`),
    ninosPorTelefono(),
    entrenadoresPorTelefono(),
    ajustesPorTelefono(),
  ]);
  const lista: Msg[] = (msgs || []).reverse();
  // marcar=false: la bandeja lo lee por detrás para preparar el borrador de Paco;
  // no cuenta como leído hasta que Jose abre el chat.
  if (marcar) await db("POST", "/rest/v1/whatsapp_chats_leidos?on_conflict=telefono", { telefono, leido_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
  const ajuste = ajustes.get(telefono);
  // Al abrirlo deja de estar marcado como no leído.
  if (marcar && ajuste?.no_leido) await db("PATCH", `/rest/v1/whatsapp_chats_ajustes?telefono=eq.${telefono}`, { no_leido: false, updated_at: new Date().toISOString() }, "return=minimal");
  const { tipo, tipo_manual, tipo_auto, entrenador, nombre_guardado } = conAjuste(tipoDeChat(telefono, ninos, entrenadores), ajuste);
  return J({ ok: true, telefono, mensajes: lista, ninos: ninos.get(clave9(telefono)) || [], tipo, tipo_manual, tipo_auto, entrenador, nombre_guardado, nombre_perfil: lista.map((m) => m.nombre_perfil).filter(Boolean).pop() || null, ventana: ventanaAbierta(lista), configurado: Boolean(YKEY && YFROM) });
}

// Solo cambia los campos que llegan. tipo null = volver a la pestaña automática.
export function filaAjuste(telefono: string, b: Record<string, unknown>, ahora = new Date().toISOString()) {
  const fila: Record<string, unknown> = { telefono, updated_at: ahora };
  if ("tipo" in b) {
    if (b.tipo !== null && !TIPOS.includes(String(b.tipo))) return null;
    fila.tipo_manual = b.tipo === null ? null : String(b.tipo);
  }
  if (typeof b.fijado === "boolean") fila.fijado = b.fijado;
  if (typeof b.archivado === "boolean") fila.archivado_at = b.archivado ? ahora : null;
  if (typeof b.no_leido === "boolean") fila.no_leido = b.no_leido;
  if ("nombre" in b) fila.nombre = String(b.nombre ?? "").trim().slice(0, 80) || null;
  return Object.keys(fila).length > 2 ? fila : null;
}

async function ajustar(telefono: string, b: Record<string, unknown>) {
  const fila = filaAjuste(telefono, b);
  if (!fila) return J({ ok: false, error: "No hay nada que cambiar." }, 400);
  await db("POST", "/rest/v1/whatsapp_chats_ajustes?on_conflict=telefono", fila, "resolution=merge-duplicates,return=minimal");
  return J({ ok: true });
}

const AUTO_CAMPOS = ["texto_enfermo", "texto_ausencia", "texto_tarde", "texto_gracias"] as const;

// Solo cambia lo que llega; los textos no pueden quedar vacíos.
export function cambiosAuto(b: Record<string, unknown>) {
  const fila: Record<string, unknown> = {};
  if (typeof b.activo === "boolean") fila.activo = b.activo;
  for (const c of AUTO_CAMPOS) {
    if (typeof b[c] === "string") {
      const t = String(b[c]).trim().slice(0, 600);
      if (!t) return null;
      fila[c] = t;
    }
  }
  return Object.keys(fila).length ? { ...fila, updated_at: new Date().toISOString() } : null;
}

async function auto(b: Record<string, unknown>) {
  if (b.guardar === true) {
    const fila = cambiosAuto(b);
    if (!fila) return J({ ok: false, error: "Los textos no pueden quedar vacíos." }, 400);
    await db("PATCH", "/rest/v1/whatsapp_auto_config?id=eq.1", fila, "return=minimal");
  }
  const rows = await db("GET", "/rest/v1/whatsapp_auto_config?select=activo,texto_enfermo,texto_ausencia,texto_tarde,texto_gracias,updated_at&id=eq.1");
  return J({ ok: true, auto: Array.isArray(rows) ? rows[0] || null : null });
}

async function enviar(telefono: string, texto: string, uid: string) {
  if (!YKEY || !YFROM) return J({ ok: false, error: "Falta configurar YCloud en el servidor." }, 503);
  const recientes: Msg[] = await db("GET", `/rest/v1/whatsapp_mensajes?select=direccion,enviado_at&telefono=eq.${telefono}&direccion=eq.entrante&order=enviado_at.desc&limit=1`);
  if (!ventanaAbierta(recientes || []).abierta) {
    return J({ ok: false, error: "Han pasado más de 24 horas desde el último mensaje de esta familia. WhatsApp no deja contestar desde aquí: escríbele desde el móvil." }, 409);
  }
  const r = await fetch(YCLOUD_SEND, {
    method: "POST",
    headers: { "X-API-Key": YKEY, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ from: YFROM, to: `+${telefono}`, type: "text", text: { body: texto } }),
  });
  const t = await r.text();
  let d: any = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = null; }
  if (!r.ok || d?.status === "failed") {
    console.error("mitico-whatsapp ycloud", r.status, String(t).slice(0, 300));
    return J({ ok: false, error: "WhatsApp no ha aceptado el mensaje. No se ha enviado." }, 502);
  }
  const fila = {
    ycloud_id: d?.id || null, wamid: d?.wamid || null, telefono, direccion: "saliente", origen: "app", tipo: "text",
    texto, estado: d?.status || "accepted", enviado_por: uid, enviado_at: new Date().toISOString(),
  };
  const guardado = await db("POST", "/rest/v1/whatsapp_mensajes", fila, "return=representation");
  return J({ ok: true, mensaje: Array.isArray(guardado) ? guardado[0] : fila });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!U || !K || !S) return J({ ok: false, error: "Servicio no disponible." }, 503);
  try {
    const uid = await authorize(req);
    if (!uid) return J({ ok: false, error: "Acceso restringido a coordinador_jefe." }, 403);
    if (req.method !== "POST") return J({ ok: false, error: "Método no permitido." }, 405);
    const b = await req.json().catch(() => ({}));
    const tel = soloDigitos(b.telefono);
    if (b.action === "chats") return await chats();
    if (b.action === "hilo") {
      if (tel.length < 9) return J({ ok: false, error: "Teléfono no válido." }, 400);
      return await hilo(tel, b.marcar !== false);
    }
    if (b.action === "auto") return await auto(b);
    if (b.action === "ajustar") {
      if (tel.length < 9) return J({ ok: false, error: "Teléfono no válido." }, 400);
      return await ajustar(tel, b);
    }
    if (b.action === "enviar") {
      const texto = String(b.texto || "").trim();
      if (tel.length < 9) return J({ ok: false, error: "Teléfono no válido." }, 400);
      if (!texto) return J({ ok: false, error: "El mensaje está vacío." }, 400);
      if (texto.length > 4000) return J({ ok: false, error: "El mensaje es demasiado largo." }, 400);
      return await enviar(tel, texto, uid);
    }
    return J({ ok: false, error: "Acción no válida." }, 400);
  } catch (e) {
    console.error("mitico-whatsapp", e);
    return J({ ok: false, error: "No he podido cargar WhatsApp ahora mismo." }, 500);
  }
});
