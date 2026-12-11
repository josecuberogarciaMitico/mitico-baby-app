// 11/12/2026 · «Copias de seguridad» dentro de Salud de la app.
// Lógica pura (sin red) para la lista de copias y el estado del botón
// «Hacer copia ahora». Se prueba en tests/features/salud/copiasLogic.test.ts.

export type CopiaRegistro = {
  created_at: string;
  estado: 'ok' | 'fallo';
  tamano_bytes: number | null;
  detalle: string | null;
  enlace: string | null;
};

export type CopiasResumen = {
  generado_at: string;
  carpeta: string | null;
  copias: CopiaRegistro[];
};

export type EjecucionCopia = {
  estado: string; // queued | in_progress | completed ...
  resultado: string | null; // success | failure | cancelled ...
  inicio: string;
  enlace: string;
  manual: boolean;
};

export function tamanoLegible(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(Number(bytes))) return '';
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function fechaCopia(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Solo un enlace https se muestra como botón (nunca javascript:, etc.). */
export function enlaceSeguro(url: string | null | undefined): string | null {
  return url && /^https:\/\//.test(url) ? url : null;
}

export function copiaEnMarcha(ejecuciones: EjecucionCopia[]): EjecucionCopia | null {
  return ejecuciones.find((e) => e.estado !== 'completed') || null;
}

export function resumenCopias(r: CopiasResumen | null, ahora: Date): { texto: string; color: 'verde' | 'ambar' | 'rojo' | 'gris' } {
  const copias = r?.copias || [];
  if (!copias.length) return { texto: 'Todavía no hay ninguna copia registrada.', color: 'gris' };
  const ultimaOk = copias.find((c) => c.estado === 'ok');
  if (!ultimaOk) return { texto: 'Ninguna copia ha salido bien todavía.', color: 'rojo' };
  const horas = (ahora.getTime() - new Date(ultimaOk.created_at).getTime()) / 3600000;
  const cuando = fechaCopia(ultimaOk.created_at);
  if (copias[0].estado === 'fallo') return { texto: `La última copia falló. Última buena: ${cuando}.`, color: 'rojo' };
  // GitHub a veces retrasa la copia nocturna varias horas: margen de 36 h.
  if (horas > 36) return { texto: `La última copia buena es del ${cuando}. Hace más de un día.`, color: 'ambar' };
  return { texto: `Última copia buena: ${cuando} · ${tamanoLegible(ultimaOk.tamano_bytes)}`, color: 'verde' };
}
