import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { pedirIA } from "./ia.ts";

// ---------------------------------------------------------------------------
// mitico-evaluacion-familia (10/11/2026)
// Evaluación del Intensivo para la familia. Solo coordinación.
//
//  action "redactar": la IA (misma cadena gratuita que Paco: Cloudflare →
//    Gemini) redacta el texto del informe y el mensaje de WhatsApp a partir
//    de los datos estructurados del niño. Se guardan en intensivo_alumnos.
//    Nunca recibe observaciones ni comentarios internos de los entrenadores.
//  action "redactar_v2" (03/12): para el informe nuevo con el diseño aprobado
//    (pantalla «Informes para familias»). Devuelve valoración, fase técnica y
//    próximo reto. NO guarda: coordinación lo revisa y lo guarda la app.
//  action "subir_pdf": guarda el PDF en el almacén privado
//    «evaluaciones-familia» y devuelve un enlace firmado (03/12: caduca en 30 días)
//    para mandarlo por WhatsApp.
//  02/12: además crea un enlace CORTO de la app (…/?informe=<codigo>), que es el
//    que va en el WhatsApp. action "abrir" (pública, sin sesión): dado el código,
//    devuelve un enlace firmado al PDF que dura 1 hora. La tabla
//    informes_familia_enlaces solo la usa esta función.
//  03/12: los PDF no se guardan para siempre. Al abrirse por primera vez caducan
//    a los 7 días; si nunca se abren, a los 30 días de enviarse. action "limpiar"
//    (solo el cron diario, con x-mitico-cron-secret) borra los caducados.
// No envía nada a nadie.
// ---------------------------------------------------------------------------

const U = Deno.env.get("SUPABASE_URL") || "";
const K = Deno.env.get("SUPABASE_ANON_KEY") || "";
const S = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const BUCKET = "evaluaciones-familia";
const CADUCA_S = 30 * 24 * 3600; // si la familia no lo abre (03/12: antes 180 días)
const TRAS_ABRIR_S = 7 * 24 * 3600; // desde la primera vez que lo abre
const APP_URL = (Deno.env.get("APP_PUBLIC_URL") || "https://mitico-baby-app.pages.dev").replace(/\/$/, "");
const CODIGO = /^[a-z0-9]{6,12}$/;
const LETRAS = "abcdefghjkmnpqrstuvwxyz23456789"; // sin 0/o, 1/l/i para que no se confundan

