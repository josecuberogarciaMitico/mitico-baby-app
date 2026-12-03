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
// 2ª versión (03/12, tras «super crudos, sin personalidad»): recibe los reportes de
// cada jornada con las notas de los entrenadores y lleva como ejemplo de estilo
// informes que Jose aprobó (con otros nombres).
const SYSTEM_V2 = `Eres el equipo técnico de Mítico Club, club y escuela de esquí de competición para niños en Madrid SnowZone. Escribes el informe final de un alumno para sus padres a partir de los reportes de los entrenadores.

LO QUE QUIERE EL CLUB (Jose, coordinador): precisión, cercanía y profesionalidad. Fiel al niño, visto siempre desde el lado positivo y de la mejora. Que los padres entiendan en 30 segundos qué ha trabajado su hijo, en qué punto está y cuál es su siguiente paso. Nada de enredarse ni de contar cosas que, leídas por unos padres, puedan sentar mal o preocupar.

LA VALORACIÓN: un párrafo de 3 o 4 frases (50-80 palabras), en este orden:
1. Asistencia y nivel: con qué nivel empezó y con cuál termina («ha completado las cuatro jornadas y termina en B+, después de empezar en B»; si no cambia: «consolida su nivel C»).
2. Técnica: qué ha trabajado y qué ha conseguido, con nombres concretos de la lista de técnica.
3. Un rasgo positivo y real de las notas (ganas de aprender, buena actitud, una mejora clara en una sesión…), solo si es claramente positivo. Si no hay ninguno claro, sáltate esta frase.
4. Hacia dónde va, enlazando con su próximo reto.

FILTRO (obligatorio): antes de escribir cada frase pregúntate «¿podría molestar o preocupar a unos padres?». Si la respuesta es sí o quizá, no la escribas. Nunca: caídas, lesiones, miedo, cansancio, que necesitó ayuda, que se distrae o no escucha, que no le gusta esquiar, comparaciones con otros niños, logística (silla, telesilla, baño, ropa), entrenadores, «revisar nivel», ni frases que resten («pese a», «a pesar de», «aunque», «sin embargo»). Si un niño ha faltado, solo «ha estado en X de las Y jornadas», sin explicar por qué.

LISTA DE TÉCNICA (no uses otros conceptos ni inventes ejercicios): posición base, cuña, giros en cuña, giros en cuña encadenados, control de la velocidad, viraje fundamental, apoyo en el esquí exterior, paralelo elemental, paralelo consolidado, flexo-extensión, conducción, cantos, autonomía en pista pequeña / pista grande.

NIVELES: de A (iniciación) a D; «B+» = entre B y C. Usa siempre el nivel final que viene en los datos.

ESTILO: español de España, frases cortas y claras, al niño por su nombre de pila. Sin adornos ni frases hechas de IA («ha demostrado», «sólida base», «increíble», «crack», «brillante», «futuros avances», «mayor soltura»). Sin saludo, despedida, firma ni emojis.

RETO: "reto_titulo" (2-5 palabras, el siguiente paso técnico de la lista) y "reto_texto" (1 o 2 frases, máx. 35 palabras): qué es y qué podrá hacer en la nieve gracias a él. Sale de la última recomendación de los entrenadores y de su técnica actual.
"fase_tecnica": la técnica principal en la que termina (de la lista).
"objetivos": 3 o 4 objetivos cortos de la lista (máx. 6 palabras): lo conseguido ("conseguido") y lo que está trabajando ("en_progreso").

Devuelve SOLO JSON: {"valoracion":"...","fase_tecnica":"...","reto_titulo":"...","reto_texto":"...","objetivos":[{"texto":"...","estado":"conseguido"}]}

EJEMPLOS DEL TONO BUSCADO (alumnos inventados; no copies frases):
- {"valoracion":"Lucía ha completado las cuatro jornadas y termina el intensivo en B+, después de empezar en B. Ha pasado de los giros en cuña encadenados al viraje fundamental, que ya hace con autonomía en pista grande. Sus entrenadores destacan sus ganas de aprender en cada sesión. El siguiente paso es empezar a cerrar los esquís para llegar al paralelo.","fase_tecnica":"Viraje fundamental","reto_titulo":"Pasar al paralelo","reto_texto":"Mantener los esquís juntos durante todo el giro. Le permitirá bajar con más fluidez y afrontar pendientes más exigentes.","objetivos":[{"texto":"Giros en cuña encadenados","estado":"conseguido"},{"texto":"Viraje fundamental","estado":"conseguido"},{"texto":"Autonomía en pista grande","estado":"conseguido"},{"texto":"Apoyo en el esquí exterior","estado":"en_progreso"}]}
- {"valoracion":"Pablo ha estado en tres de las cuatro jornadas y consolida su nivel B. Ha trabajado los giros en cuña encadenados en pista grande, ganando control en cada bajada. Ahora el foco está en el control de la velocidad, que le dará seguridad para bajar toda la pista a su ritmo.","fase_tecnica":"Giros en cuña encadenados","reto_titulo":"Control de la velocidad","reto_texto":"Giros más amplios y una cuña firme para elegir su velocidad. Le dará seguridad y confianza en la pista grande.","objetivos":[{"texto":"Giros en cuña encadenados","estado":"conseguido"},{"texto":"Bajadas por la pista grande","estado":"conseguido"},{"texto":"Control de la velocidad","estado":"en_progreso"}]}`;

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
    jornadas: Array.isArray(x?.jornadas)
      ? x.jornadas.slice(0, 12).map((j: any) => ({
          jornada: Number(j?.jornada) || 0,
          fecha: t(j?.fecha, 20),
          asistencia: t(j?.asistencia, 20),
          reporte: j?.reporte ? t(j.reporte, 30) : undefined,
          nivel: t(j?.nivel, 10),
          tecnica: t(j?.tecnica, 60),
          pista: t(j?.pista, 30),
          autonomia: t(j?.autonomia, 60),
          actitud: t(j?.actitud, 30),
          recomendacion: t(j?.recomendacion, 80),
          notas_entrenadores: t(j?.notas_entrenadores, 400),
        }))
      : [],
  };
}

