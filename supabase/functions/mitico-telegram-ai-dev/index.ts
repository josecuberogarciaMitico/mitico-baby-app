import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN");
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
const TELEGRAM_ADMIN_ID = Deno.env.get("TELEGRAM_ADMIN_ID");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const FUNCTION_NAME = "mitico-telegram-ai-dev";

const ROUTER_MODELS = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
const ADVISOR_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
];

type RouteAction =
  | "general"
  | "list_groups"
  | "find_student"
  | "recommend_group"
  | "pending_reports"
  | "attendance_summary"
  | "coach_confirmations"
  | "level_reviews"
  | "incidents"
  | "operational_summary"
  | "unsupported_internal";

type Route = {
  action: RouteAction;
  date?: string | null;
  modality?: "BABY" | "OCIO" | null;
  student_name?: string | null;
  level?: string | null;
  age?: number | null;
  reply?: string | null;
};

type GroupSummary = {
  id: string;
  date: string;
  start: string;
  end: string;
  modality: string;
  name: string;
  groupLevel: string | null;
  pista: string | null;
  status: string | null;
  published: boolean | null;
  ratioOk: boolean | null;
  ratioException: boolean | null;
  count: number;
  levelCodes: string[];
  levelOrders: number[];
  ages: number[];
  trainers: { name: string; confirmation: string | null }[];
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9+ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function madridNowText() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date()).replace(" ", "T");
}

function madridToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function currentWeekRange(iso = madridToday()) {
  const d = new Date(`${iso}T12:00:00Z`);
  const weekday = d.getUTCDay();
  const daysFromMonday = weekday === 0 ? 6 : weekday - 1;
  const start = addDays(iso, -daysFromMonday);
  return { start, end: addDays(start, 6) };
}

