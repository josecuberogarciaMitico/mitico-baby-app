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
//  03/12 (2): informes de TEMPORADA (Ocio: Navidad y final; Baby: solo si la
//    familia lo pide). action "redactar_temporada" (no guarda; con memoria del
//    informe de Navidad y de intensivos anteriores) y "subir_pdf_temporada"
//    (el PDF se guarda hasta que acaba la temporada; abrirlo no lo acorta).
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
    origen: "mitico-evaluacion-familia",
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

LA VALORACIÓN: un párrafo de 3 o 4 frases (55-90 palabras). Tiene que contar:
- su nivel (con cuál empezó y con cuál termina, o que consolida el suyo);
- 2 o 3 cosas técnicas concretas que ha trabajado o conseguido, sacadas de "habilidades_valoradas" y "notas_por_habilidad". Cada niño es distinto: cuenta lo suyo, con lo que escribieron sus entrenadores, no una frase genérica de su nivel;
- hacia dónde va, enlazando con su próximo reto.
Si ha faltado a alguna jornada, dilo con naturalidad («ha estado en tres de las cuatro jornadas»); si ha venido a todas, no hace falta decirlo.

TÉCNICO, PROFESIONAL Y HUMANO (09/12, Jose: «muy poco humanas, se repiten como un robot»):
- Escribe como el entrenador que ha pasado esos días con el niño y se lo cuenta a sus padres al recogerlo: con criterio técnico, pero con calidez y cosas vistas en la nieve, no como una ficha.
- Incluye al menos un detalle concreto y real de SU semana sacado de las notas. Solo puede salir de lo que escribieron sus entrenadores (10/12: no metas el estado de la nieve, el hielo ni el terreno si sus notas no lo dicen). Ese detalle es lo que hace que los padres reconozcan a su hijo.
- CÓMO EMPEZAR (09/12): la primera frase cuenta algo de la nieve: un momento de su semana, algo que ya hace o un cambio que se ha visto. NO empieces por el nivel ni por la asistencia; el nivel va después, dentro del texto.
- PROHIBIDAS estas fórmulas repetidas: «ha completado las cuatro jornadas», «sus entrenadores destacan», «su actitud ha sido muy buena», «muy buena actitud en las sesiones», «el siguiente paso es», «ahora toca», «ahora el foco está en». Di lo mismo con palabras propias de cada niño.
- La actitud solo si las notas dicen algo concreto (cómo escucha la corrección, cómo lo intenta en un ejercicio difícil…). «Muy buena» a secas es el valor por defecto de casi todos: no es un dato, no lo uses.

FILTRO (obligatorio): antes de escribir cada frase pregúntate «¿podría molestar o preocupar a unos padres?». Si la respuesta es sí o quizá, no la escribas. Nunca: caídas, lesiones, miedo, cansancio, que necesitó ayuda, que se distrae o no escucha, que no le gusta esquiar, comparaciones con otros niños, logística (silla, telesilla, baño, ropa), entrenadores, «revisar nivel», ni frases que resten («pese a», «a pesar de», «aunque», «sin embargo»). Si un niño ha faltado, solo «ha estado en X de las Y jornadas», sin explicar por qué.

HABILIDADES Y NOTAS (09/12): en cada jornada vienen "habilidades_valoradas" (Consolidado = lo consigue; En desarrollo / Correcto = lo está trabajando; Necesita mejorar = foco), "notas_por_habilidad" (lo que escribió el entrenador de cada habilidad), "lo_que_mas_mejoro" y "prioridades_siguiente_sesion". Son la fuente principal: úsalas para la valoración, los objetivos y el reto. Las notas son internas y a veces son correcciones («le cuesta…»): nunca cuentes lo que no le sale; conviértelo en lo siguiente que está trabajando. No cites las notas literalmente.

VOCABULARIO TÉCNICO (09/12, Jose: «habla como una escuela española de esquí»): usa la terminología de la enseñanza del esquí en España (escuelas y técnicos deportivos), la que un profesor de esquí usaría con unos padres, y nunca traducciones raras ni coloquialismos.
- Progresión: posición fundamental, cuña, viraje en cuña, virajes en cuña enlazados, viraje fundamental, paralelo elemental, paralelo, giro corto, giro largo, conducción.
- Elementos técnicos: paralelismo, apoyo en el esquí exterior, canteo, cambio de cantos, angulación, inclinación, flexión-extensión, ritmo, trayectoria, derrapaje, conducción del viraje, posición centrada, uso del bastón, adaptación al terreno y a la velocidad.
- Di «viraje» (o «giro») y «enlazar virajes»; «canto», no «borde»; «apoyo en el esquí exterior», no «pie exterior».
- PROHIBIDO: expresiones inventadas o poco profesionales («agarrar el canto», «morder la nieve», «tumbarse», «inclinar las piernas», «cerrar los esquís»), anglicismos («carving», «skidding») y nombres de ejercicios concretos que vengan en las notas (por ejemplo «virajes en J» o «levantar el esquí interior»): cuenta la habilidad que trabajan, no el ejercicio.
- Si un término es muy técnico, explícalo con una frase sencilla de profesor, con tus propias palabras y pensando en este niño (no uses siempre la misma explicación).

NIVELES: de A (iniciación) a D+; «B+» = entre B y C. Usa siempre el nivel final que viene en los datos: es el que ve la familia, nunca escribas otro como su nivel actual. Si en un informe anterior tenía otro nivel, cuéntalo como progreso, nunca lo contradigas.

ESTILO: español de España, frases claras y con ritmo variado, al niño por su nombre de pila. Sin adornos ni frases hechas de IA («ha demostrado», «sólida base», «increíble», «crack», «brillante», «futuros avances», «mayor soltura»). Sin saludo, despedida, firma ni emojis.

HERMANOS: si llegan "INFORMES DE SUS HERMANOS", la familia los va a leer juntos. Cada informe tiene que sonar a un niño distinto: otra forma de empezar, otra estructura, otras palabras y otros detalles. No repitas ninguna frase ni expresión de los de sus hermanos, aunque estén en el mismo nivel y trabajen lo mismo.

