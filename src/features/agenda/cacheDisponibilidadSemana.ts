// 02/12/2026: al abrir/cambiar de sesión en Días de entrenamiento se pedía cada
// vez la disponibilidad publicada de toda la semana (cientos de veces por hora).
// Se guarda 60 s por semana y se comparten las peticiones que ya están en curso.
const VIGENCIA_MS = 60 * 1000;
const cache = new Map<string, { at: number; promesa: Promise<unknown> }>();

export function disponibilidadSemanaCacheada<T>(semana: string, cargar: () => Promise<T>, ahora: number = Date.now()): Promise<T> {
  const previa = cache.get(semana);
  if (previa && ahora - previa.at < VIGENCIA_MS) return previa.promesa as Promise<T>;
  const promesa = cargar();
  cache.set(semana, { at: ahora, promesa });
  promesa.catch(() => cache.delete(semana));
  return promesa;
}

export function olvidarDisponibilidadSemanaCacheada() {
  cache.clear();
}
