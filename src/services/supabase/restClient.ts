export type AccessTokenProvider = () => Promise<string>;

export type SupabaseRestClientOptions = {
  supabaseUrl: string;
  publishableKey: string;
  getAccessToken: AccessTokenProvider;
  fetcher?: typeof fetch;
};

export class SupabaseRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly payload: unknown
  ) {
    super(message);
    this.name = 'SupabaseRequestError';
  }
}

async function readResponse<T>(
  response: Response,
  defaultMessage: string
): Promise<T> {
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const data = payload as Record<string, unknown> | null;
    const message =
      typeof payload === 'string'
        ? payload
        : String(
            data?.message ||
              data?.error ||
              data?.hint ||
              data?.details ||
              text ||
              defaultMessage
          );
    throw new SupabaseRequestError(message, response.status, payload);
  }
  return payload as T;
}

const PAGINA_SUPABASE = 1000;

// 31/12 (Jose, iPhone con LTE): Entrenamientos lanzaba más de 40 lecturas a la vez. Con mala
// cobertura se recargaba, se juntaban más de 100 y la base de datos tardaba hasta 80 s, así que
// salía «Se ha cortado la conexión». Ahora las lecturas van de 8 en 8 (contando toda la app) y,
// si se corta, se reintenta con calma antes de avisar.
const LECTURAS_A_LA_VEZ = 8;
const ESPERA_MAXIMA_MS = 25000;
const PAUSAS_REINTENTO_MS = [1500, 4000, 8000];
let lecturasActivas = 0;
const lecturasEnCola: Array<() => void> = [];

async function conTurno<T>(hacer: () => Promise<T>): Promise<T> {
  if (lecturasActivas >= LECTURAS_A_LA_VEZ) await new Promise<void>((listo) => lecturasEnCola.push(listo));
  else lecturasActivas += 1;
  try {
    return await hacer();
  } finally {
    const siguiente = lecturasEnCola.shift();
    if (siguiente) siguiente();
    else lecturasActivas -= 1;
  }
}

/** El iPhone corta las conexiones de una app en segundo plano: no se reintenta hasta que vuelve a verse. */
async function aLaVista() {
  if (typeof document === 'undefined') return;
  while (document.visibilityState === 'hidden') {
    await new Promise((listo) => document.addEventListener('visibilitychange', listo, { once: true }));
  }
}

/** RPC de lectura (repetirlas da lo mismo), por su nombre. Las demás escriben y nunca se repiten. */
const soloLee = (rpc: string) => rpc.startsWith('obtener_') || rpc === 'lista_automatica_app';

export function createSupabaseRestClient(options: SupabaseRestClientOptions) {
  const baseUrl = options.supabaseUrl.replace(/\/$/, '');
  const fetcher = options.fetcher || fetch;

  async function authenticatedHeaders(json = false) {
    const accessToken = await options.getAccessToken();
    return {
      apikey: options.publishableKey,
      Authorization: `Bearer ${accessToken}`,
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  /** Solo para leer: si se corta la conexión (iPhone: «Load failed») o no contesta, se prueba otra vez. Las escrituras no se repiten. */
  async function leer(url: string, cuerpo?: object): Promise<Response> {
    for (let intento = 0; ; intento += 1) {
      const headers = await authenticatedHeaders(Boolean(cuerpo));
      try {
        return await conTurno(async () => {
          const control = new AbortController();
          const reloj = setTimeout(() => control.abort(), ESPERA_MAXIMA_MS);
          try {
            return await fetcher(url, {
              headers,
              signal: control.signal,
              ...(cuerpo ? { method: 'POST', body: JSON.stringify(cuerpo) } : {}),
            });
          } catch (e) {
            throw control.signal.aborted ? new TypeError('Load failed') : e;
          } finally {
            clearTimeout(reloj);
          }
        });
      } catch (e) {
        if (!(e instanceof TypeError) || intento >= PAUSAS_REINTENTO_MS.length) throw e;
        await new Promise((listo) => setTimeout(listo, PAUSAS_REINTENTO_MS[intento]));
        await aLaVista();
      }
    }
  }

  async function query<T>(tableOrView: string, queryString: string): Promise<T[]> {
    const response = await leer(`${baseUrl}/rest/v1/${tableOrView}?${queryString}`);
    const filas = await readResponse<T[]>(response, `No se pudo consultar ${tableOrView}.`);
    // 02/12: Supabase devuelve como máximo 1000 filas por consulta. Si llegan
    // justo 1000 (y no se pidió un límite), se piden las siguientes páginas
    // para no perder datos (p. ej. los niños de las fechas más nuevas).
    if (!Array.isArray(filas) || filas.length < PAGINA_SUPABASE || /(^|&)(limit|offset)=/.test(queryString)) {
      return filas;
    }
    const todas = [...filas];
    for (let offset = PAGINA_SUPABASE; offset < PAGINA_SUPABASE * 50; offset += PAGINA_SUPABASE) {
      const siguiente = await leer(
        `${baseUrl}/rest/v1/${tableOrView}?${queryString}&limit=${PAGINA_SUPABASE}&offset=${offset}`
      );
      const pagina = await readResponse<T[]>(siguiente, `No se pudo consultar ${tableOrView}.`);
      todas.push(...pagina);
      if (pagina.length < PAGINA_SUPABASE) break;
    }
    return todas;
  }

  async function rpcJson<T>(functionName: string, body: object): Promise<T> {
    const url = `${baseUrl}/rest/v1/rpc/${encodeURIComponent(functionName)}`;
    const response = soloLee(functionName)
      ? await leer(url, body)
      : await fetcher(url, {
          method: 'POST',
          headers: await authenticatedHeaders(true),
          body: JSON.stringify(body),
        });
    return readResponse<T>(response, `No se pudo ejecutar ${functionName}.`);
  }

  async function rpcRows<T>(functionName: string, body: object): Promise<T[]> {
    return rpcJson<T[]>(functionName, body);
  }

  async function rpcVoid(functionName: string, body: object): Promise<void> {
    await rpcJson<unknown>(functionName, body);
  }

  async function publicRpcJson<T>(
    functionName: string,
    body: object
  ): Promise<T> {
    const response = await fetcher(
      `${baseUrl}/rest/v1/rpc/${encodeURIComponent(functionName)}`,
      {
        method: 'POST',
        headers: {
          apikey: options.publishableKey,
          Authorization: `Bearer ${options.publishableKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    return readResponse<T>(response, `No se pudo ejecutar ${functionName}.`);
  }

  async function edgeJson<T>(
    functionName: string,
    body: object,
    access: 'authenticated' | 'public' = 'authenticated'
  ): Promise<T> {
    const authorization =
      access === 'authenticated'
        ? await options.getAccessToken()
        : options.publishableKey;
    const response = await fetcher(
      `${baseUrl}/functions/v1/${encodeURIComponent(functionName)}`,
      {
        method: 'POST',
        headers: {
          apikey: options.publishableKey,
          Authorization: `Bearer ${authorization}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    return readResponse<T>(response, `No se pudo ejecutar ${functionName}.`);
  }

  return {
    query,
    rpcJson,
    rpcRows,
    rpcVoid,
    publicRpcJson,
    edgeJson,
  };
}

export type SupabaseRestClient = ReturnType<typeof createSupabaseRestClient>;