RETO: "reto_titulo" (2-5 palabras, el siguiente paso técnico) y "reto_texto" (1 o 2 frases, máx. 35 palabras): qué es y qué podrá hacer en la nieve gracias a él. Sale de lo que los entrenadores señalan como siguiente paso, por este orden: lo que la última nota dice que es «el siguiente paso», las "prioridades_siguiente_sesion", las habilidades que siguen En desarrollo y la recomendación. NUNCA pongas como reto una habilidad que en la última jornada está Consolidada (por ejemplo, el apoyo en el esquí exterior si ya lo tiene consolidado). Si todo está consolidado, el reto es llevar lo que mejor hace a más exigencia (más velocidad, giro corto conducido, terreno variado), según lo que digan sus notas.
"fase_tecnica": la técnica principal en la que termina, en 2-4 palabras (va en un recuadro pequeño del PDF).
"preguntale" (11/12, Jose): una frase corta (máx. 22 palabras) que completa «Pregúntale a {nombre}: …». Es algo que los padres pueden preguntarle a su hijo en casa sobre lo que ha aprendido, para que lo explique o lo enseñe con sus palabras: sale de lo que ya consigue o de su reto, con lenguaje sencillo y sin tecnicismos raros. Empieza en minúscula con «que te…» (por ejemplo «que te explique…» o «que te enseñe…») y no repitas el título del reto.
"objetivos": 3 o 4 objetivos cortos (máx. 6 palabras) sacados de sus "habilidades_valoradas": lo conseguido ("conseguido") y lo que está trabajando ("en_progreso"), según cómo está en la última jornada. Que sean de su nivel, no habilidades de base que ya superó.

Devuelve SOLO JSON: {"valoracion":"...","fase_tecnica":"...","reto_titulo":"...","reto_texto":"...","preguntale":"...","objetivos":[{"texto":"...","estado":"conseguido"}]}

