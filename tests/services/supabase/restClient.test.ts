import { createSupabaseRestClient } from '../../../src/services/supabase/restClient';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
const ok = () => new Response('[]', { status: 200 });
const cliente = (fetcher: typeof fetch) =>
  createSupabaseRestClient({ supabaseUrl: 'https://x.test', publishableKey: 'k', getAccessToken: async () => 't', fetcher });
// Sin esperas de verdad: las pausas entre intentos se saltan (el tope de 25 s, no).
const reloj = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void, ms?: number) => reloj(f, ms && ms < 20000 ? 0 : ms)) as typeof setTimeout;

async function main() {
  let a = 0, maximo = 0, total = 0;
  const api = cliente((async () => {
    a += 1; total += 1; maximo = Math.max(maximo, a);
    await new Promise((r) => reloj(r, 3));
    a -= 1;
    return ok();
  }) as typeof fetch);
  await Promise.all(Array.from({ length: 40 }, (_, i) => api.query('v', `n=${i}`)));
  equal(total, 40, 'se hacen todas');
  equal(maximo, 8, 'de 8 en 8');
  console.log('OK  lecturas: nunca más de 8 a la vez');

  let n = 0;
  const cortado = cliente((async () => { n += 1; if (n < 4) throw new TypeError('Load failed'); return ok(); }) as typeof fetch);
  equal((await cortado.query('v', 'a=1')).length, 0, 'acaba cargando');
  equal(n, 4, 'tres reintentos');
  n = 0;
  await cortado.rpcJson('obtener_algo_app', {});
  equal(n, 4, 'las RPC que solo leen, también');
  console.log('OK  lecturas: si se corta, se reintenta');

  let e = 0;
  const muerto = cliente((async () => { e += 1; throw new TypeError('Load failed'); }) as typeof fetch);
  equal(await muerto.query('v', 'a=1').catch((x: Error) => x.message), 'Load failed', 'al final avisa');
  equal(e, 4, 'y no insiste sin fin');
  e = 0;
  await muerto.rpcVoid('publicar_grupo_operativa_segura_app', {}).catch(() => undefined);
  equal(e, 1, 'una escritura no se repite nunca');
  await api.query('v', 'b=1');
  console.log('OK  escrituras: nunca se repiten; un corte no bloquea lo siguiente');
}
void main().catch((x) => { console.error(x); process.exit(1); });
