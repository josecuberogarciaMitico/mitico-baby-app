// Edge Function «mitico-copia-ahora» (11/12/2026).
// Botón «Hacer copia ahora» de «Salud de la app» (solo coordinador jefe).
//
//   { accion: 'estado' }  -> últimas ejecuciones de la copia en GitHub
//   { accion: 'lanzar' }  -> lanza la copia (si no hay ya una en marcha)
//
// Usa el secreto de Supabase GITHUB_COPIAS_TOKEN: un token de GitHub de grano
// fino, solo para el repositorio de la app y solo con permiso «Actions: read and
// write». No puede leer ni cambiar el código. Nunca llega a la app.
// No lee ni escribe ningún dato de Supabase salvo comprobar el rol de quien llama.

const REPO = 'josecuberogarciamitico/mitico-baby-app';
const WORKFLOW = 'copia-seguridad-nocturna.yml';
const GITHUB = `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}`;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

type Ejecucion = { estado: string; resultado: string | null; inicio: string; enlace: string; manual: boolean };

async function github(token: string, ruta: string, init: RequestInit = {}) {
  return await fetch(`${GITHUB}${ruta}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'mitico-copia-ahora',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

async function ultimasEjecuciones(token: string): Promise<Ejecucion[]> {
  const r = await github(token, '/runs?per_page=5');
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} al consultar las copias.`);
  const datos = await r.json();
  return (datos.workflow_runs || []).map((x: Record<string, unknown>) => ({
    estado: String(x.status || ''),
    resultado: (x.conclusion as string | null) ?? null,
    inicio: String(x.created_at || ''),
    enlace: String(x.html_url || ''),
    manual: x.event === 'workflow_dispatch',
  }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ message: 'Método no permitido.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const token = Deno.env.get('GITHUB_COPIAS_TOKEN');
  if (!supabaseUrl || !anonKey) return json({ message: 'Faltan variables de Supabase en la función.' }, 500);

  // Solo el coordinador jefe: se pregunta a la base con la sesión real de quien llama.
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/i.test(auth)) return json({ message: 'Sesión no válida.' }, 401);
  const rol = await fetch(`${supabaseUrl}/rest/v1/rpc/es_coordinador_jefe_app`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: auth, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!rol.ok || (await rol.json()) !== true) {
    return json({ message: 'Solo el coordinador jefe puede gestionar las copias.' }, 403);
  }

  if (!token) {
    return json({ message: 'Falta configurar el permiso de GitHub (secreto GITHUB_COPIAS_TOKEN en Supabase).', sin_configurar: true }, 503);
  }

  let accion = 'estado';
  try {
    accion = String((await req.json())?.accion || 'estado');
  } catch {
    // cuerpo vacío: se trata como «estado»
  }

  try {
    const ejecuciones = await ultimasEjecuciones(token);
    if (accion === 'estado') return json({ ejecuciones });

    if (accion === 'lanzar') {
      const enMarcha = ejecuciones.find((e) => e.estado !== 'completed');
      if (enMarcha) return json({ lanzada: false, message: 'Ya hay una copia en marcha.', ejecuciones });
      const r = await github(token, '/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
      if (r.status !== 204) throw new Error(`GitHub respondió ${r.status} al lanzar la copia.`);
      return json({ lanzada: true, message: 'Copia lanzada. Tarda unos 5 minutos.' });
    }

    return json({ message: 'Acción no válida.' }, 400);
  } catch (e) {
    return json({ message: e instanceof Error ? e.message : 'No se pudo hablar con GitHub.' }, 502);
  }
});