SIN EJEMPLOS A PROPÓSITO (09/12, 10/12): no hay textos ni frases de muestra para que no copies nada. Cada informe tiene que salir de los datos de ese niño y sonar escrito solo para él: si una frase valdría igual para otro niño de su nivel, cámbiala por algo suyo.`;

/** {clave: texto} con como mucho n entradas y textos cortados (09/12). */
function mapaCorto(v: unknown, n: number, largo: number): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>)
      .slice(0, n)
      .map(([k, x]) => [String(k).slice(0, 60), String(x ?? "").slice(0, largo)])
      .filter(([, x]) => x)
  );
}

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
          // 09/12: habilidades valoradas y notas por habilidad (antes no llegaban).
          habilidades_valoradas: mapaCorto(j?.habilidades_valoradas, 14, 30),
          notas_por_habilidad: mapaCorto(j?.notas_por_habilidad, 14, 300),
          lo_que_mas_mejoro: lista(j?.lo_que_mas_mejoro, 8),
          prioridades_siguiente_sesion: lista(j?.prioridades_siguiente_sesion, 4),
        }))
      : [],
  };
}

/**
 * Hermanos (09/12, Jose: «que no se repitan las cosas como un robot en hermanos»). No hay tabla de
 * familias: son hermanos los alumnos con el mismo teléfono o con los mismos dos últimos apellidos.
 * Devuelve sus informes recientes (intensivo y temporada) para que la IA no los repita.
 * Solo lectura; si algo falla, lista vacía.
 */
async function informesHermanos(alumnoId: string): Promise<string[]> {
  try {
    const yo = await admin(`/rest/v1/alumnos?select=nombre_completo,telefono&id=eq.${alumnoId}&limit=1`);
    const nombre = String(yo?.[0]?.nombre_completo || "").replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/);
    const telefono = String(yo?.[0]?.telefono || "").replace(/["(),]/g, "").trim();
    const filtros: string[] = [];
    if (nombre.length >= 3) filtros.push(`nombre_completo.ilike."*${nombre.slice(-2).join(" ")}"`);
    if (telefono.replace(/\D/g, "").length >= 9) filtros.push(`telefono.eq."${telefono}"`);
    if (!filtros.length) return [];
    const hermanos = await admin(
      `/rest/v1/alumnos?select=id,nombre_completo&id=neq.${alumnoId}&or=${encodeURIComponent(`(${filtros.join(",")})`)}&limit=6`
    );
    const pila = new Map<string, string>(
      (Array.isArray(hermanos) ? hermanos : [])
        .filter((h: any) => UUID.test(String(h?.id || "")))
        .map((h: any) => [String(h.id), String(h.nombre_completo || "").split(/\s+/)[0]])
    );
    if (!pila.size) return [];
    const ids = [...pila.keys()].join(",");
    const desde = encodeURIComponent(new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString());
    const intensivos = await admin(
      `/rest/v1/intensivo_alumnos?select=alumno_id,texto_familia&alumno_id=in.(${ids})&texto_familia=not.is.null&texto_familia_at=gt.${desde}&order=texto_familia_at.desc&limit=6`
    );
    const temporada = await admin(
      `/rest/v1/informes_familia_temporada?select=alumno_id,texto&alumno_id=in.(${ids})&texto=not.is.null&updated_at=gt.${desde}&order=updated_at.desc&limit=6`
    );
    return [
      ...(Array.isArray(intensivos) ? intensivos : []).map((f: any) => [f.alumno_id, f.texto_familia]),
      ...(Array.isArray(temporada) ? temporada : []).map((f: any) => [f.alumno_id, f.texto]),
    ]
      .filter(([, t]) => String(t || "").trim())
      .slice(0, 6)
      .map(([id, t]) => `(${pila.get(String(id)) || "hermano"}) ${String(t).slice(0, 900)}`);
  } catch (e) {
    console.error("informesHermanos", e);
    return [];
  }
}

/**
 * Seguimiento (26/12, Jose: «una biblioteca de los informes que se han mandado y que la IA tenga en
 * cuenta todo lo que se ha dicho, que no se repita y tenga una evolución lógica; que se vea que hay un
 * seguimiento real del alumno»). Todos los informes APROBADOS de este alumno (Ocio/Baby de cualquier
 * temporada e intensivos), del más antiguo al más reciente, con el reto y los objetivos que se le
 * marcaron. Solo lectura; si algo falla, lista vacía (se redacta como antes).
 */
type Excluir = { temporadaId?: string; tipo?: string; intensivoAlumnoId?: string };
function jsonSeguro(v: unknown): any {
  if (v && typeof v === "object") return v;
  try { return JSON.parse(String(v || "")); } catch { return {}; }
}
function lineaSeguimiento(cuando: string, que: string, texto: unknown, mensaje: unknown): string {
  const m = jsonSeguro(mensaje);
  const reto = [String(m?.reto?.titulo || "").trim(), String(m?.reto?.texto || "").trim()].filter(Boolean).join(": ");
  const objetivos = Object.entries(m?.objetivos && typeof m.objetivos === "object" ? m.objetivos : {})
    .map(([k, v]) => `${k} (${v === "conseguido" ? "conseguido" : "en progreso"})`)
    .slice(0, 6);
  const lista = !objetivos.length && Array.isArray(m?.objetivos_lista)
    ? m.objetivos_lista.map((o: any) => `${String(o?.texto || "").trim()} (${o?.estado === "conseguido" ? "conseguido" : "en progreso"})`).filter((x: string) => !x.startsWith(" ")).slice(0, 6)
    : [];
  return [
    `[${cuando} · ${que}]`,
    `Texto: ${String(texto || "").replace(/\s+/g, " ").trim().slice(0, 1100)}`,
    reto ? `Reto que se le marcó: ${reto.slice(0, 300)}` : "",
    objetivos.length || lista.length ? `Objetivos de entonces: ${(objetivos.length ? objetivos : lista).join("; ")}` : "",
  ].filter(Boolean).join("\n  ");
}
/**
 * Resumen de temporadas anteriores (Jose, 26/12: «al final de temporada guarda un resumen para cargar en
 * la siguiente y mantener esa continuidad, sobre todo de Ocio»). Lo guarda el cierre de temporada en
 * resumen_temporada_alumno. Si la tabla aún no existe o falla, lista vacía.
 */
const CURSO: Record<string, string> = { OCIO: "Mítico Ocio", BABY: "Mítico Baby", INTENSIVOS: "intensivos" };
const habilidad = (k: unknown) => String(k || "").replace(/_/g, " ").trim();
async function resumenesTemporadas(alumnoId: string): Promise<string[]> {
  const filas = await admin(
    `/rest/v1/resumen_temporada_alumno?select=modalidad,resumen,created_at,temporadas(nombre)&alumno_id=eq.${alumnoId}&order=created_at.desc&limit=4`
  ).catch(() => []);
  return (Array.isArray(filas) ? filas : []).reverse().map((f: any) => {
    const r = f?.resumen && typeof f.resumen === "object" ? f.resumen : {};
    const temporada = String(f?.temporadas?.nombre || "").trim();
    const reto = [String(r?.ultimo_reto?.titulo || "").trim(), String(r?.ultimo_reto?.texto || "").trim()].filter(Boolean).join(": ");
    const conseguidas = (Array.isArray(r.conseguidas) ? r.conseguidas : []).map(habilidad).filter(Boolean).slice(0, 12);
    const enProgreso = (Array.isArray(r.en_progreso) ? r.en_progreso : [])
      .map((h: any) => `${habilidad(h?.habilidad)}${h?.nota ? ` (nota: ${String(h.nota).replace(/\s+/g, " ").slice(0, 160)})` : ""}`)
      .filter((x: string) => x.trim())
      .slice(0, 8);
    return [
      `[Temporada anterior${temporada ? ` ${temporada}` : ""} · resumen de ${CURSO[f.modalidad] || "su curso"}]`,
      r.nivel_inicio || r.nivel_final ? `Nivel: empezó en ${r.nivel_inicio || "?"} y terminó en ${r.nivel_final || "?"}` : "",
      conseguidas.length ? `Consiguió: ${conseguidas.join(", ")}` : "",
      enProgreso.length ? `Quedó en progreso: ${enProgreso.join("; ")}` : "",
      reto ? `Último reto que recibió la familia: ${reto.slice(0, 300)}` : "",
    ].filter(Boolean).join("\n  ");
  });
}
async function historialInformes(alumnoId: string, excluir: Excluir): Promise<string[]> {
  if (!UUID.test(alumnoId)) return [];
  try {
    // 26/12: primero lo que de verdad se envió (texto exacto); si un informe no tiene copia del
    // envío (anteriores al archivo), su texto aprobado.
    const enviados = await admin(
      `/rest/v1/informes_familia_enviados?select=origen,informe_temporada_id,intensivo_alumno_id,titulo,enviado_at,texto,informe&alumno_id=eq.${alumnoId}&texto=not.is.null&order=enviado_at.asc&limit=30`
    );
    const temporadas = await admin(
      `/rest/v1/informes_familia_temporada?select=id,temporada_id,modalidad,tipo,texto,mensaje,updated_at,temporadas(nombre)&alumno_id=eq.${alumnoId}&aprobado=eq.true&texto=not.is.null&order=updated_at.asc&limit=12`
    );
    const intensivos = await admin(
      `/rest/v1/intensivo_alumnos?select=id,texto_familia,mensaje_familia,texto_familia_at,intensivos(nombre)&alumno_id=eq.${alumnoId}&texto_familia=not.is.null&mensaje_familia=like.${encodeURIComponent('*"aprobado":true*')}&order=texto_familia_at.asc&limit=12`
    );
    const TIPO: Record<string, string> = { NAVIDAD: "informe de Navidad", FINAL: "informe de final de temporada", PUNTUAL: "informe puntual" };
    const temp = new Map<string, any>((Array.isArray(temporadas) ? temporadas : []).map((f: any) => [String(f.id), f]));
    const inten = new Map<string, any>((Array.isArray(intensivos) ? intensivos : []).map((f: any) => [String(f.id), f]));
    const esteInforme = (tId?: string | null, iId?: string | null) => {
      if (iId && excluir.intensivoAlumnoId && iId === excluir.intensivoAlumnoId) return true;
      const t = tId ? temp.get(tId) : null;
      return Boolean(t && excluir.temporadaId && t.temporada_id === excluir.temporadaId && t.tipo === excluir.tipo);
    };
    // Un envío por informe: el último (si se reenvió, el más reciente es el que vale).
    const ultimoEnvio = new Map<string, any>();
    (Array.isArray(enviados) ? enviados : []).forEach((v: any) => {
      const clave = v.informe_temporada_id || v.intensivo_alumno_id || `${v.titulo}-${v.enviado_at}`;
      ultimoEnvio.set(String(clave), v);
    });
    const filas: { fecha: string; linea: string }[] = [];
    ultimoEnvio.forEach((v) => {
      if (esteInforme(v.informe_temporada_id, v.intensivo_alumno_id)) return;
      const fecha = String(v.enviado_at || "").slice(0, 10);
      // El reto y los objetivos, de la foto del PDF enviado o, si no la hay, del informe guardado.
      const foto = v.informe && typeof v.informe === "object" ? v.informe : null;
      const guardado = v.informe_temporada_id ? temp.get(v.informe_temporada_id)?.mensaje : inten.get(v.intensivo_alumno_id)?.mensaje_familia;
      const mensaje = foto ? { reto: foto.reto, objetivos_lista: foto.objetivos } : guardado;
      filas.push({ fecha, linea: lineaSeguimiento(fecha, `${v.titulo} (enviado a la familia)`, v.texto, mensaje) });
      if (v.informe_temporada_id) temp.delete(v.informe_temporada_id);
      if (v.intensivo_alumno_id) inten.delete(v.intensivo_alumno_id);
    });
    temp.forEach((f) => {
      if (esteInforme(f.id, null)) return;
      const fecha = String(f.updated_at || "").slice(0, 10);
      const curso = f.modalidad === "BABY" ? "Mítico Baby" : "Mítico Ocio";
      const temporada = String(f?.temporadas?.nombre || "").trim();
      filas.push({ fecha, linea: lineaSeguimiento(fecha, `${curso}, ${TIPO[f.tipo] || "informe"}${temporada ? ` ${temporada}` : ""}`, f.texto, f.mensaje) });
    });
    inten.forEach((f) => {
      if (esteInforme(null, f.id)) return;
      const fecha = String(f.texto_familia_at || "").slice(0, 10);
      const nombre = String(f?.intensivos?.nombre || "").trim();
      filas.push({ fecha, linea: lineaSeguimiento(fecha, `informe de intensivo${nombre ? ` «${nombre}»` : ""}`, f.texto_familia, f.mensaje_familia) });
    });
    // Resumen de las temporadas anteriores (se guarda al cerrar cada temporada): va siempre primero.
    const resumenes = await resumenesTemporadas(alumnoId);
    return [...resumenes, ...filas.sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-6).map((f) => f.linea)];
  } catch (e) {
    console.error("historialInformes", e);
    return [];
  }
}

const INSTRUCCIONES_SEGUIMIENTO = `Este informe es la continuación de los anteriores: la familia tiene que notar que hay un seguimiento real de su hijo.
- Parte de donde lo dejó el último informe. Retoma con naturalidad el reto que se le marcó entonces y di cómo ha ido: si ahora aparece en "habilidades_conseguidas" o los datos lo muestran, cuéntalo como un logro; si sigue en progreso, como lo que se sigue afinando (nunca como un fracaso).
- La evolución tiene que ser lógica y coherente con lo ya dicho: no contradigas el nivel ni lo que se contó, salvo para explicar el progreso desde entonces.
- No repitas frases, ideas, ejemplos ni la forma de empezar de esos informes, y no vuelvas a explicar lo que ya se explicó.
- El nuevo reto es el siguiente paso lógico, no el mismo reto con otras palabras. Si el anterior sigue claramente en progreso, da un paso concreto dentro de él.
- Si es el informe de FINAL de temporada, cierra el curso: el recorrido desde el primer informe hasta hoy y lo que conviene trabajar la próxima temporada.
- Si hay un «resumen de temporada anterior», es de dónde viene: en el primer informe de la temporada nueva, enlaza con cómo la terminó (nivel, lo que consiguió y su último reto), sin repetirlo entero.`;

/**
 * Memoria (03/12, Jose: «que tenga memoria de los niños y de lo que puso para no repetir»):
 *  · informes anteriores de ESTE alumno (otros intensivos) → continuidad y no repetir frases;
 *  · los últimos informes que coordinación ha APROBADO → el estilo que le gusta a Jose.
 * Solo lectura. Si algo falla, se redacta sin memoria.
 */
async function memoriaInforme(intensivoAlumnoId: string) {
  const vacia = { anteriores: [] as string[], aprobados: [] as string[], hermanos: [] as string[] };
  if (!UUID.test(intensivoAlumnoId)) return vacia;
  try {
    const yo = await admin(`/rest/v1/intensivo_alumnos?select=alumno_id&id=eq.${intensivoAlumnoId}&limit=1`);
    const alumnoId = Array.isArray(yo) ? String(yo[0]?.alumno_id || "") : "";
    // 26/12: el seguimiento completo (Ocio, Baby e intensivos aprobados), no solo otros intensivos.
    const anteriores = await historialInformes(alumnoId, { intensivoAlumnoId });
    const aprobados = await admin(
      `/rest/v1/intensivo_alumnos?select=texto_familia&id=neq.${intensivoAlumnoId}&mensaje_familia=like.${encodeURIComponent('*"aprobado":true*')}&order=texto_familia_at.desc&limit=4`
    );
    return {
      anteriores,
      aprobados: (Array.isArray(aprobados) ? aprobados : []).map((f: any) => String(f.texto_familia || "").slice(0, 900)).filter(Boolean),
      hermanos: UUID.test(alumnoId) ? await informesHermanos(alumnoId) : [],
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
      `SEGUIMIENTO DE ${datos.nombre.toUpperCase()}: informes que ya recibió la familia, del más antiguo al más reciente.\n${INSTRUCCIONES_SEGUIMIENTO}\n\n- ${memoria.anteriores.join("\n- ")}`
    );
  if (memoria.aprobados.length)
    partes.push(
      `ÚLTIMOS INFORMES APROBADOS POR COORDINACIÓN (de otros alumnos; le gusta su precisión técnica: imita eso, NO su estructura, su forma de empezar ni sus frases):\n- ${memoria.aprobados.join("\n- ")}`
    );
  if (memoria.hermanos.length)
    partes.push(
      `INFORMES DE SUS HERMANOS (la familia los leerá juntos: el de ${datos.nombre} tiene que sonar distinto, sin repetir frases, estructura ni forma de empezar):\n- ${memoria.hermanos.join("\n- ")}`
    );
  // Si falta algún campo (reto u objetivos), se repite una vez pidiéndolo expresamente.
  let out: any = null;
  let modelo = "";
  for (let intento = 0; intento < 2; intento++) {
    const r = await pedirIA({
      origen: "mitico-evaluacion-familia",
      system: SYSTEM_V2,
      user:
        partes.join("\n\n") +
        (intento ? "\n\nIMPORTANTE: rellena TODOS los campos: valoracion, fase_tecnica, reto_titulo, reto_texto y objetivos (3 o 4)." : ""),
      json: true,
      nivel: "escribir",
      temperatura: 0.5,
      // 09/12: más datos (habilidades y notas) → más margen, y mismos controles que temporada.
      maxTokens: 2500,
      // 21/12: Opus 5.5 (hasta 75 s) + Sonnet de respaldo; por debajo del límite de 150 s de la función.
      totalMs: 115000,
      campos: ["valoracion", "reto_titulo", "reto_texto", "objetivos"],
      esquema: ESQUEMA_TEMPORADA,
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
    preguntale: String(out?.preguntale || "").trim().slice(0, 200),
    objetivos,
    modelo,
  });
}

/**
 * 26/12 (Jose): cada PDF que se genera para enviar queda archivado en informes_familia_enviados con
 * el texto exacto y la foto de los datos del PDF («informe»). Ese PDF ya no se borra. Si falla el
 * archivo, el envío sigue funcionando igual (se apunta en el registro).
 */
async function archivarEnvio(fila: {
  alumno_id: string;
  origen: "TEMPORADA" | "INTENSIVO";
  informe_temporada_id?: string;
  intensivo_alumno_id?: string;
  titulo: string;
  texto: string;
  informe: unknown;
  pdf_ruta: string;
  enlace_codigo: string;
}) {
  try {
    const informe = fila.informe && typeof fila.informe === "object" ? fila.informe : null;
    const texto = String((informe as any)?.valoracion ?? fila.texto ?? "").trim();
    await admin(`/rest/v1/informes_familia_enviados`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        ...fila,
        texto: texto || null,
        texto_exacto: Boolean(texto),
        informe: informe && JSON.stringify(informe).length < 200_000 ? informe : null,
      }),
    });
  } catch (e) {
    console.error("archivarEnvio", e);
  }
}

async function subirPdf(b: any) {
  const id = String(b?.intensivo_alumno_id || "");
  if (!UUID.test(id)) return J({ ok: false, error: "Falta el alumno del intensivo." }, 400);
  const base64 = String(b?.pdf_base64 || "");
  if (!base64 || base64.length > 6_000_000) return J({ ok: false, error: "PDF no válido." }, 400);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return J({ ok: false, error: "PDF no válido." }, 400);

  const nombre = String(b?.nombre || "Evaluacion.pdf").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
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
  const ia = await admin(`/rest/v1/intensivo_alumnos?select=alumno_id,texto_familia,intensivos(nombre)&id=eq.${id}&limit=1`).catch(() => []);
  if (UUID.test(String(ia?.[0]?.alumno_id || "")))
    await archivarEnvio({
      alumno_id: String(ia[0].alumno_id),
      origen: "INTENSIVO",
      intensivo_alumno_id: id,
      titulo: String(ia[0]?.intensivos?.nombre || "Intensivo"),
      texto: String(ia[0]?.texto_familia || ""),
      informe: b?.informe,
      pdf_ruta: ruta,
      enlace_codigo: codigo,
    });
  return J({ ok: true, url: `${APP_URL}/?informe=${codigo}`, url_larga: larga, caduca_dias: 30 });
}

async function abrir(b: any) {
  const codigo = String(b?.codigo || "").trim().toLowerCase();
  if (!CODIGO.test(codigo)) return J({ ok: false, error: "Enlace no válido." }, 400);
  const filas = await admin(
    `/rest/v1/informes_familia_enlaces?select=ruta,abierto_at,expira_at,informe_temporada_id&codigo=eq.${codigo}&expira_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`
  );
  const fila = Array.isArray(filas) ? filas[0] : null;
  const ruta = String(fila?.ruta || "");
  if (!ruta) return J({ ok: false, error: "Este informe ya no está disponible." }, 404);
  if (!fila.abierto_at) {
    // Primera vez que la familia lo abre: se borrará 7 días después (o antes si ya tocaba).
    // Los de temporada (Ocio/Baby) se guardan hasta fin de temporada: no se acortan.
    const ahora = Date.now();
    const expira = fila.informe_temporada_id
      ? new Date(fila.expira_at).getTime()
      : Math.min(new Date(fila.expira_at).getTime(), ahora + TRAS_ABRIR_S * 1000);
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

// ---------------------------------------------------------------------------
// Informes de TEMPORADA (03/12): Ocio (Navidad / final) y Baby (si lo piden).
// Mismo formato y mismas reglas que el de intensivo, un poco más largo porque
// hay muchas más sesiones. El final «recuerda» el de Navidad.
// ---------------------------------------------------------------------------
// 03/12 (Jose): «los de Ocio tienen que estar bien elaborados: pasan todo el año con nosotros;
// no digas las sesiones que ha venido; con las peculiaridades de Ocio, no un copia-pega de
// intensivos». Prompt propio: cuenta un PROCESO de temporada, no una foto de 4 días.
const SYSTEM_TEMPORADA = `Eres el equipo técnico de Mítico Club, club y escuela de esquí de competición para niños en Madrid SnowZone. Escribes el informe de temporada de un alumno para sus padres a partir de lo que han anotado sus entrenadores durante la temporada.

