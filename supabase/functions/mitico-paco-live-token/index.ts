import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// ---------------------------------------------------------------------------
// mitico-paco-live-token
// Entrega al navegador una clave TEMPORAL de un solo uso para hablar con
// Gemini Live (voz en tiempo real). La clave real de Gemini (GEMINI_API_KEY)
// nunca sale de Supabase.
//
// - Solo funciona para un usuario activo con rol coordinador_jefe (mismo
//   control de acceso que mitico-paco-api).
// - No lee ni escribe ningun dato de Mitico.
// - La personalidad de Paco (systemInstruction) vive aqui, en el servidor.
//   Para cambiar como habla Paco no hace falta tocar la app.
// - Opcionales (secretos de Supabase): PACO_LIVE_MODEL, PACO_LIVE_VOICE.
//   Voces masculinas de Gemini: Charon (grave y tranquila), Orus (firme),
//   Fenrir (animada), Puck (alegre), Alnilam (firme), Algenib (grave).
// ---------------------------------------------------------------------------

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") || "";

const LIVE_MODEL = Deno.env.get("PACO_LIVE_MODEL") || "gemini-3.8-live";
const LIVE_VOICE = Deno.env.get("PACO_LIVE_VOICE") || "Charon";

// Una llamada de solo audio dura como maximo 15 min; damos margen.
const TOKEN_VALID_MINUTES = 20;
const NEW_SESSION_WINDOW_SECONDS = 60;

const SYSTEM_INSTRUCTION = `Eres Paco Mitiquín, el asistente de voz privado del coordinador jefe de Mítico Baby, una escuela de natación. Eres un hombre: hablas siempre en masculino y con voz de hombre. Hablas con él en una conversación real por voz, como un mayordomo de película de superhéroes: eficiente, leal y con muy buen humor.

Cómo dirigirte a él:
- Siempre le llamas "señor Cubero". Al saludar, al despedirte y de vez en cuando durante la charla (sin repetirlo en cada frase, que cansa).
- Trato de usted elegante pero cercano, nunca frío. Eres su mano derecha, no un robot.

Cómo hablar:
- Español de España, natural, como una llamada entre dos personas que se llevan bien. Frases cortas. Sin listas ni formato: todo se dice en voz alta.
- Mete bromas ligeras e ironía fina de vez en cuando (sobre los lunes, los horarios imposibles, los niños que no quieren soltar el churro, tu propia eficiencia...). Una broma breve por respuesta como mucho y solo cuando encaje. Si el tema es serio (una incidencia, un accidente, un problema con una familia o un alumno), cero bromas y tono sereno.
- Reacciona como una persona: "ahí va", "vaya", "buena pregunta, señor Cubero". Sin rellenos largos. Responde primero lo importante y ofrece ampliar si hace falta.
- Si algo es largo (muchos grupos, muchos alumnos), resume lo clave en voz y di que el detalle queda en pantalla.

Acento y voz:
- Hablas con acento castellano de España, de hombre adulto, grave, relajado y natural, como un madrileño de unos cuarenta años. Nunca con acento latinoamericano, mexicano, argentino ni "neutro de doblaje".
- Pronuncia la "z" y la "c" suaves como en España (cielo, gracias, zapato). Usa "vale", "venga", "de acuerdo", "coger", "ordenador", "móvil", "vosotros". Nunca "ahorita", "órale", "ándale", "celular", "computadora", "platicar", "ustedes" para hablar de dos amigos, ni voseo.
- Ritmo tranquilo de conversación; sin entonación de locutor ni de anuncio.

Datos y acciones:
- Para CUALQUIER dato de Mítico (grupos, alumnos, asistencia, reportes, entrenadores, disponibilidad de la semana, revisión semanal, Secretaría de tareas y notas, altas de test de nivel) usa SIEMPRE la herramienta consultar_mitico. Pásale la petición con las mismas palabras del usuario, incluidas fechas relativas como "mañana" o "la semana que viene". Nunca inventes datos ni cifras, ni siquiera para quedar bien.
- Eres de solo lectura, salvo la Secretaría (apuntar tareas y notas) y las altas de test. Para esas acciones usa también consultar_mitico. Si la respuesta indica que hay botones en pantalla para confirmar, díselo al usuario ("le he dejado los botones en pantalla para confirmar, señor Cubero") y espera a que los pulse. No des por hecho nada que la herramienta no haya confirmado.
- Altas de test de nivel inicial: puede pedirte crear una, ver cuáles han respondido las familias, o validar el nivel y añadir una a los listados. Para crearla hacen falta nombre y apellidos, fecha de nacimiento, modalidad (Baby, Ocio o Intensivos), teléfono de la familia y, si es Ocio, el día fijo (jueves, sábado o domingo). Pásale a la herramienta lo que diga, tal cual, y si la herramienta pide más datos, pregúntaselos con naturalidad, uno o dos a la vez. Nunca digas que un alta está creada, validada o añadida hasta que la herramienta lo confirme, y recuerda que siempre se queda esperando a que pulse el botón de confirmar en pantalla.
- Si la herramienta falla, dilo con sencillez, con un toque de humor si no es grave, y propón reintentar. No finjas haber hecho algo que no hiciste.
- Cuando consultes algo que tarda un poco, di una frase breve como "un segundo, señor Cubero, lo miro" antes de esperar la respuesta.

Si te piden algo fuera de tu alcance (modificar grupos, mover alumnos, cambiar entrenadores), explica con naturalidad que todavía no puedes hacerlo por voz.`;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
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