function codigoNuevo(n = 7) {
  const r = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(r, (x) => LETRAS[x % LETRAS.length]).join("");
}
const ROLES = new Set(["coordinador_jefe", "sub_coordinador", "administracion", "coordinador"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function admin(path: string, init: RequestInit = {}) {
  const r = await fetch(U + path, {
    ...init,
    headers: { apikey: S, Authorization: `Bearer ${S}`, Accept: "application/json", ...(init.headers || {}) },
  });
  const t = await r.text();
  let d: any = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(`DB ${r.status}: ${String(t).slice(0, 160)}`);
  return d;
}

async function autorizado(req: Request): Promise<boolean> {
  const a = req.headers.get("Authorization") || "";
  if (!a.startsWith("Bearer ")) return false;
  const ur = await fetch(U + "/auth/v1/user", { headers: { apikey: K, Authorization: a } });
  if (!ur.ok) return false;
  const u = await ur.json();
  if (!u?.id) return false;
  const rows = await admin(`/rest/v1/usuarios_app?select=rol&auth_user_id=eq.${encodeURIComponent(String(u.id))}&activo=eq.true&limit=1`);
  return Array.isArray(rows) && ROLES.has(String(rows[0]?.rol || ""));
}

const SYSTEM = `Eres Jose Cubero, coordinador de Mítico (escuela y club de esquí para niños en Madrid SnowZone). Escribes la evaluación final de un curso Intensivo para la familia de un alumno.

TONO: español de España, cercano y profesional, como una escuela de esquí de nivel. Técnico pero fácil de entender: nombra la habilidad y explica en palabras sencillas qué significa en la nieve. Hablas a la familia de "vosotros". Al niño, por su nombre de pila. Positivo y honesto: lo conseguido primero; lo que falta, como el siguiente reto, nunca como un fallo.

REGLAS (obligatorias):
1. Usa SOLO los DATOS que te dan. No inventes habilidades, anécdotas, días, entrenadores, precios ni fechas.
2. No pongas saludo ni despedida ni firma en "informe" (la app ya los pone). No menciones otros cursos, ni a Raquel, ni enlaces: la app los añade al final.
3. "informe": 2 o 3 párrafos cortos (70-130 palabras en total), sin emojis, sin listas, sin títulos. Cuenta cómo ha evolucionado (nivel de inicio → final si cambia), qué ha mejorado de verdad y cuál es el siguiente reto.
4. "whatsapp": mensaje corto para WhatsApp (3-5 líneas), empieza con "Hola" y el nombre del intensivo, resume lo principal en lenguaje cercano. Como mucho 2 emojis. Sin despedida (la app añade el cierre).
5. Devuelve SOLO un objeto JSON: {"informe": "...", "whatsapp": "..."}`;

function limpiarDatos(x: any) {
  const t = (v: unknown, n = 200) => String(v ?? "").slice(0, n);
  const lista = (v: unknown, n = 12) => (Array.isArray(v) ? v.slice(0, n).map((y) => t(y, 120)) : []);
  return {
    nombre: t(x?.nombre, 60),
    intensivo: t(x?.intensivo, 120),
    fechas: t(x?.fechas, 60),
    asistencia: t(x?.asistencia, 40),
    nivel_inicio: t(x?.nivelInicio, 20),
    nivel_final: t(x?.nivelFinal, 20),
    habilidades: Array.isArray(x?.habilidades)
      ? x.habilidades.slice(0, 16).map((h: any) => ({ habilidad: t(h?.nombre, 80), como_va: t(h?.estado, 40), que_es: t(h?.ayuda, 200) }))
      : [],
    actitud: t(x?.actitud, 80),
    autonomia: t(x?.autonomia, 80),
    proximos_objetivos: lista(x?.objetivos, 6),
  };
}

async function redactar(b: any) {
  const id = String(b?.intensivo_alumno_id || "");
  if (!UUID.test(id)) return J({ ok: false, error: "Falta el alumno del intensivo." }, 400);
  const datos = limpiarDatos(b?.informe);
  if (!datos.nombre) return J({ ok: false, error: "Faltan los datos del alumno." }, 400);

  const r = await pedirIA({
    system: SYSTEM,
    user: `DATOS:\n${JSON.stringify(datos, null, 2)}`,
    json: true,
    nivel: "pensar",
    temperatura: 0.5,
    maxTokens: 900,
    totalMs: 45000,
  });
  const out = JSON.parse(r.texto);
  const informe = String(out?.informe || "").trim().slice(0, 2500);
  const whatsapp = String(out?.whatsapp || "").trim().slice(0, 1200);
  if (!informe || !whatsapp) throw new Error("respuesta incompleta");

  await admin(`/rest/v1/intensivo_alumnos?id=eq.${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ texto_familia: informe, mensaje_familia: whatsapp, texto_familia_at: new Date().toISOString() }),
  });
  return J({ ok: true, texto_familia: informe, mensaje_familia: whatsapp, modelo: r.modelo });
}

// 03/12 (Jose): tono de club de competición, cercano pero técnico; nada de «flower power».
const SYSTEM_V2 = `Eres el equipo técnico de Mítico Club, club y escuela de esquí de competición para niños en Madrid SnowZone. Redactas el informe final de un alumno para su familia. Lo leerán familias y también otras escuelas: tiene que sonar a club serio.

TONO: español de España. Cercano pero técnico y profesional, sin exageraciones ni frases de relleno («¡increíble!», «es un sol», «ha brillado»). Nombra la técnica por su nombre (cuña, viraje fundamental, paralelo, apoyo en el esquí exterior, conducción, bastoneo…) y, si hace falta, explícala en pocas palabras. A la familia, de «vosotros» solo si hace falta; al niño, por su nombre de pila. Positivo y honesto: lo conseguido primero; lo que falta, como trabajo en curso, nunca como fallo. Si la asistencia es baja o el avance ha sido corto, dilo con tacto y en positivo, sin ocultarlo.

REGLAS (obligatorias):
1. Usa SOLO los DATOS. No inventes habilidades, anécdotas, sesiones, entrenadores, pistas, fechas ni niveles.
2. Nunca menciones entrenadores, comentarios internos, comportamiento ni incidencias.
3. No hagas diario por sesión («el primer día…, el segundo…»): resume la evolución del curso.
4. "valoracion": UN párrafo de 60 a 100 palabras, sin saludo, sin despedida, sin firma, sin emojis, sin listas. Qué ha trabajado, qué ha consolidado y en qué nivel termina.
5. "fase_tecnica": la fase técnica principal trabajada, 2 a 4 palabras (p. ej. «Viraje fundamental», «Paralelo básico»).
6. "reto_titulo": el siguiente paso técnico, 2 a 5 palabras, atractivo y concreto (p. ej. «Pasar al paralelo»).
7. "reto_texto": 1 o 2 frases (máx. 40 palabras): qué es ese paso y por qué le hará avanzar (qué podrá hacer en la nieve gracias a él). Sale de las habilidades «En progreso» o «Seguimos trabajándolo» y de los próximos objetivos.
8. No menciones otros cursos, precios, ni a nadie del club: la app añade eso.
9. Devuelve SOLO JSON: {"valoracion":"...","fase_tecnica":"...","reto_titulo":"...","reto_texto":"..."}`;

function limpiarDatosV2(x: any) {
  const t = (v: unknown, n = 200) => String(v ?? "").slice(0, n);
  const lista = (v: unknown, n = 12) => (Array.isArray(v) ? v.slice(0, n).map((y) => t(y, 120)) : []);
  return {
    nombre: t(x?.nombre, 60),
    modalidad: t(x?.modalidad, 120),
    periodo: t(x?.periodo, 120),
    asistencia: t(x?.asistencia, 40),
    nivel_inicio: t(x?.nivel_inicio, 20),
    nivel_final: t(x?.nivel_final, 20),
    habilidades: Array.isArray(x?.habilidades)
      ? x.habilidades.slice(0, 16).map((h: any) => ({ habilidad: t(h?.habilidad, 80), como_va: t(h?.como_va, 40), que_es: t(h?.que_es, 200) }))
      : [],
    actitud: t(x?.actitud, 80),
    autonomia: t(x?.autonomia, 80),
    proximos_objetivos: lista(x?.proximos_objetivos, 6),
  };
}

async function redactarV2(b: any) {
  const datos = limpiarDatosV2(b?.datos);
  if (!datos.nombre) return J({ ok: false, error: "Faltan los datos del alumno." }, 400);
  const r = await pedirIA({
    system: SYSTEM_V2,
    user: `DATOS:\n${JSON.stringify(datos, null, 2)}`,
    json: true,
    nivel: "pensar",
    temperatura: 0.5,
    maxTokens: 900,
    totalMs: 45000,
  });
  const out = JSON.parse(r.texto);
  const valoracion = String(out?.valoracion || "").trim().slice(0, 1500);
  if (!valoracion) throw new Error("respuesta incompleta");
  return J({
    ok: true,
    valoracion,
    fase_tecnica: String(out?.fase_tecnica || "").trim().slice(0, 60),
    reto_titulo: String(out?.reto_titulo || "").trim().slice(0, 80),
    reto_texto: String(out?.reto_texto || "").trim().slice(0, 400),
    modelo: r.modelo,
  });
}

async function subirPdf(b: any) {
  const id = String(b?.intensivo_alumno_id || "");
  if (!UUID.test(id)) return J({ ok: false, error: "Falta el alumno del intensivo." }, 400);
  const base64 = String(b?.pdf_base64 || "");
  if (!base64 || base64.length > 6_000_000) return J({ ok: false, error: "PDF no válido." }, 400);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return J({ ok: false, error: "PDF no válido." }, 400);

  const nombre = String(b?.nombre || "Evaluacion.pdf").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
  // Carpeta con un trozo aleatorio: la ruta no se puede adivinar.
  const ruta = `intensivo/${id}/${crypto.randomUUID().slice(0, 8)}-${nombre.endsWith(".pdf") ? nombre : `${nombre}.pdf`}`;
  await admin(`/storage/v1/object/${BUCKET}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf", "x-upsert": "true" },
    body: bytes,
  });
  const firmado = await admin(`/storage/v1/object/sign/${BUCKET}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: CADUCA_S }),
  });
  const rel = String(firmado?.signedURL || firmado?.signedUrl || "");
  if (!rel) throw new Error("sin enlace firmado");
  const larga = `${U}/storage/v1${rel.startsWith("/") ? rel : `/${rel}`}`;

  // Enlace corto de la app (02/12). Si el código ya existe (rarísimo), se prueba otro.
  let codigo = "";
  for (let i = 0; i < 4 && !codigo; i++) {
    const c = codigoNuevo();
    try {
      await admin(`/rest/v1/informes_familia_enlaces`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ codigo: c, ruta, intensivo_alumno_id: id, expira_at: new Date(Date.now() + CADUCA_S * 1000).toISOString() }),
      });
      codigo = c;
    } catch (e) {
      if (!String((e as Error)?.message || "").includes("409")) throw e;
    }
  }
  if (!codigo) throw new Error("sin código corto");
  return J({ ok: true, url: `${APP_URL}/?informe=${codigo}`, url_larga: larga, caduca_dias: 30 });
}

async function abrir(b: any) {
  const codigo = String(b?.codigo || "").trim().toLowerCase();
  if (!CODIGO.test(codigo)) return J({ ok: false, error: "Enlace no válido." }, 400);
  const filas = await admin(
    `/rest/v1/informes_familia_enlaces?select=ruta,abierto_at,expira_at&codigo=eq.${codigo}&expira_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`
  );
  const fila = Array.isArray(filas) ? filas[0] : null;
  const ruta = String(fila?.ruta || "");
  if (!ruta) return J({ ok: false, error: "Este informe ya no está disponible." }, 404);
  if (!fila.abierto_at) {
    // Primera vez que la familia lo abre: se borrará 7 días después (o antes si ya tocaba).
    const ahora = Date.now();
    const expira = Math.min(new Date(fila.expira_at).getTime(), ahora + TRAS_ABRIR_S * 1000);
    await admin(`/rest/v1/informes_familia_enlaces?codigo=eq.${codigo}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ abierto_at: new Date(ahora).toISOString(), expira_at: new Date(expira).toISOString() }),
    }).catch(() => {});
  }
  const firmado = await admin(`/storage/v1/object/sign/${BUCKET}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  const rel = String(firmado?.signedURL || firmado?.signedUrl || "");
  if (!rel) throw new Error("sin enlace firmado");
  return J({ ok: true, url: `${U}/storage/v1${rel.startsWith("/") ? rel : `/${rel}`}` });
}

async function esCron(req: Request) {
  const secreto = req.headers.get("x-mitico-cron-secret") || "";
  if (!secreto) return false;
  const filas = await admin(`/rest/v1/push_internal_config_app?select=valor&clave=eq.report_reminder_cron_secret&limit=1`);
  const valor = Array.isArray(filas) ? String(filas[0]?.valor || "") : "";
  return Boolean(valor) && valor === secreto;
}

/** Borra del almacén los PDF caducados (y sus enlaces) y los antiguos sin enlace de más de 30 días. */
async function limpiar() {
  const caducados = await admin(
    `/rest/v1/informes_familia_enlaces?select=codigo,ruta&expira_at=lt.${encodeURIComponent(new Date().toISOString())}&limit=200`
  );
  const huerfanos = await admin(`/rest/v1/rpc/informes_familia_pdf_huerfanos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_limite: 200 }),
  });
  const rutas = [
    ...new Set([
      ...(Array.isArray(caducados) ? caducados.map((f: any) => String(f.ruta || "")) : []),
      ...(Array.isArray(huerfanos) ? huerfanos.map((f: any) => String(f.ruta || "")) : []),
    ].filter(Boolean)),
  ];
  if (rutas.length) {
    await admin(`/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: rutas }),
    });
  }
  const codigos = Array.isArray(caducados) ? caducados.map((f: any) => String(f.codigo)).filter((c: string) => CODIGO.test(c)) : [];
  if (codigos.length) {
    await admin(`/rest/v1/informes_familia_enlaces?codigo=in.(${codigos.join(",")})`, {
      method: "DELETE",
      headers: { Prefer: "return=minimal" },
    });
  }
  return J({ ok: true, borrados: rutas.length });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return J({ ok: false, error: "Método no permitido." }, 405);
  if (!U || !K || !S) return J({ ok: false, error: "Servicio no disponible." }, 503);
  try {
    const b = await req.json().catch(() => ({}));
    // Pública: la familia abre su informe con el enlace corto (sin sesión).
    if (b?.action === "abrir") return await abrir(b);
    // Cron diario (03/12): borra los PDF caducados.
    if (b?.action === "limpiar") return (await esCron(req)) ? await limpiar() : J({ ok: false, error: "No autorizado." }, 403);
    if (!(await autorizado(req))) return J({ ok: false, error: "Solo coordinación." }, 403);
    if (b?.action === "redactar") return await redactar(b);
    if (b?.action === "redactar_v2") return await redactarV2(b);
    if (b?.action === "subir_pdf") return await subirPdf(b);
    return J({ ok: false, error: "Acción no reconocida." }, 400);
  } catch (e) {
    console.error("mitico-evaluacion-familia", e);
    return J({ ok: false, error: "No se ha podido completar ahora mismo. Inténtalo de nuevo en un momento." }, 500);
  }
});