EL CURSO: normalmente es MÍTICO OCIO, el curso regular: un día fijo a la semana durante toda la temporada, en un grupo estable de su nivel. Si "curso" es «Mítico Baby», son niños pequeños: lenguaje aún más sencillo y foco en confianza, autonomía y primeros giros.

QUÉ LO HACE DISTINTO DE UN INTENSIVO: el niño pasa toda la temporada con nosotros. El informe cuenta un PROCESO (de dónde partía, cómo ha ido evolucionando y en qué punto está), no la foto de un día. Lo que valoran los padres es ver esa progresión explicada con criterio de entrenador: concreta, técnica y fácil de entender.

TIPO DE INFORME:
- NAVIDAD: balance del primer trimestre (de septiembre a Navidad): cómo ha arrancado la temporada en su grupo estable, qué base técnica ha asentado, qué ha empezado a aparecer y en qué nos centraremos de enero al final de la temporada.
- FINAL: balance de toda la temporada. Si hay informe de Navidad en la memoria, parte de él: lo que entonces era objetivo y ahora ya es una realidad. No repitas sus frases. Cierra con lo que conviene trabajar la próxima temporada.
- PUNTUAL: resumen de cómo va hasta hoy (lo ha pedido la familia).

LA VALORACIÓN: dos párrafos (110-170 palabras en total) separados por un salto de línea (\n).
Párrafo 1 · El recorrido: nivel con el que empezó la temporada y nivel actual, dicho cada vez de una forma distinta y no siempre al principio. Después, la evolución técnica usando "evolucion_por_tramos" y "lo_que_mas_ha_trabajado": qué se trabajó al principio y qué hace ahora, con conceptos concretos y con tus propias palabras. Si los datos lo dicen, su autonomía en pista grande y en los remontes (percha y silla).
Párrafo 2 · Cómo es en la nieve y hacia dónde va: un rasgo positivo y real ("actitud_habitual" o una nota claramente positiva), solo si es claramente positivo. Si "encaje_en_su_grupo" dice que va por delante de su grupo, puedes decir que está preparado para retos más exigentes. Termina con el siguiente paso, enlazado con su reto.

