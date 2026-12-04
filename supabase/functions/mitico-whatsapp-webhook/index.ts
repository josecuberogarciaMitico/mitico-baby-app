import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// ---------------------------------------------------------------------------
// mitico-whatsapp-webhook  (solo recibe; no envía nada a nadie)
// YCloud llama aquí con cada novedad del WhatsApp Business de la empresa:
//   · whatsapp.inbound_message.received  → mensaje de una familia
//   · whatsapp.smb.message.echoes        → Jose contesta desde el móvil
//   · whatsapp.message.updated           → estado de un mensaje enviado
// Se comprueba la firma YCloud-Signature (HMAC-SHA256 con el secreto del
// endpoint) y se guarda en public.whatsapp_mensajes. Se despliega SIN
// verificación de JWT (YCloud no tiene sesión): la firma es la protección.
// Secretos: YCLOUD_WEBHOOK_SECRET.
// ---------------------------------------------------------------------------

const U = Deno.env.get("SUPABASE_URL") || "";
const S = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const SECRETO = Deno.env.get("YCLOUD_WEBHOOK_SECRET") || "";
const TOLERANCIA_S = 10 * 60;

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
    headers: { apikey: S, Authorization: `Bearer ${S}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // 409 = ya estaba guardado (reintento de YCloud): no es un error.
  if (!r.ok && r.status !== 409) throw new Error(`DB ${r.status}: ${(await r.text()).slice(0, 160)}`);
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
      await db("POST", "/rest/v1/whatsapp_mensajes?on_conflict=ycloud_id", x.fila, "resolution=ignore-duplicates,return=minimal");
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
