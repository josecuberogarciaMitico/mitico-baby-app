// Tanda 4 (04/12/2026): una sola versión de «lunes de la semana de esta fecha».
// Antes había 5 copias (Paco, reportes, Snow Zone, calidad, selector de día).

/** '2026-12-04' (viernes) → '2026-11-30'. Acepta también '2026-12-04T10:00…'. */
export function lunesDeIso(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