PROHIBIDO (obligatorio):
- Número de sesiones, días, clases, asistencia o faltas: no los menciones nunca, ni aproximados («muchas sesiones», «todas las semanas»).
- Entrenadores (ni nombres ni «su entrenador dice»: usa «el equipo técnico» si hace falta), comparaciones con otros niños, logística.
- FILTRO: antes de cada frase pregúntate «¿podría molestar o preocupar a unos padres?». Si sí o quizá, no la escribas. Nunca: caídas, lesiones, miedo, cansancio, que necesita ayuda, que se distrae o no escucha, «revisar nivel», ni frases que resten («pese a», «aunque», «sin embargo»).
- Frases hechas de IA («ha sido una gran temporada», «ha demostrado», «sólida base», «increíble», «brillante», «futuros avances», «mayor soltura»).

NOTAS DE LOS ENTRENADORES ("notas_entrenadores"): son notas internas de trabajo y muchas son correcciones («le cuesta…», «no flexiona…»). Úsalas para entender en qué punto está y qué se está trabajando, pero NUNCA cuentes lo que no le sale: tradúcelo en lo siguiente que estamos trabajando, con tus propias palabras. No cites las notas.

VOCABULARIO TÉCNICO (09/12, Jose: «habla como una escuela española de esquí»): usa la terminología de la enseñanza del esquí en España (escuelas y técnicos deportivos), la que un profesor de esquí usaría con unos padres, y nunca traducciones raras ni coloquialismos.
- Progresión: posición fundamental, cuña, viraje en cuña, virajes en cuña enlazados, viraje fundamental, paralelo elemental, paralelo, giro corto, giro largo, conducción.
- Elementos técnicos: paralelismo, apoyo en el esquí exterior, canteo, cambio de cantos, angulación, inclinación, flexión-extensión, ritmo, trayectoria, derrapaje, conducción del viraje, posición centrada, uso del bastón, adaptación al terreno y a la velocidad.
- Di «viraje» (o «giro») y «enlazar virajes»; «canto», no «borde»; «apoyo en el esquí exterior», no «pie exterior».
- PROHIBIDO: expresiones inventadas o poco profesionales («agarrar el canto», «morder la nieve», «tumbarse», «inclinar las piernas», «cerrar los esquís»), anglicismos («carving», «skidding») y nombres de ejercicios concretos que vengan en las notas (por ejemplo «virajes en J» o «levantar el esquí interior»): cuenta la habilidad que trabajan, no el ejercicio.
- Si un término es muy técnico, explícalo con una frase sencilla de profesor, con tus propias palabras y pensando en este niño (no uses siempre la misma explicación).