function asksCurrentWeek(text: string) {
  const n = normalize(text);
  return n.includes("ESTA SEMANA") || n.includes("SEMANA ACTUAL") || n.includes("DE ESTA SEMANA");
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function fmtTime(value: string | null | undefined) {
  return value ? value.slice(0, 5) : "--:--";
}

function weekdayLabel(iso: string) {
  return new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long" })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(/^./, c => c.toUpperCase());
}

function ageOnDate(birth: string | null, date: string) {
  if (!birth) return null;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [y, m, d] = date.split("-").map(Number);
  if (!by || !bm || !bd || !y || !m || !d) return null;
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age--;
  return age;
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function average(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function formatSection(value: unknown) {
  const v = String(value || "").toUpperCase();
  if (v === "BABY_INTENSIVOS") return "Baby / Intensivos";
  if (v === "OCIO") return "Ocio";
  return value ? String(value) : "sección sin indicar";
}

async function telegram(method: string, payload: Record<string, unknown>) {
  if (!BOT_TOKEN) throw new Error("Missing TELEGRAM_BOT_TOKEN");
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || data?.ok === false) {
    const description = typeof data?.description === "string" ? data.description : "Telegram API request failed";
    throw new Error(description);
  }
  return data;
}

async function ensureCallbackWebhook() {
  if (!SUPABASE_URL || !WEBHOOK_SECRET) throw new Error("Webhook configuration unavailable");
  await telegram("setWebhook", {
    url: `${SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`,
    secret_token: WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false,
  });
}

async function callGeminiModel(
  model: string,
  systemText: string,
  userText: string,
  jsonMode: boolean,
  thinkingLevel?: "low" | "medium" | "high",
) {
  if (!GEMINI_API_KEY) throw new Error("Missing GEMINI_API_KEY");
  const generationConfig: Record<string, unknown> = {
    temperature: jsonMode ? 0 : 0.45,
    maxOutputTokens: jsonMode ? 2048 : 8192,
  };
  if (thinkingLevel && !model.includes("lite")) generationConfig.thinkingConfig = { thinkingLevel };
  if (jsonMode) generationConfig.responseMimeType = "application/json";

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": GEMINI_API_KEY,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: "user", parts: [{ text: userText }] }],
      generationConfig,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${model}: ${data?.error?.message || `Gemini API error ${res.status}`}`);
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((p: any) => typeof p?.text === "string" ? p.text : "").join("").trim()
    : "";
  if (!text) throw new Error(`${model}: Gemini returned no text`);
  return text;
}

async function geminiWithFallback(
  models: string[],
  systemText: string,
  userText: string,
  jsonMode = false,
  thinkingLevel?: "low" | "medium" | "high",
) {
  const errors: string[] = [];
  for (const model of models) {
    try {
      return { text: await callGeminiModel(model, systemText, userText, jsonMode, thinkingLevel), model };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("Gemini model failed", message);
      errors.push(message);
    }
  }
  throw new Error(`All Gemini models failed: ${errors.join(" | ")}`);
}

async function routeMessage(userText: string): Promise<Route> {
  const system = `Eres el enrutador privado de Paco Mitiquín para Mítico Baby. Fecha/hora actual en Madrid: ${madridNowText()}.
Devuelve SOLO JSON válido con: action, date, modality, student_name, level, age, reply.
Acciones permitidas:
- list_groups: grupos, horarios, número de alumnos o grupos de un día.
- find_student: buscar datos básicos de un alumno concreto.
- recommend_group: recomendar dónde encaja un alta por edad, nivel, modalidad y día.
- pending_reports: reportes pendientes, quién debe reportar o qué reportes faltan.
- attendance_summary: asistencia, presentes, ausentes o pendientes de asistencia.
- coach_confirmations: entrenadores que han confirmado/no confirmado grupos.
- level_reviews: cambios o discrepancias de nivel entre reportes y nivel actual; revisiones de bajadas/subidas.
- incidents: incidencias o problemas reflejados en reportes.
- operational_summary: resumen de problemas o pendientes operativos de un día.
- unsupported_internal: datos internos fuera de esas herramientas, especialmente operaciones de escritura.
- general: conversación general o asesoramiento sin necesidad de consultar datos.
Reglas:
- Resuelve fechas relativas a YYYY-MM-DD. Un día de semana sin 'hoy' es la próxima ocurrencia futura; 'hoy' es fecha actual.
- Si el usuario dice 'esta semana', NO la reduzcas a hoy. Para pending_reports deja date=null; la función aplicará lunes-domingo.
- modality solo BABY u OCIO si se indica claramente; si falta, null.
- level conserva INICIACION, A, A+, B, B+, C, C+, D o D+.
- student_name solo para nombres de alumnos.
- No inventes datos internos ni afirmes que se ha modificado nada.`;

  const { text } = await geminiWithFallback(ROUTER_MODELS, system, userText, true);
  try {
    const parsed = JSON.parse(text);
    const ageValue = parsed.age === null || parsed.age === undefined || parsed.age === "" ? null : Number(parsed.age);
    return {
      action: parsed.action || "general",
      date: parsed.date ?? null,
      modality: parsed.modality ?? null,
      student_name: parsed.student_name ?? null,
      level: parsed.level ?? null,
      age: ageValue !== null && Number.isFinite(ageValue) ? ageValue : null,
      reply: parsed.reply ?? null,
    } as Route;
  } catch {
    return { action: "general", reply: null };
  }
}

async function generalAnswer(userText: string) {
  const system = "Eres Paco Mitiquín, asistente privado de José para Mítico Baby. Actúa como asesor operativo experto y exigente: analiza riesgos, contradicciones y alternativas antes de responder. Responde en español de España, claro y profesional. Tienes herramientas internas de SOLO LECTURA para grupos, alumnos, recomendaciones de encaje, reportes pendientes, asistencia, confirmaciones de entrenadores, revisiones de nivel e incidencias. No puedes modificar datos ni fingir acciones. Si necesitas datos internos, no los inventes.";
  return await geminiWithFallback(ADVISOR_MODELS, system, userText, false, "high");
}

async function dbGet(table: string, params: Record<string, string>) {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) throw new Error("Database read configuration unavailable");
  const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url, {
    method: "GET",
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      Accept: "application/json",
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Read error ${table}: ${res.status} ${text.slice(0, 180)}`);
  return text ? JSON.parse(text) : [];
}

async function loadLevels() {
  const rows = await dbGet("niveles", { select: "id,codigo,orden,activo", activo: "eq.true", order: "orden.asc" });
  const byId = new Map<string, { code: string; order: number }>();
  const byCode = new Map<string, { id: string; code: string; order: number }>();
  for (const r of rows) {
    const item = { code: String(r.codigo), order: Number(r.orden) };
    byId.set(String(r.id), item);
    byCode.set(normalize(String(r.codigo)), { id: String(r.id), ...item });
  }
  return { byId, byCode };
}

async function getGroupSummaries(date?: string | null, modality?: string | null): Promise<GroupSummary[]> {
  const today = madridToday();
  const sessionParams: Record<string, string> = {
    select: "id,fecha,hora_inicio,hora_fin,lugar,modalidad_id",
    order: "fecha.asc,hora_inicio.asc",
    limit: "120",
  };
  if (date) sessionParams.fecha = `eq.${date}`;
  else {
    sessionParams.fecha = `gte.${today}`;
    sessionParams.and = `(fecha.lte.${addDays(today, 14)})`;
  }

  const [sessions, modalities, levelData] = await Promise.all([
    dbGet("sesiones", sessionParams),
    dbGet("modalidades", { select: "id,codigo,nombre,activa", activa: "eq.true" }),
    loadLevels(),
  ]);
  const modalityMap = new Map(modalities.map((m: any) => [String(m.id), String(m.codigo)]));
  let filteredSessions = sessions;
  if (modality) {
    const wanted = normalize(modality);
    filteredSessions = sessions.filter((s: any) => normalize(modalityMap.get(String(s.modalidad_id)) || "") === wanted);
  }
  if (!filteredSessions.length) return [];

  const sessionIds = filteredSessions.map((s: any) => String(s.id));
  const groups = await dbGet("grupos", {
    select: "id,sesion_id,modalidad_id,nombre_grupo,nivel_grupo,pista,estado,ratio_ok,excepcion_ratio,publicado,cancelado",
    sesion_id: `in.(${sessionIds.join(",")})`,
    cancelado: "eq.false",
  });
  if (!groups.length) return [];

  const groupIds = groups.map((g: any) => String(g.id));
  const [memberships, assignments] = await Promise.all([
    dbGet("grupo_alumnos", { select: "grupo_id,alumno_id,orden", grupo_id: `in.(${groupIds.join(",")})`, order: "orden.asc" }),
    dbGet("asignaciones_entrenadores", { select: "grupo_id,entrenador_id,estado_confirmacion", grupo_id: `in.(${groupIds.join(",")})` }),
  ]);
  const studentIds = [...new Set(memberships.map((m: any) => String(m.alumno_id)).filter(Boolean))];
  const trainerIds = [...new Set(assignments.map((a: any) => String(a.entrenador_id)).filter(Boolean))];
  const students = studentIds.length ? await dbGet("alumnos", { select: "id,fecha_nacimiento,nivel_actual_id,nivel_estimado_id,activo", id: `in.(${studentIds.join(",")})` }) : [];
  const trainers = trainerIds.length ? await dbGet("entrenadores", { select: "id,nombre_completo,activo", id: `in.(${trainerIds.join(",")})` }) : [];

  const sessionMap = new Map(filteredSessions.map((s: any) => [String(s.id), s]));
  const studentMap = new Map(students.map((s: any) => [String(s.id), s]));
  const trainerMap = new Map(trainers.map((t: any) => [String(t.id), t]));
  const membersByGroup = new Map<string, any[]>();
  for (const m of memberships) {
    const key = String(m.grupo_id);
    const arr = membersByGroup.get(key) || [];
    arr.push(m);
    membersByGroup.set(key, arr);
  }
  const assByGroup = new Map<string, any[]>();
  for (const a of assignments) {
    const key = String(a.grupo_id);
    const arr = assByGroup.get(key) || [];
    arr.push(a);
    assByGroup.set(key, arr);
  }

  return groups.map((g: any) => {
    const session = sessionMap.get(String(g.sesion_id));
    const ms = membersByGroup.get(String(g.id)) || [];
    const levelCodes: string[] = [];
    const levelOrders: number[] = [];
    const ages: number[] = [];
    for (const m of ms) {
      const st = studentMap.get(String(m.alumno_id));
      if (!st) continue;
      const levelId = st.nivel_actual_id || st.nivel_estimado_id;
      const level = levelId ? levelData.byId.get(String(levelId)) : null;
      if (level) {
        levelCodes.push(level.code);
        levelOrders.push(level.order);
      }
      const age = ageOnDate(st.fecha_nacimiento, String(session?.fecha || date || today));
      if (age !== null) ages.push(age);
    }
    return {
      id: String(g.id),
      date: String(session?.fecha || ""),
      start: String(session?.hora_inicio || ""),
      end: String(session?.hora_fin || ""),
      modality: String(modalityMap.get(String(g.modalidad_id)) || modalityMap.get(String(session?.modalidad_id)) || ""),
      name: String(g.nombre_grupo || "Grupo"),
      groupLevel: g.nivel_grupo ? String(g.nivel_grupo) : null,
      pista: g.pista ? String(g.pista) : null,
      status: g.estado ? String(g.estado) : null,
      published: typeof g.publicado === "boolean" ? g.publicado : null,
      ratioOk: typeof g.ratio_ok === "boolean" ? g.ratio_ok : null,
      ratioException: typeof g.excepcion_ratio === "boolean" ? g.excepcion_ratio : null,
      count: ms.length,
      levelCodes,
      levelOrders,
      ages,
      trainers: (assByGroup.get(String(g.id)) || []).map((a: any) => ({
        name: String(trainerMap.get(String(a.entrenador_id))?.nombre_completo || "Entrenador sin ficha"),
        confirmation: a.estado_confirmacion ? String(a.estado_confirmacion) : null,
      })),
    } as GroupSummary;
  }).sort((a: GroupSummary, b: GroupSummary) => `${a.date} ${a.start} ${a.name}`.localeCompare(`${b.date} ${b.start} ${b.name}`));
}

function levelDistribution(codes: string[]) {
  if (!codes.length) return "sin nivel registrado";
  const counts = new Map<string, number>();
  for (const c of codes) counts.set(c, (counts.get(c) || 0) + 1);
  return [...counts.entries()].map(([c, n]) => n > 1 ? `${c}×${n}` : c).join(", ");
}

function trainerText(trainers: { name: string; confirmation: string | null }[]) {
  if (!trainers.length) return "sin entrenador asignado";
  return trainers.map(t => `${t.name}${t.confirmation ? ` (${t.confirmation})` : ""}`).join(" / ");
}

async function answerGroups(date?: string | null, modality?: string | null) {
  const groups = await getGroupSummaries(date, modality);
  if (!groups.length) return date ? `No encuentro grupos no cancelados para el ${fmtDate(date)}${modality ? ` en ${modality}` : ""}.` : "No encuentro grupos programados en los próximos 14 días.";
  const byDate = new Map<string, GroupSummary[]>();
  for (const g of groups) {
    const arr = byDate.get(g.date) || [];
    arr.push(g);
    byDate.set(g.date, arr);
  }
  const chunks: string[] = [];
  for (const [day, dayGroups] of byDate) {
    chunks.push(`📅 ${fmtDate(day)}`);
    for (const g of dayGroups) chunks.push(`• ${g.modality} ${fmtTime(g.start)} · ${g.name} — ${g.count} alumnos · ${levelDistribution(g.levelCodes)} · ${g.pista || "pista sin indicar"} · ${trainerText(g.trainers)}`);
  }
  return chunks.join("\n");
}

async function answerStudent(studentName?: string | null) {
  if (!studentName || studentName.trim().length < 2) return "Dime el nombre del alumno que quieres consultar.";
  const [students, levelData] = await Promise.all([
    dbGet("alumnos", { select: "id,nombre_completo,fecha_nacimiento,nivel_actual_id,nivel_estimado_id,activo,seccion_principal", activo: "eq.true", limit: "500" }),
    loadLevels(),
  ]);
  const target = normalize(studentName);
  const tokens = target.split(" ").filter(Boolean);
  const ranked = students.map((s: any) => {
    const name = normalize(String(s.nombre_completo || ""));
    let score = 0;
    if (name === target) score = 100;
    else if (name.startsWith(target)) score = 80;
    else if (name.includes(target)) score = 70;
    else if (tokens.length && tokens.every(t => name.includes(t))) score = 60;
    else score = tokens.reduce((acc, t) => acc + (name.includes(t) ? 10 : 0), 0);
    return { s, score };
  }).filter((x: any) => x.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 5);

  if (!ranked.length) return `No encuentro ningún alumno activo que coincida con “${studentName}”.`;
  const today = madridToday();
  const lines = ranked.map((x: any) => {
    const s = x.s;
    const current = s.nivel_actual_id ? levelData.byId.get(String(s.nivel_actual_id))?.code : null;
    const estimated = s.nivel_estimado_id ? levelData.byId.get(String(s.nivel_estimado_id))?.code : null;
    const age = ageOnDate(s.fecha_nacimiento, today);
    const level = current || estimated || "sin nivel";
    const source = current ? "actual" : estimated ? "estimado" : "";
    return `• ${s.nombre_completo} — ${age !== null ? `${age} años` : "edad sin registrar"} · nivel ${level}${source ? ` (${source})` : ""} · ${formatSection(s.seccion_principal)}`;
  });
  return ranked.length === 1 ? `He encontrado:\n${lines[0]}` : `He encontrado varias coincidencias:\n${lines.join("\n")}`;
}

function groupFallbackLevelOrder(groupLevel: string | null, byCode: Map<string, { id: string; code: string; order: number }>) {
  if (!groupLevel) return null;
  const norm = normalize(groupLevel);
  const codes = [...byCode.keys()].sort((a, b) => b.length - a.length);
  const found = codes.find(code => norm.split(" ").includes(code) || norm.includes(code));
  return found ? byCode.get(found)?.order ?? null : null;
}

function explainWinner(first: any, second: any) {
  if (!second) return "Es la opción compatible disponible con mejor encaje conjunto de nivel y edad.";
  const reasons: string[] = [];
  if (first.levelDistance + 0.25 < second.levelDistance) reasons.push("encaja mejor por nivel");
  if (first.ageDistance + 0.75 < second.ageDistance) reasons.push("la edad está más próxima al grupo");
  if (first.g.count + 1 < second.g.count) reasons.push("tiene menos carga actual");
  if (!reasons.length) reasons.push("ofrece el mejor equilibrio conjunto entre nivel, edad y carga del grupo");
  return reasons.join(" y ") + ".";
}

async function answerRecommendation(route: Route) {
  if (!route.date) return "Dime el día o la fecha para poder comparar los grupos reales de esa jornada.";
  if (!route.level) return "Dime el nivel del niño (por ejemplo B+, C o D) para poder recomendarte grupo.";
  if (!route.age || route.age < 2 || route.age > 20) return "Dime la edad del niño para poder comparar también el encaje por edad.";

  const [allGroups, levelData] = await Promise.all([getGroupSummaries(route.date, null), loadLevels()]);
  if (!allGroups.length) return `No encuentro grupos no cancelados para el ${fmtDate(route.date)}.`;
  const availableModalities = [...new Set(allGroups.map(g => normalize(g.modality)).filter(Boolean))];
  if (!route.modality && availableModalities.length > 1) return "Antes de recomendarte grupo necesito saber si es Baby u Ocio.";

  const selectedModality = route.modality ? normalize(route.modality) : availableModalities[0] || null;
  let groups = selectedModality ? allGroups.filter(g => normalize(g.modality) === selectedModality) : allGroups;
  if (!groups.length) return `No encuentro grupos de ${route.modality || "esa modalidad"} para el ${fmtDate(route.date)}.`;
  groups = groups.filter(g => g.ratioOk !== false);
  if (!groups.length) return `Hay grupos de ${route.modality || selectedModality || "esa modalidad"} el ${fmtDate(route.date)}, pero ninguno está marcado con ratio válido. No te recomiendo meter al niño sin revisarlo manualmente.`;

  const target = levelData.byCode.get(normalize(route.level).replace("INICIACIÓN", "INICIACION"));
  if (!target) return `No reconozco el nivel “${route.level}”.`;
  const ranked = groups.map(g => {
    const groupLevel = median(g.levelOrders) ?? groupFallbackLevelOrder(g.groupLevel, levelData.byCode);
    const avgAge = average(g.ages);
    const levelDistance = groupLevel === null ? 3 : Math.abs(target.order - groupLevel);
    const ageDistance = avgAge === null ? 3 : Math.abs(route.age! - avgAge);
    const score = levelDistance * 3 + Math.min(ageDistance, 8) * 1.1 + g.count * 0.12;
    return { g, score, groupLevel, avgAge, levelDistance, ageDistance };
  }).sort((a, b) => a.score - b.score).slice(0, 3);

  const lines = ranked.map((r, i) => {
    const ageText = r.avgAge === null ? "edad media sin datos" : `edad media ${r.avgAge.toFixed(1).replace(".0", "")} años`;
    const levelFit = r.levelDistance === 0 ? "nivel muy compatible" : r.levelDistance <= 1 ? "nivel cercano" : `diferencia de ${r.levelDistance} escalones de nivel`;
    const ageFit = r.ageDistance <= 1.5 ? "edad muy compatible" : r.ageDistance <= 3 ? "edad razonablemente próxima" : "edad bastante distinta al grupo";
    return `${i + 1}. ${r.g.modality} ${fmtTime(r.g.start)} · ${r.g.name}\n   ${r.g.count} alumnos · ${levelDistribution(r.g.levelCodes)} · ${ageText} · ${trainerText(r.g.trainers)}\n   Encaje: ${levelFit}; ${ageFit}; ratio OK`;
  });
  return `Para un niño de ${route.age} años, nivel ${target.code}, en ${route.modality || ranked[0]?.g.modality || selectedModality} el ${fmtDate(route.date)}:\n\n${lines.join("\n\n")}\n\nPor qué pongo la opción 1 por delante: ${explainWinner(ranked[0], ranked[1])}\n\nEs una recomendación: no he movido ni creado ningún alumno.`;
}

async function answerPendingReports(date?: string | null, currentWeek = false) {
  const params: Record<string, string> = {
    select: "fecha,hora_inicio,hora_fin,modalidad,nombre_grupo,entrenador,alumno,estado_asistencia,estado_reporte",
    estado_reporte: "eq.Falta reporte",
    order: "fecha.asc,hora_inicio.asc,entrenador.asc,nombre_grupo.asc,alumno.asc",
    limit: "150",
  };

  let range: { start: string; end: string } | null = null;
  if (currentWeek) {
    range = currentWeekRange();
    params.fecha = `gte.${range.start}`;
    params.and = `(fecha.lte.${range.end})`;
  } else if (date) {
    params.fecha = `eq.${date}`;
  }

  const rows = await dbGet("v_alumnos_reporte_entrenador_app", params);
  if (!rows.length) {
    if (range) return `No hay reportes pendientes esta semana (${fmtDate(range.start)}–${fmtDate(range.end)}).`;
    return date ? `No hay reportes pendientes para el ${fmtDate(date)}.` : "No hay reportes pendientes ahora mismo.";
  }

  if (range) {
    const grouped = new Map<string, any[]>();
    for (const r of rows) {
      const key = `${r.fecha}|${r.hora_inicio}|${r.entrenador}|${r.modalidad}|${r.nombre_grupo}`;
      const arr = grouped.get(key) || [];
      arr.push(r);
      grouped.set(key, arr);
    }

    const lines: string[] = [
      `📝 Reportes pendientes esta semana (${rows.length})`,
      `${fmtDate(range.start)}–${fmtDate(range.end)}`,
    ];

    let lastDate = "";
    for (const entries of grouped.values()) {
      const first = entries[0];
      const day = String(first.fecha);
      if (day !== lastDate) {
        lines.push(`\n📅 ${weekdayLabel(day)} ${fmtDate(day)}`);
        lastDate = day;
      }
      lines.push(`• ${fmtTime(first.hora_inicio)} · ${first.entrenador || "Sin entrenador"} · ${first.modalidad} · ${first.nombre_grupo} — ${entries.length} reporte${entries.length === 1 ? "" : "s"}`);
      lines.push(`  ${entries.map((x: any) => String(x.alumno)).join(", ")}`);
    }
    return lines.join("\n");
  }

  const byCoach = new Map<string, any[]>();
  for (const r of rows) {
    const coach = String(r.entrenador || "Sin entrenador");
    const arr = byCoach.get(coach) || [];
    arr.push(r);
    byCoach.set(coach, arr);
  }
  const lines: string[] = [`📝 Reportes pendientes (${rows.length})`];
  for (const [coach, coachRows] of byCoach) {
    lines.push(`\n${coach}: ${coachRows.length}`);
    for (const r of coachRows) lines.push(`• ${fmtDate(String(r.fecha))} ${fmtTime(r.hora_inicio)} · ${r.modalidad} · ${r.nombre_grupo} · ${r.alumno}`);
  }
  return lines.join("\n");
}

async function answerAttendance(date?: string | null) {
  const targetDate = date || madridToday();
  const rows = await dbGet("v_grupo_alumnos_asistencia_app", {
    select: "fecha,hora_inicio,modalidad,nombre_grupo,alumno,estado_asistencia",
    fecha: `eq.${targetDate}`,
    order: "hora_inicio.asc,nombre_grupo.asc,alumno.asc",
    limit: "200",
  });
  if (!rows.length) return `No encuentro alumnos en grupos para el ${fmtDate(targetDate)}.`;

  const groups = new Map<string, any>();
  for (const r of rows) {
    const key = `${r.modalidad}|${r.hora_inicio}|${r.nombre_grupo}`;
    if (!groups.has(key)) groups.set(key, { modalidad: r.modalidad, hora: r.hora_inicio, nombre: r.nombre_grupo, total: 0, present: 0, absent: [], pending: [], other: [] });
    const g = groups.get(key);
    g.total++;
    const state = normalize(String(r.estado_asistencia || "PENDIENTE"));
    if (state === "PRESENTE") g.present++;
    else if (state === "AUSENTE") g.absent.push(String(r.alumno));
    else if (state === "PENDIENTE") g.pending.push(String(r.alumno));
    else g.other.push(`${r.alumno} (${r.estado_asistencia || "sin estado"})`);
  }

  const lines: string[] = [`📋 Asistencia ${fmtDate(targetDate)}`];
  for (const g of groups.values()) {
    let detail = `${g.present}/${g.total} presentes`;
    if (g.absent.length) detail += ` · ${g.absent.length} ausente${g.absent.length > 1 ? "s" : ""}: ${g.absent.join(", ")}`;
    if (g.pending.length) detail += ` · ${g.pending.length} pendiente${g.pending.length > 1 ? "s" : ""} de marcar`;
    if (g.other.length) detail += ` · ${g.other.join(", ")}`;
    lines.push(`• ${g.modalidad} ${fmtTime(g.hora)} · ${g.nombre}: ${detail}`);
  }
  return lines.join("\n");
}

async function answerCoachConfirmations(date?: string | null) {
  const targetDate = date || madridToday();
  const groups = await getGroupSummaries(targetDate, null);
  if (!groups.length) return `No encuentro grupos para el ${fmtDate(targetDate)}.`;
  const issues: string[] = [];
  for (const g of groups) {
    if (!g.trainers.length) issues.push(`• ${g.modality} ${fmtTime(g.start)} · ${g.name}: SIN ENTRENADOR ASIGNADO`);
    else {
      for (const t of g.trainers) if (normalize(t.confirmation || "") !== "CONFIRMADO") issues.push(`• ${g.modality} ${fmtTime(g.start)} · ${g.name}: ${t.name} — ${t.confirmation || "sin confirmar"}`);
    }
  }
  if (!issues.length) return `Todos los entrenadores asignados del ${fmtDate(targetDate)} figuran como Confirmado.`;
  return `⚠️ Confirmaciones a revisar ${fmtDate(targetDate)}:\n${issues.join("\n")}`;
}

async function answerLevelReviews(date?: string | null) {
  const params: Record<string, string> = {
    select: "alumno_id,fecha,nivel_id,updated_at,created_at",
    order: "fecha.desc,updated_at.desc,created_at.desc",
    limit: "250",
  };
  if (date) params.fecha = `eq.${date}`;
  else params.fecha = `gte.${addDays(madridToday(), -7)}`;
  const reports = await dbGet("reportes", params);
  if (!reports.length) return date ? `No hay reportes para revisar el ${fmtDate(date)}.` : "No hay reportes de los últimos 7 días para revisar.";

  const latest = new Map<string, any>();
  for (const r of reports) if (!latest.has(String(r.alumno_id))) latest.set(String(r.alumno_id), r);
  const ids = [...latest.keys()];
  const [students, levelData] = await Promise.all([
    dbGet("alumnos", { select: "id,nombre_completo,nivel_actual_id", id: `in.(${ids.join(",")})` }),
    loadLevels(),
  ]);
  const studentMap = new Map(students.map((s: any) => [String(s.id), s]));
  const changes: any[] = [];
  for (const [studentId, r] of latest) {
    const s = studentMap.get(studentId);
    if (!s || !s.nivel_actual_id || !r.nivel_id) continue;
    const current = levelData.byId.get(String(s.nivel_actual_id));
    const reported = levelData.byId.get(String(r.nivel_id));
    if (!current || !reported || current.order === reported.order) continue;
    changes.push({ name: s.nombre_completo, date: r.fecha, current, reported, diff: reported.order - current.order });
  }
  changes.sort((a, b) => a.diff - b.diff);
  if (!changes.length) return date ? `No veo discrepancias entre nivel actual y nivel reportado el ${fmtDate(date)}.` : "No veo discrepancias entre el nivel actual y el último nivel reportado en los últimos 7 días.";

  const lines = changes.map(c => {
    const kind = c.diff < 0 ? `BAJADA ${Math.abs(c.diff)} escalón${Math.abs(c.diff) > 1 ? "es" : ""}` : `subida ${c.diff} escalón${c.diff > 1 ? "es" : ""}`;
    return `• ${c.name} · ${fmtDate(String(c.date))}: actual ${c.current.code} → reportado ${c.reported.code} · ${kind}`;
  });
  return `🔎 Revisiones de nivel (${changes.length}):\n${lines.join("\n")}\n\nSolo informo de discrepancias; no he cambiado ningún nivel.`;
}

async function answerIncidents(date?: string | null) {
  const params: Record<string, string> = {
    select: "alumno_id,grupo_id,entrenador_id,fecha,incidencia,incidencia_comentario",
    order: "fecha.desc,created_at.desc",
    limit: "100",
  };
  if (date) params.fecha = `eq.${date}`;
  else params.fecha = `gte.${addDays(madridToday(), -7)}`;
  const reports = await dbGet("reportes", params);
  const incidents = reports.filter((r: any) => {
    const v = normalize(String(r.incidencia || ""));
    return v && v !== "SIN INCIDENCIA";
  });
  if (!incidents.length) return date ? `No hay incidencias reportadas el ${fmtDate(date)}.` : "No hay incidencias reportadas en los últimos 7 días.";

  const studentIds = [...new Set(incidents.map((r: any) => String(r.alumno_id)).filter(Boolean))];
  const groupIds = [...new Set(incidents.map((r: any) => String(r.grupo_id)).filter(Boolean))];
  const trainerIds = [...new Set(incidents.map((r: any) => String(r.entrenador_id)).filter(Boolean))];
  const [students, groups, trainers] = await Promise.all([
    studentIds.length ? dbGet("alumnos", { select: "id,nombre_completo", id: `in.(${studentIds.join(",")})` }) : [],
    groupIds.length ? dbGet("grupos", { select: "id,nombre_grupo", id: `in.(${groupIds.join(",")})` }) : [],
    trainerIds.length ? dbGet("entrenadores", { select: "id,nombre_completo", id: `in.(${trainerIds.join(",")})` }) : [],
  ]);
  const sm = new Map(students.map((x: any) => [String(x.id), String(x.nombre_completo)]));
  const gm = new Map(groups.map((x: any) => [String(x.id), String(x.nombre_grupo)]));
  const tm = new Map(trainers.map((x: any) => [String(x.id), String(x.nombre_completo)]));
  const lines = incidents.map((r: any) => {
    const comment = r.incidencia_comentario ? ` · ${String(r.incidencia_comentario).slice(0, 180)}` : "";
    return `• ${fmtDate(String(r.fecha))} · ${sm.get(String(r.alumno_id)) || "Alumno"} · ${gm.get(String(r.grupo_id)) || "grupo"} · ${r.incidencia}${comment} · ${tm.get(String(r.entrenador_id)) || "entrenador sin identificar"}`;
  });
  return `🚩 Incidencias (${incidents.length}):\n${lines.join("\n")}`;
}

async function answerOperationalSummary(date?: string | null) {
  const targetDate = date || madridToday();
  const [attendanceRows, pendingRows, groups, incidentRows] = await Promise.all([
    dbGet("v_grupo_alumnos_asistencia_app", { select: "estado_asistencia", fecha: `eq.${targetDate}`, limit: "300" }),
    dbGet("v_alumnos_reporte_entrenador_app", { select: "estado_reporte", fecha: `eq.${targetDate}`, estado_reporte: "eq.Falta reporte", limit: "300" }),
    getGroupSummaries(targetDate, null),
    dbGet("reportes", { select: "incidencia", fecha: `eq.${targetDate}`, limit: "300" }),
  ]);
  const attendancePending = attendanceRows.filter((r: any) => normalize(String(r.estado_asistencia || "PENDIENTE")) === "PENDIENTE").length;
  const absent = attendanceRows.filter((r: any) => normalize(String(r.estado_asistencia || "")) === "AUSENTE").length;
  let confirmationProblems = 0;
  for (const g of groups) {
    if (!g.trainers.length) confirmationProblems++;
    else confirmationProblems += g.trainers.filter(t => normalize(t.confirmation || "") !== "CONFIRMADO").length;
  }
  const incidents = incidentRows.filter((r: any) => {
    const v = normalize(String(r.incidencia || ""));
    return v && v !== "SIN INCIDENCIA";
  }).length;

  const lines = [
    `📌 Resumen operativo ${fmtDate(targetDate)}`,
    `• Reportes pendientes: ${pendingRows.length}`,
    `• Asistencias pendientes de marcar: ${attendancePending}`,
    `• Ausencias marcadas: ${absent}`,
    `• Problemas de confirmación/asignación de entrenador: ${confirmationProblems}`,
    `• Incidencias reportadas: ${incidents}`,
  ];
  if (!pendingRows.length && !attendancePending && !confirmationProblems && !incidents) lines.push("\nNo veo bloqueos operativos relevantes en esos indicadores.");
  return lines.join("\n");
}

async function modalityChoicesFor(route: Route) {
  if (!route.date || !route.level || !route.age || route.modality) return [] as string[];
  const groups = await getGroupSummaries(route.date, null);
  return [...new Set(groups.map(g => normalize(g.modality)).filter(m => m === "BABY" || m === "OCIO"))];
}

function recommendationCallbackData(route: Route, modality: string) {
  return `rec|${route.date}|${normalize(route.level || "")}|${route.age}|${modality}`;
}

async function sendModalityChoice(chatId: number | string, route: Route, modalities: string[]) {
  await ensureCallbackWebhook();
  await telegram("sendMessage", {
    chat_id: chatId,
    text: `Antes de recomendarte grupo necesito saber la modalidad.\n\nNiño: ${route.age} años · nivel ${route.level} · ${route.date ? fmtDate(route.date) : "fecha sin indicar"}\n\nElige Baby u Ocio:`,
    reply_markup: {
      inline_keyboard: [modalities.map(m => ({
        text: m === "BABY" ? "👶 BABY" : "⛷️ OCIO",
        callback_data: recommendationCallbackData(route, m),
      }))],
    },
  });
}

async function handleCallbackQuery(callback: any) {
  const userId = callback?.from?.id;
  const chatId = callback?.message?.chat?.id;
  const chatType = callback?.message?.chat?.type;
  const data = typeof callback?.data === "string" ? callback.data : "";
  const callbackId = callback?.id;
  if (!userId || !chatId || !callbackId) return;
  if (String(userId) !== TELEGRAM_ADMIN_ID) {
    await telegram("answerCallbackQuery", { callback_query_id: callbackId, text: "Acceso denegado", show_alert: true });
    return;
  }
  if (chatType !== "private") {
    await telegram("answerCallbackQuery", { callback_query_id: callbackId, text: "Solo disponible en chat privado", show_alert: true });
    return;
  }
  if (!data.startsWith("rec|")) {
    await telegram("answerCallbackQuery", { callback_query_id: callbackId, text: "Acción no reconocida" });
    return;
  }
  const parts = data.split("|");
  if (parts.length !== 5) {
    await telegram("answerCallbackQuery", { callback_query_id: callbackId, text: "La recomendación ha caducado. Vuelve a preguntarme." });
    return;
  }
  const [, date, level, ageText, modality] = parts;
  const age = Number(ageText);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(age) || !["BABY", "OCIO"].includes(modality)) {
    await telegram("answerCallbackQuery", { callback_query_id: callbackId, text: "Datos de recomendación no válidos" });
    return;
  }
  await telegram("answerCallbackQuery", { callback_query_id: callbackId, text: `${modality} seleccionado` });
  await telegram("sendChatAction", { chat_id: chatId, action: "typing" });
  let answer: string;
  try {
    answer = await answerRecommendation({ action: "recommend_group", date, level, age, modality: modality as "BABY" | "OCIO" });
  } catch (error) {
    console.error("Recommendation callback error", error);
    answer = "He tenido un problema al calcular la recomendación. No he modificado ningún dato.";
  }
  if (answer.length > 3900) answer = `${answer.slice(0, 3890)}…`;
  await telegram("sendMessage", { chat_id: chatId, text: answer });
}

