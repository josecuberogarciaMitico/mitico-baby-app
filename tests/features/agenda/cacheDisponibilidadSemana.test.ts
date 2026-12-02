import { disponibilidadSemanaCacheada, olvidarDisponibilidadSemanaCacheada } from '../../../src/features/agenda/cacheDisponibilidadSemana';

function equal<T>(a: T, b: T, l: string) { if (a !== b) throw new Error(`${l}: esperado ${String(b)}, recibido ${String(a)}`); }

void (async () => {
  olvidarDisponibilidadSemanaCacheada();
  let llamadas = 0;
  const cargar = async () => { llamadas += 1; return { n: llamadas }; };
  const a = await disponibilidadSemanaCacheada('2026-11-30', cargar, 1_000);
  const b = await disponibilidadSemanaCacheada('2026-11-30', cargar, 30_000);
  equal(llamadas, 1, 'dentro de 60 s no se repite');
  equal(a.n, b.n, 'misma respuesta');
  await disponibilidadSemanaCacheada('2026-12-07', cargar, 30_000);
  equal(llamadas, 2, 'otra semana se pide');
  await disponibilidadSemanaCacheada('2026-11-30', cargar, 62_000);
  equal(llamadas, 3, 'pasados 60 s se vuelve a pedir');
  console.log('OK  disponibilidad de la semana: 60 s de caché por semana');
})();
