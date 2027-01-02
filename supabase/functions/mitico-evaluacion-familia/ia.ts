// ---------------------------------------------------------------------------
// ia.ts · cerebro de Paco (23/10/2026)
//
// Una sola puerta para pedir texto a una IA. Prueba proveedores GRATIS en
// orden y, si uno falla, tarda demasiado o devuelve basura, pasa al siguiente:
//
//   rapido (entender qué pide Jose, devolver JSON corto):
//     1. Cloudflare · Llama 3.3 70B fast   (≈0,2 s)
//     2. Cloudflare · gpt-oss-20b
//     3. Gemini 3.5 Flash-Lite (sin «pensar»)
//
//   pensar (redactar respuestas):
//     1. Cloudflare · gpt-oss-120b
//     2. Cloudflare · Llama 3.3 70B fast
//     3. Gemini 3.5 Flash (pensamiento mínimo)
//
// Cloudflare Workers AI: plan gratis (10.000 neuronas/día, se renueva a las
// 00:00 UTC). Si se agota devuelve error y se pasa a Gemini; nunca cobra.
// Ningún proveedor de la lista entrena con los datos.
//
// Copia canónica en supabase/functions/_shared/ia.ts. Cada función de Paco
// lleva una copia idéntica (./ia.ts) porque se despliegan por separado.
// ---------------------------------------------------------------------------

const CF_TOKEN = Deno.env.get("CLOUDFLARE_AI_TOKEN") || "";
const CF_ACCOUNT = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "";
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") || "";
// 03/12: Claude (de pago, céntimos por informe) solo para los textos a familias.
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";

// 03/12: «escribir» = textos para familias. Solo Claude (21/12: Opus 5.5 y, si falla, Sonnet 5.5).
export type NivelIA = "rapido" | "pensar" | "escribir";

export type PeticionIA = {
  system: string;
  user: string;
  /** true: la respuesta debe ser un objeto JSON; se devuelve ya limpio. */
  json?: boolean;
  nivel?: NivelIA;
  temperatura?: number;
  /** Tokens de la respuesta visible (sin contar el razonamiento interno). */
  maxTokens?: number;
  /** Límite por intento. */
  timeoutMs?: number;
  /** Límite total para toda la cadena. */
  totalMs?: number;
  /**
   * 03/12: campos que la respuesta JSON debe traer con contenido. Si falta alguno, ese
   * proveedor cuenta como fallo y se pasa al siguiente (antes llegaba un objeto vacío y el
   * informe fallaba con «respuesta incompleta»).
   */
  campos?: string[];
  /** 03/12: esquema JSON de la respuesta (solo Claude: se usa en la herramienta «responder»). */
  esquema?: Record<string, unknown>;
  /** Función que lo pide, para la pantalla «Salud». */
  origen?: string;
};

export type RespuestaIA = { texto: string; proveedor: string; modelo: string; ms: number };

type Paso = { proveedor: "cloudflare" | "gemini" | "anthropic"; modelo: string; razona: boolean; timeoutMs: number };

const CADENAS: Record<NivelIA, Paso[]> = {
  rapido: [
    { proveedor: "cloudflare", modelo: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", razona: false, timeoutMs: 8000 },
    { proveedor: "cloudflare", modelo: "@cf/openai/gpt-oss-20b", razona: true, timeoutMs: 10000 },
    { proveedor: "gemini", modelo: "gemini-3.5-flash-lite", razona: false, timeoutMs: 10000 },
  ],
  pensar: [
    { proveedor: "cloudflare", modelo: "@cf/openai/gpt-oss-120b", razona: true, timeoutMs: 20000 },
    { proveedor: "cloudflare", modelo: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", razona: false, timeoutMs: 15000 },
    { proveedor: "gemini", modelo: "gemini-3.5-flash", razona: false, timeoutMs: 20000 },
  ],
  // 21/12 (Jose: «quiero la de pago», informes de Ocio «técnicos, cercanos y únicos»):
  // Claude Opus 5.5, el modelo más potente, y si falla Claude Sonnet 5.5. Ya no hay
  // respaldo gratuito: un informe a familias nunca sale de Gemini ni de Cloudflare.
  // Si los dos fallan, el informe da error y se vuelve a pulsar.
  escribir: [
    { proveedor: "anthropic", modelo: "claude-opus-5-5", razona: true, timeoutMs: 75000 },
    { proveedor: "anthropic", modelo: "claude-sonnet-5-5", razona: false, timeoutMs: 40000 },
  ],
};

/** Extrae el objeto JSON de una respuesta (quita ```json, texto alrededor...). */
export function limpiarJson(t: string): string | null {
  const s = String(t || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const intentos = [s];
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) intentos.push(s.slice(a, b + 1));
  for (const x of intentos) {
    try {
      const v = JSON.parse(x);
      if (v && typeof v === "object" && !Array.isArray(v)) return JSON.stringify(v);
    } catch { /* siguiente */ }
  }
  return null;
}

async function cloudflare(p: Paso, req: PeticionIA, signal: AbortSignal): Promise<string> {
  if (!CF_TOKEN || !CF_ACCOUNT) throw new Error("sin clave");
  const visibles = req.maxTokens ?? (req.json ? 1024 : 1500);
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${CF_TOKEN}` },
    body: JSON.stringify({
      model: p.modelo,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ],
      // Los modelos que razonan gastan tokens antes de contestar: se les deja margen.
      max_tokens: p.razona ? visibles + 2000 : visibles,
      temperature: req.temperatura ?? (req.json ? 0 : 0.4),
    }),
    signal,
  });
  const tx = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${tx.slice(0, 120)}`);
  let d: any = null;
  try { d = JSON.parse(tx); } catch { throw new Error("respuesta no JSON"); }
  return String(d?.choices?.[0]?.message?.content ?? "").trim();
}

/**
 * 03/12: a veces Claude mete la respuesta dentro de otro campo ({"respuesta": {...}} o
 * {"json": "{...}"}). Si el objeto tiene una sola clave y dentro hay un objeto (o un texto
 * con JSON), se usa ese objeto.
 */
function desenvolver(x: any): Record<string, unknown> | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const claves = Object.keys(x);
  if (claves.length === 1) {
    const v = x[claves[0]];
    if (v && typeof v === "object" && !Array.isArray(v)) return desenvolver(v) || v;
    if (typeof v === "string") {
      const t = limpiarJson(v);
      if (t) return JSON.parse(t);
    }
  }
  return x;
}