NIVELES: de A (iniciación) a D+; «B+» = entre B y C. Usa los niveles que vienen en los datos. El nivel actual es exactamente "nivel_actual" (el mismo que la familia ve en el recuadro y en la escala de niveles del PDF): nunca escribas otro como su nivel actual. Si en un informe anterior tenía otro nivel, cuéntalo como progreso (de C+ a D), nunca lo contradigas.

TÉCNICO, PROFESIONAL Y HUMANO (09/12, Jose: «muy poco humanas, se repiten como un robot»):
- Escribe como el entrenador que lo ve cada semana y se lo cuenta a sus padres: con criterio técnico, pero con calidez y cosas vistas en la nieve, no como una ficha.
- Incluye al menos un detalle concreto y real de SU temporada sacado de las notas. Es lo que hace que los padres reconozcan a su hijo.
- CÓMO EMPEZAR (09/12): la primera frase cuenta algo de la nieve: algo que ya hace, un cambio que se ha visto o cómo es esquiando. NO empieces por el nivel («ha pasado de A a B», «ya esquía en C»); el nivel va después, dentro del texto.
- PROHIBIDAS las fórmulas repetidas (09/12, salían en todos): empezar con «X empezó la temporada en… y ya trabaja en…», «de enero a final de temporada», «de aquí a final de temporada», «es el camino para», «sus entrenadores destacan», «su actitud es muy buena», «muy buena actitud», «el siguiente paso es», «ahora el foco está en», «ahora toca», «lo que viene ahora». Di lo mismo con palabras propias de cada niño. La actitud, solo si las notas dicen algo concreto.
- Breve y al grano: mejor un detalle bien contado que una lista de todas las habilidades.

HERMANOS: si llegan "INFORMES DE SUS HERMANOS", la familia los va a leer juntos. Cada informe tiene que sonar a un niño distinto: otra forma de empezar, otra estructura, otras palabras y otros detalles. No repitas ninguna frase ni expresión de los de sus hermanos.

ESTILO: español de España, frases claras y con ritmo variado, al niño por su nombre de pila, a los padres sin tratamiento directo. Sin saludo, despedida, firma ni emojis.

RETO: "reto_titulo" (2-5 palabras, el siguiente paso técnico) y "reto_texto" (1 o 2 frases, máx. 40 palabras): qué es y qué podrá hacer en la nieve gracias a él. Sale de "recomendacion_entrenadores", "habilidades_en_progreso" y su técnica actual. En el FINAL, piensa en la próxima temporada.
"fase_tecnica": la técnica principal en la que está ahora, en 2-4 palabras (va en un recuadro pequeño del PDF).
"preguntale" (11/12, Jose): una frase corta (máx. 22 palabras) que completa «Pregúntale a {nombre}: …». Es algo que los padres pueden preguntarle a su hijo en casa sobre lo que ha aprendido, para que lo explique o lo enseñe con sus palabras: sale de lo que ya consigue o de su reto, con lenguaje sencillo y sin tecnicismos raros. Empieza en minúscula con «que te…» (por ejemplo «que te explique…» o «que te enseñe…») y no repitas el título del reto.
"objetivos": 3 o 4 objetivos cortos (máx. 6 palabras) de sus habilidades y de lo que más ha trabajado: lo conseguido ("conseguido") y lo que está en marcha ("en_progreso").

Devuelve SOLO JSON: {"valoracion":"...","fase_tecnica":"...","reto_titulo":"...","reto_texto":"...","preguntale":"...","objetivos":[{"texto":"...","estado":"conseguido"}]}