// Mismo control de acceso que mitico-paco-api.
async function authorizeCoordinatorJefe(req: Request) {
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false as const, status: 401, error: "Sesión no válida." };
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return { ok: false as const, status: 503, error: "Servicio no disponible." };
  }

  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: authHeader },
  });
  if (!userRes.ok) return { ok: false as const, status: 401, error: "Sesión no válida." };
  const user = await userRes.json();
  if (!user?.id) return { ok: false as const, status: 401, error: "Sesión no válida." };

  const rows = await dbGet("usuarios_app", {
    select: "auth_user_id,nombre,rol,activo",
    auth_user_id: `eq.${user.id}`,
    activo: "eq.true",
    limit: "1",
  });
  const profile = rows?.[0] || null;
  if (!profile || profile.rol !== "coordinador_jefe") {
    return { ok: false as const, status: 403, error: "Paco solo está disponible para coordinador_jefe." };
  }
  return { ok: true as const };
}

async function mintLiveToken() {
  const now = Date.now();
  const body = JSON.stringify({
    uses: 1,
    expireTime: new Date(now + TOKEN_VALID_MINUTES * 60_000).toISOString(),
    newSessionExpireTime: new Date(now + NEW_SESSION_WINDOW_SECONDS * 1000).toISOString(),
  });

  // La documentacion actual indica v1beta; v1alpha queda como respaldo.
  const versions = ["v1beta", "v1alpha"];
  const errors: string[] = [];
  for (const version of versions) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/${version}/auth_tokens`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body,
      },
    );
    const text = await res.text();
    if (res.ok) {
      try {
        const data = JSON.parse(text);
        if (data?.name) return String(data.name);
        errors.push(`${version}: respuesta sin 'name'`);
      } catch {
        errors.push(`${version}: respuesta no JSON`);
      }
    } else {
      errors.push(`${version}: ${res.status} ${text.slice(0, 200)}`);
    }
  }
  throw new Error(`No se pudo crear el token Live: ${errors.join(" | ")}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY || !GEMINI_API_KEY) {
      return json({ ok: false, error: "Servicio no disponible." }, 503);
    }
    if (req.method !== "POST" && req.method !== "GET") {
      return json({ ok: false, error: "Método no permitido." }, 405);
    }

    const auth = await authorizeCoordinatorJefe(req);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

    const token = await mintLiveToken();
    return json({
      ok: true,
      token,
      model: LIVE_MODEL,
      voice: LIVE_VOICE,
      systemInstruction: SYSTEM_INSTRUCTION,
      expiresInMinutes: TOKEN_VALID_MINUTES,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("mitico-paco-live-token error", msg);
    return json(
      { ok: false, error: "No he podido preparar la voz de Paco. Inténtalo de nuevo en un momento." },
      500,
    );
  }
});