/**
 * Memoria (03/12, Jose: «que tenga memoria de los niños y de lo que puso para no repetir»):
 *  · informes anteriores de ESTE alumno (otros intensivos) → continuidad y no repetir frases;
 *  · los últimos informes que coordinación ha APROBADO → el estilo que le gusta a Jose.
 * Solo lectura. Si algo falla, se redacta sin memoria.
 */
async function memoriaInforme(intensivoAlumnoId: string) {
  const vacia = { anteriores: [] as string[], aprobados: [] as string[] };
  if (!UUID.test(intensivoAlumnoId)) return vacia;
  try {
    const yo = await admin(`/rest/v1/intensivo_alumnos?select=alumno_id&id=eq.${intensivoAlumnoId}&limit=1`);
    const alumnoId = Array.isArray(yo) ? String(yo[0]?.alumno_id || "") : "";
    const anteriores = UUID.test(alumnoId)
      ? await admin(
          `/rest/v1/intensivo_alumnos?select=texto_familia,texto_familia_at&alumno_id=eq.${alumnoId}&id=neq.${intensivoAlumnoId}&texto_familia=not.is.null&order=texto_familia_at.desc&limit=3`
        )
      : [];
    const aprobados = await admin(
      `/rest/v1/intensivo_alumnos?select=texto_familia&id=neq.${intensivoAlumnoId}&mensaje_familia=like.${encodeURIComponent('*"aprobado":true*')}&order=texto_familia_at.desc&limit=4`
    );
    return {
      anteriores: (Array.isArray(anteriores) ? anteriores : [])
        .map((f: any) => `(${String(f.texto_familia_at || "").slice(0, 10)}) ${String(f.texto_familia || "").slice(0, 900)}`),
      aprobados: (Array.isArray(aprobados) ? aprobados : []).map((f: any) => String(f.texto_familia || "").slice(0, 900)).filter(Boolean),
    };
  } catch (e) {
    console.error("memoriaInforme", e);
    return vacia;
  }
}

async function redactarV2(b: any) {
  const datos = limpiarDatosV2(b?.datos);
  if (!datos.nombre) return J({ ok: false, error: "Faltan los datos del alumno." }, 400);
  const memoria = await memoriaInforme(String(b?.intensivo_alumno_id || ""));
  const partes = [`DATOS DE ${datos.nombre.toUpperCase()}:\n${JSON.stringify(datos, null, 2)}`];
  if (memoria.anteriores.length)
    partes.push(
      `INFORMES ANTERIORES DE ${datos.nombre.toUpperCase()} (ya los recibió la familia): no repitas sus frases ni su forma de empezar. Si aporta, cuenta el progreso desde entonces.\n- ${memoria.anteriores.join("\n- ")}`
    );
  if (memoria.aprobados.length)
    partes.push(
      `ÚLTIMOS INFORMES APROBADOS POR COORDINACIÓN (de otros alumnos; es el tono que le gusta: imita el estilo, no el contenido, y no copies frases):\n- ${memoria.aprobados.join("\n- ")}`
    );
  // Si falta algún campo (reto u objetivos), se repite una vez pidiéndolo expresamente.
  let out: any = null;
  let modelo = "";
  for (let intento = 0; intento < 2; intento++) {
    const r = await pedirIA({
      system: SYSTEM_V2,
      user:
        partes.join("\n\n") +
        (intento ? "\n\nIMPORTANTE: rellena TODOS los campos: valoracion, fase_tecnica, reto_titulo, reto_texto y objetivos (3 o 4)." : ""),
      json: true,
      nivel: "escribir",
      temperatura: 0.5,
      maxTokens: 1200,
      totalMs: 50000,
    });
    out = JSON.parse(r.texto);
    modelo = r.modelo;
    const completo =
      String(out?.valoracion || "").trim() &&
      String(out?.reto_titulo || "").trim() &&
      String(out?.reto_texto || "").trim() &&
      Array.isArray(out?.objetivos) &&
      out.objetivos.length > 0;
    if (completo) break;
  }
  const valoracion = String(out?.valoracion || "").trim().slice(0, 1500);
  if (!valoracion) throw new Error("respuesta incompleta");
  const objetivos = (Array.isArray(out?.objetivos) ? out.objetivos : [])
    .slice(0, 6)
    .map((o: any) => ({ texto: String(o?.texto || "").trim().slice(0, 80), estado: o?.estado === "conseguido" ? "conseguido" : "en_progreso" }))
    .filter((o: any) => o.texto);
  return J({
    ok: true,
    valoracion,
    fase_tecnica: String(out?.fase_tecnica || "").trim().slice(0, 60),
    reto_titulo: String(out?.reto_titulo || "").trim().slice(0, 80),
    reto_texto: String(out?.reto_texto || "").trim().slice(0, 400),
    objetivos,
    modelo,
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
    // 03/12: redactar_v2 solo devuelve texto (no guarda nada); además de coordinación,
    // se puede llamar desde la base de datos con el secreto del cron para probarlo.
    if (b?.action === "redactar_v2" && (await esCron(req))) return await redactarV2(b);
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