/** Nombres de los campos pedidos que faltan o vienen vacíos. */
export function camposQueFaltan(texto: string, campos: string[] = []): string[] {
  let v: any = null;
  try { v = JSON.parse(texto); } catch { return campos; }
  return campos.filter((c) => {
    const x = v?.[c];
    return Array.isArray(x) ? x.length === 0 : !String(x ?? "").trim();
  });
}

async function anthropic(p: Paso, req: PeticionIA, signal: AbortSignal): Promise<string> {
  if (!ANTHROPIC_KEY) throw new Error("sin clave");
  // Con json: se le ofrece una «herramienta» para entregar la respuesta (tool use), así
  // llega un objeto bien formado (03/12: a veces devolvía texto con JSON mal cerrado).
  // Este modelo no admite forzar la herramienta (tool_choice «tool»): se le pide en el mensaje.
  const conJson = req.json
    ? {
        tools: [
          {
            name: "responder",
            description: "Entrega la respuesta final como objeto JSON con los campos pedidos.",
            input_schema: req.esquema || { type: "object", additionalProperties: true },
          },
        ],
      }
    : {};
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: p.modelo,
      // Los modelos Claude actuales no admiten «temperature» (HTTP 400).
      // 21/12: Opus 5.5 siempre «piensa» antes de escribir y ese pensamiento cuenta dentro
      // de max_tokens: se le da margen para que no corte el informe. Esfuerzo «medium»
      // (su valor por defecto, dicho expresamente) para que cada informe tarde segundos.
      max_tokens: (req.maxTokens ?? 1500) + (p.razona ? 8000 : 0),
      ...(p.razona ? { output_config: { effort: "medium" } } : {}),
      system: req.system,
      messages: [{ role: "user", content: req.json ? `${req.user}\n\nEntrega la respuesta llamando a la herramienta «responder».` : req.user }],
      ...conJson,
    }),
    signal,
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`HTTP ${r.status} ${String(d?.error?.message || "").slice(0, 100)}`);
  // 03/12: si se corta por longitud, la herramienta llega vacía o a medias: es un fallo.
  if (d?.stop_reason === "max_tokens") throw new Error("cortado por longitud");
  const bloques = Array.isArray(d?.content) ? d.content : [];
  const herramienta = bloques.find((x: any) => x?.type === "tool_use" && x?.input && typeof x.input === "object");
  if (herramienta) {
    const entrada = desenvolver(herramienta.input);
    if (entrada && Object.keys(entrada).length) return JSON.stringify(entrada);
  }
  return bloques
    .filter((x: any) => x?.type === "text")
    .map((x: any) => x?.text || "")
    .join("")
    .trim();
}

async function gemini(p: Paso, req: PeticionIA, signal: AbortSignal): Promise<string> {
  if (!GEMINI_KEY) throw new Error("sin clave");
  const llamar = async (minimo: boolean) => {
    const generationConfig: Record<string, unknown> = {
      temperature: req.temperatura ?? (req.json ? 0 : 0.4),
      maxOutputTokens: req.maxTokens ?? (req.json ? 1024 : 1500),
    };
    // Sin «pensar» largo: era lo que hacía que Gemini no contestara a tiempo.
    if (minimo) generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
    if (req.json) generationConfig.responseMimeType = "application/json";
    return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${p.modelo}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: req.user }] }],
        generationConfig,
      }),
      signal,
    });
  };
  let r = await llamar(true);
  if (r.status === 400) r = await llamar(false); // modelo que no admite el ajuste
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (d?.candidates?.[0]?.content?.parts || [])
    .filter((x: any) => !x?.thought)
    .map((x: any) => x?.text || "")
    .join("")
    .trim();
}