SIN EJEMPLOS A PROPÓSITO (09/12, 10/12): no hay textos ni frases de muestra para que no copies nada. Cada informe tiene que salir de los datos de ese niño y sonar escrito solo para él: si una frase valdría igual para otro niño de su nivel, cámbiala por algo suyo.`;

const ESQUEMA_TEMPORADA = {
  type: "object",
  properties: {
    valoracion: { type: "string", description: "Dos párrafos separados por \\n." },
    fase_tecnica: { type: "string" },
    reto_titulo: { type: "string" },
    reto_texto: { type: "string" },
    preguntale: { type: "string" },
    objetivos: {
      type: "array",
      items: {
        type: "object",
        properties: { texto: { type: "string" }, estado: { type: "string", enum: ["conseguido", "en_progreso"] } },
        required: ["texto", "estado"],
      },
    },
  },
  required: ["valoracion", "fase_tecnica", "reto_titulo", "reto_texto", "objetivos"],
};

function limpiarDatosTemporada(x: any) {
  const t = (v: unknown, n = 200) => String(v ?? "").slice(0, n);
  const lista = (v: unknown, n = 10, m = 80) => (Array.isArray(v) ? v.slice(0, n).map((y) => t(y, m)).filter(Boolean) : []);
  return {
    nombre: t(x?.nombre, 60),
    curso: t(x?.curso, 60),
    tipo_informe: t(x?.tipo_informe, 20),
    periodo: t(x?.periodo, 120),
    grupo_estable: t(x?.grupo_estable, 60),
    nivel_inicio_temporada: t(x?.nivel_inicio_temporada, 20),
    nivel_actual: t(x?.nivel_actual, 20),
    evolucion_por_tramos: Array.isArray(x?.evolucion_por_tramos)
      ? x.evolucion_por_tramos.slice(0, 4).map((j: any) => ({
          cuando: t(j?.cuando, 60),
          nivel: t(j?.nivel, 10),
          tecnica: t(j?.tecnica, 80),
          autonomia: t(j?.autonomia, 60),
          lo_que_mas_mejoraba: lista(j?.lo_que_mas_mejoraba, 4),
        }))
      : [],
    lo_que_mas_ha_trabajado: lista(x?.lo_que_mas_ha_trabajado, 6),
    habilidades_conseguidas: lista(x?.habilidades_conseguidas, 12),
    habilidades_en_progreso: lista(x?.habilidades_en_progreso, 12),
    remontes: t(x?.remontes, 30),
    pista: t(x?.pista, 20),
    actitud_habitual: t(x?.actitud_habitual, 30),
    encaje_en_su_grupo: t(x?.encaje_en_su_grupo, 60),
    recomendacion_entrenadores: lista(x?.recomendacion_entrenadores, 3, 120),
    notas_entrenadores: lista(x?.notas_entrenadores, 14, 300),
  };
}

async function memoriaTemporada(alumnoId: string, temporadaId: string, tipo: string) {
  const vacia = { anteriores: [] as string[], aprobados: [] as string[], hermanos: [] as string[] };
  if (!UUID.test(alumnoId)) return vacia;
  try {
    const aprobados = await admin(
      `/rest/v1/informes_familia_temporada?select=texto&aprobado=eq.true&alumno_id=neq.${alumnoId}&order=updated_at.desc&limit=4`
    );
    // 26/12: solo lo que ya recibió la familia (aprobado), en orden, con el reto y los objetivos de entonces.
    const anteriores = await historialInformes(alumnoId, { temporadaId, tipo });
    let ap = (Array.isArray(aprobados) ? aprobados : []).map((f: any) => String(f.texto || "").slice(0, 900)).filter(Boolean);
    if (ap.length < 2) {
      const extra = await admin(
        `/rest/v1/intensivo_alumnos?select=texto_familia&mensaje_familia=like.${encodeURIComponent('*"aprobado":true*')}&order=texto_familia_at.desc&limit=3`
      );
      ap = ap.concat((Array.isArray(extra) ? extra : []).map((f: any) => String(f.texto_familia || "").slice(0, 900)).filter(Boolean));
    }
    return { anteriores, aprobados: ap.slice(0, 4), hermanos: await informesHermanos(alumnoId) };
  } catch (e) {
    console.error("memoriaTemporada", e);
    return vacia;
  }
}

async function redactarTemporada(b: any) {
  const datos = limpiarDatosTemporada(b?.datos);
  if (!datos.nombre) return J({ ok: false, error: "Faltan los datos del alumno." }, 400);
  const tipo = String(b?.tipo || datos.tipo_informe || "").toUpperCase();
  const memoria = await memoriaTemporada(String(b?.alumno_id || ""), String(b?.temporada_id || ""), tipo);
  const partes = [`TIPO DE INFORME: ${tipo}\n\nDATOS DE ${datos.nombre.toUpperCase()}:\n${JSON.stringify(datos, null, 2)}`];
  if (memoria.anteriores.length)
    partes.push(
      `SEGUIMIENTO DE ${datos.nombre.toUpperCase()}: informes que ya recibió la familia, del más antiguo al más reciente.\n${INSTRUCCIONES_SEGUIMIENTO}\n\n- ${memoria.anteriores.join("\n- ")}`
    );
  if (memoria.aprobados.length)
    partes.push(
      `ÚLTIMOS INFORMES APROBADOS POR COORDINACIÓN (de otros alumnos; le gusta su precisión técnica: imita eso, NO su estructura, su forma de empezar ni sus frases):\n- ${memoria.aprobados.join("\n- ")}`
    );
  if (memoria.hermanos.length)
    partes.push(
      `INFORMES DE SUS HERMANOS (la familia los leerá juntos: el de ${datos.nombre} tiene que sonar distinto, sin repetir frases, estructura ni forma de empezar):\n- ${memoria.hermanos.join("\n- ")}`
    );
  let out: any = null;
  let modelo = "";
  for (let intento = 0; intento < 2; intento++) {
    const r = await pedirIA({
      origen: "mitico-evaluacion-familia",
      system: SYSTEM_TEMPORADA,
      user:
        partes.join("\n\n") +
        (intento ? "\n\nIMPORTANTE: rellena TODOS los campos: valoracion, fase_tecnica, reto_titulo, reto_texto y objetivos (3 o 4)." : ""),
      json: true,
      nivel: "escribir",
      temperatura: 0.5,
      // 03/12: 1600 se quedaba corto en algunos niños (respuesta cortada → «respuesta incompleta»).
      maxTokens: 3000,
      // 21/12: Opus 5.5 (hasta 75 s) + Sonnet de respaldo; por debajo del límite de 150 s de la función.
      totalMs: 115000,
      campos: ["valoracion", "reto_titulo", "reto_texto", "objetivos"],
      esquema: ESQUEMA_TEMPORADA,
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
  const valoracion = String(out?.valoracion || "").trim().slice(0, 2400);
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
    preguntale: String(out?.preguntale || "").trim().slice(0, 200),
    objetivos,
    modelo,
  });
}

async function subirPdfTemporada(b: any) {
  const id = String(b?.informe_id || "");
  if (!UUID.test(id)) return J({ ok: false, error: "Falta el informe." }, 400);
  const base64 = String(b?.pdf_base64 || "");
  if (!base64 || base64.length > 6_000_000) return J({ ok: false, error: "PDF no válido." }, 400);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return J({ ok: false, error: "PDF no válido." }, 400);
  const inf = await admin(`/rest/v1/informes_familia_temporada?select=temporada_id,alumno_id,modalidad,tipo,texto,temporadas(nombre)&id=eq.${id}&limit=1`);
  const temporadaId = Array.isArray(inf) ? String(inf[0]?.temporada_id || "") : "";
  if (!UUID.test(temporadaId)) return J({ ok: false, error: "Guarda el informe antes de enviarlo." }, 400);
  const temp = await admin(`/rest/v1/temporadas?select=fecha_fin&id=eq.${temporadaId}&limit=1`);
  // Se guarda hasta el final de la temporada (y como mínimo 30 días).
  const fin = Array.isArray(temp) && temp[0]?.fecha_fin ? new Date(`${temp[0].fecha_fin}T23:59:59Z`).getTime() : 0;
  const expira = Math.max(fin, Date.now() + CADUCA_S * 1000);

  const nombre = String(b?.nombre || "Informe.pdf").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
  const ruta = `temporada/${id}/${crypto.randomUUID().slice(0, 8)}-${nombre.endsWith(".pdf") ? nombre : `${nombre}.pdf`}`;
  await admin(`/storage/v1/object/${BUCKET}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf", "x-upsert": "true" },
    body: bytes,
  });
  let codigo = "";
  for (let i = 0; i < 4 && !codigo; i++) {
    const c = codigoNuevo();
    try {
      await admin(`/rest/v1/informes_familia_enlaces`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ codigo: c, ruta, informe_temporada_id: id, expira_at: new Date(expira).toISOString() }),
      });
      codigo = c;
    } catch (e) {
      if (!String((e as Error)?.message || "").includes("409")) throw e;
    }
  }
  if (!codigo) throw new Error("sin código corto");
  const f = inf[0];
  const TIPO: Record<string, string> = { NAVIDAD: "Navidad", FINAL: "Final", PUNTUAL: "Puntual" };
  await archivarEnvio({
    alumno_id: String(f.alumno_id),
    origen: "TEMPORADA",
    informe_temporada_id: id,
    titulo: `${f.modalidad === "BABY" ? "Mítico Baby" : "Mítico Ocio"} · ${TIPO[f.tipo] || "Informe"}${f?.temporadas?.nombre ? ` ${f.temporadas.nombre}` : ""}`,
    texto: String(f.texto || ""),
    informe: b?.informe,
    pdf_ruta: ruta,
    enlace_codigo: codigo,
  });
  return J({ ok: true, url: `${APP_URL}/?informe=${codigo}`, expira_at: new Date(expira).toISOString() });
}