Deno.serve(async (req) => {
  try {
    if (!BOT_TOKEN || !WEBHOOK_SECRET || !GEMINI_API_KEY || !TELEGRAM_ADMIN_ID) return json({ ok: false, error: "Service unavailable" }, 503);
    if (req.method === "GET") return json({ ok: true, service: "Paco Mitiquín", status: "operational", access: "private", database: "read-only-expanded", advisor_primary_model: ADVISOR_MODELS[0], router_primary_model: ROUTER_MODELS[0] });
    if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

    const incomingSecret = req.headers.get("x-telegram-bot-api-secret-token");
    if (!incomingSecret || incomingSecret !== WEBHOOK_SECRET) return json({ ok: false, error: "Forbidden" }, 403);
    const update = await req.json();
    if (update?.callback_query) {
      await handleCallbackQuery(update.callback_query);
      return json({ ok: true });
    }

    const message = update?.message;
    const chatId = message?.chat?.id;
    const chatType = message?.chat?.type;
    const userId = message?.from?.id;
    const text = typeof message?.text === "string" ? message.text.trim() : "";
    if (!chatId || !userId) return json({ ok: true, ignored: true });
    if (String(userId) !== TELEGRAM_ADMIN_ID) {
      await telegram("sendMessage", { chat_id: chatId, text: "Acceso denegado." });
      return json({ ok: true, denied: true });
    }
    if (chatType !== "private") {
      await telegram("sendMessage", { chat_id: chatId, text: "Por seguridad, Paco Mitiquín solo funciona contigo en chat privado." });
      return json({ ok: true, private_chat_required: true });
    }
    if (!text) {
      await telegram("sendMessage", { chat_id: chatId, text: "De momento puedo trabajar por texto. Envíame un mensaje escrito." });
      return json({ ok: true });
    }

    if (text === "/miid") {
      await telegram("sendMessage", { chat_id: chatId, text: `Tu Telegram user_id autorizado es: ${userId}` });
      return json({ ok: true });
    }
    if (text === "/start" || text === "/ayuda") {
      await telegram("sendMessage", {
        chat_id: chatId,
        text: "Soy Paco Mitiquín ✅\n\nModo SOLO LECTURA ampliado. Puedo consultar:\n• grupos y alumnos\n• recomendaciones de encaje\n• reportes pendientes\n• asistencia\n• confirmaciones de entrenadores\n• revisiones/cambios de nivel\n• incidencias\n• resumen operativo del día\n\nTambién entiendo ‘esta semana’ para reportes pendientes como lunes-domingo.\n\nNo puedo modificar ningún dato.",
      });
      return json({ ok: true });
    }

    await telegram("sendChatAction", { chat_id: chatId, action: "typing" });
    let answer: string | null = null;
    try {
      const route = await routeMessage(text);
      if (route.action === "list_groups") answer = await answerGroups(route.date || null, route.modality || null);
      else if (route.action === "find_student") answer = await answerStudent(route.student_name || null);
      else if (route.action === "recommend_group") {
        const choices = await modalityChoicesFor(route);
        if (choices.length > 1) {
          await sendModalityChoice(chatId, route, choices);
          return json({ ok: true, awaiting_modality: true });
        }
        answer = await answerRecommendation(route);
      } else if (route.action === "pending_reports") answer = await answerPendingReports(asksCurrentWeek(text) ? null : (route.date || null), asksCurrentWeek(text));
      else if (route.action === "attendance_summary") answer = await answerAttendance(route.date || null);
      else if (route.action === "coach_confirmations") answer = await answerCoachConfirmations(route.date || null);
      else if (route.action === "level_reviews") answer = await answerLevelReviews(route.date || null);
      else if (route.action === "incidents") answer = await answerIncidents(route.date || null);
      else if (route.action === "operational_summary") answer = await answerOperationalSummary(route.date || null);
      else if (route.action === "unsupported_internal") answer = route.reply || "Esa operación todavía no está habilitada. Paco sigue en modo solo lectura.";
      else if (route.reply) answer = route.reply;
      else {
        const result = await generalAnswer(text);
        answer = result.text;
        console.log("Paco advisor model used", result.model);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error("Paco processing error", msg);
      answer = msg.includes("Read error") ? "He tenido un problema leyendo los datos de Mítico. No he modificado ningún dato." : "He tenido un problema con la IA. Telegram y Mítico siguen intactos. Prueba otra vez en unos segundos.";
    }

    if (!answer) answer = "No he podido preparar una respuesta. No he modificado ningún dato.";
    if (answer.length > 3900) answer = `${answer.slice(0, 3890)}…`;
    await telegram("sendMessage", { chat_id: chatId, text: answer });
    return json({ ok: true });
  } catch (error) {
    console.error("mitico-telegram-ai-dev error", error instanceof Error ? error.message : String(error));
    return json({ ok: false, error: "Internal error" }, 500);
  }
});