// ---- Salud de la app (02/01/2027) -------------------------------------------
// Apunta en salud_eventos_app cuándo falla la IA o entra un respaldo, para que
// se vea en la pantalla «Salud». Solo guarda el modelo y el motivo técnico:
// nunca el texto pedido, la respuesta ni lo que conteste el proveedor. Va
// aparte y sin esperar: si no se puede apuntar, la IA sigue igual.

declare const EdgeRuntime: { waitUntil(promesa: Promise<unknown>): void } | undefined;

/** Deja «modelo: motivo» sin nada que pueda traer texto de una familia. */
export function motivoLimpio(fallo: string): string {
  const corte = fallo.indexOf(": ");
  const nombre = corte > 0 ? fallo.slice(0, corte) : "";
  const modelo = Object.values(CADENAS).flat().some((p) => p.modelo === nombre) ? nombre.split("/").pop() : "ia";
  const motivo = corte > 0 ? fallo.slice(corte + 2) : fallo;
  const conocido = motivo.match(/^(HTTP \d{3}|tiempo agotado|sin clave|JSON no válido|vacío|respuesta no JSON|cortado por longitud|faltan )/);
  return `${modelo}: ${conocido ? conocido[1].replace("faltan ", "respuesta incompleta") : "error de conexión"}`;
}

function apuntarSalud(tipo: "ia_fallo" | "ia_respaldo", origen: string | undefined, detalle: string) {
  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const clave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!url || !clave) return;
    const envio = fetch(`${url}/rest/v1/salud_eventos_app`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: clave, Authorization: `Bearer ${clave}`, Prefer: "return=minimal" },
      body: JSON.stringify({ origen: origen || "ia", tipo, detalle: detalle.slice(0, 300) }),
      signal: AbortSignal.timeout(4000),
    }).then(async (r) => {
      await r.body?.cancel();
      if (!r.ok) console.error(`salud: no se pudo apuntar (HTTP ${r.status})`);
    }).catch(() => console.error("salud: no se pudo apuntar"));
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime?.waitUntil(envio);
  } catch { /* apuntar nunca puede romper la respuesta */ }
}

export async function pedirIA(req: PeticionIA): Promise<RespuestaIA> {
  const nivel: NivelIA = req.nivel || "rapido";
  const inicio = Date.now();
  const total = req.totalMs ?? (nivel === "rapido" ? 20000 : 40000);
  const fallos: string[] = [];

  for (const paso of CADENAS[nivel]) {
    const queda = total - (Date.now() - inicio);
    if (queda < 1500) break;
    const c = new AbortController();
    const limite = setTimeout(() => c.abort(), Math.min(req.timeoutMs ?? paso.timeoutMs, queda));
    const t0 = Date.now();
    try {
      const bruto =
        paso.proveedor === "cloudflare"
          ? await cloudflare(paso, req, c.signal)
          : paso.proveedor === "anthropic"
            ? await anthropic(paso, req, c.signal)
            : await gemini(paso, req, c.signal);
      const texto = req.json ? limpiarJson(bruto) : bruto;
      if (!texto) {
        console.error(`ia ${paso.modelo} respuesta no válida: ${String(bruto).slice(0, 300)}`);
        throw new Error(req.json ? "JSON no válido" : "vacío");
      }
      const faltan = req.json ? camposQueFaltan(texto, req.campos) : [];
      if (faltan.length) {
        console.error(`ia ${paso.modelo} respuesta incompleta (faltan ${faltan.join(", ")}): ${texto.slice(0, 300)}`);
        throw new Error(`faltan ${faltan.join(", ")}`);
      }
      const ms = Date.now() - t0;
      console.log(`ia ok ${nivel} ${paso.modelo} ${ms}ms${fallos.length ? ` (antes: ${fallos.join(" | ")})` : ""}`);
      if (fallos.length) apuntarSalud("ia_respaldo", req.origen, `${paso.modelo.split("/").pop()} contestó tras ${fallos.map(motivoLimpio).join(" | ")}`);
      return { texto, proveedor: paso.proveedor, modelo: paso.modelo, ms };
    } catch (e) {
      const motivo = c.signal.aborted ? "tiempo agotado" : String((e as Error)?.message || e).slice(0, 140);
      fallos.push(`${paso.modelo}: ${motivo}`);
    } finally {
      clearTimeout(limite);
    }
  }
  console.error(`ia fallo ${nivel}: ${fallos.join(" | ")}`);
  apuntarSalud("ia_fallo", req.origen, `${nivel} · ${fallos.map(motivoLimpio).join(" | ") || "sin tiempo"}`);
  throw new Error(`ia: ${fallos.join(" | ") || "sin tiempo"}`);
}