async function esCron(req: Request) {
  const secreto = req.headers.get("x-mitico-cron-secret") || "";
  if (!secreto) return false;
  const filas = await admin(`/rest/v1/push_internal_config_app?select=valor&clave=eq.report_reminder_cron_secret&limit=1`);
  const valor = Array.isArray(filas) ? String(filas[0]?.valor || "") : "";
  return Boolean(valor) && valor === secreto;
}

/** 26/12: coordinación abre el PDF exacto que se envió (enlace firmado de 1 hora). */
async function pdfEnviado(b: any) {
  const id = String(b?.enviado_id || "");
  if (!UUID.test(id)) return J({ ok: false, error: "Informe no válido." }, 400);
  const filas = await admin(`/rest/v1/informes_familia_enviados?select=pdf_ruta&id=eq.${id}&limit=1`);
  const ruta = String(filas?.[0]?.pdf_ruta || "");
  if (!ruta) return J({ ok: false, error: "No hay copia del PDF de este envío." }, 404);
  const firmado = await admin(`/storage/v1/object/sign/${BUCKET}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  const rel = String(firmado?.signedURL || firmado?.signedUrl || "");
  if (!rel) return J({ ok: false, error: "No se encuentra el PDF." }, 404);
  return J({ ok: true, url: `${U}/storage/v1${rel.startsWith("/") ? rel : `/${rel}`}` });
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
  const candidatas = [
    ...new Set([
      ...(Array.isArray(caducados) ? caducados.map((f: any) => String(f.ruta || "")) : []),
      ...(Array.isArray(huerfanos) ? huerfanos.map((f: any) => String(f.ruta || "")) : []),
    ].filter(Boolean)),
  ];
  // 26/12: los PDF enviados se archivan y no se borran (caduca el enlace de la familia, no el archivo).
  const archivados = new Set<string>();
  for (let i = 0; i < candidatas.length; i += 50) {
    const lote = candidatas.slice(i, i + 50).map((r) => `"${r.replace(/"/g, "")}"`).join(",");
    const filas = await admin(`/rest/v1/informes_familia_enviados?select=pdf_ruta&pdf_ruta=in.(${encodeURIComponent(lote)})`);
    (Array.isArray(filas) ? filas : []).forEach((f: any) => archivados.add(String(f.pdf_ruta)));
  }
  const rutas = candidatas.filter((r) => !archivados.has(r));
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
    if (b?.action === "redactar_temporada" && (await esCron(req))) return await redactarTemporada(b);
    if (!(await autorizado(req))) return J({ ok: false, error: "Solo coordinación." }, 403);
    if (b?.action === "redactar") return await redactar(b);
    if (b?.action === "redactar_v2") return await redactarV2(b);
    if (b?.action === "subir_pdf") return await subirPdf(b);
    if (b?.action === "redactar_temporada") return await redactarTemporada(b);
    if (b?.action === "subir_pdf_temporada") return await subirPdfTemporada(b);
    if (b?.action === "pdf_enviado") return await pdfEnviado(b);
    return J({ ok: false, error: "Acción no reconocida." }, 400);
  } catch (e) {
    console.error("mitico-evaluacion-familia", e);
    return J({ ok: false, error: "No se ha podido completar ahora mismo. Inténtalo de nuevo en un momento." }, 500);
  }
});
