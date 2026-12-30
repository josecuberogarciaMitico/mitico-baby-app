// Lista automática de AimHarder (29/12): lógica pura del aviso de Entrenamientos.

export type EsperaTurno = {
  nombre: string;
  invitado: boolean;
  desde: string | null;
  /** Dónde lo ha puesto ya Jose: en ese mismo turno o en otro de la semana. */
  puestoEn?: { fecha: string; hora: string; modalidad: string; mismo: boolean } | null;
};
export type TurnoLista = {
  fecha: string;
  hora: string;
  modalidad: string;
  /** Sesión de la app para ese turno (null si aún no existe). */
  sesionId?: string | null;
  leidoAt: string | null;
  error: string | null;
  apuntados: number;
  espera: EsperaTurno[];
};
export type CambioLista = {
  id: number;
  alumno: string;
  accion: 'ENTRA' | 'SALE';
  hechoAt: string;
  fecha: string;
  hora: string;
  modalidad: string;
};
export type ListaAutomatica = { modo: string; ultimoCambio: number; turnos: TurnoLista[]; cambios: CambioLista[] };

const MIN = 60000;

/** Turnos sin una lectura reciente. De noche (22:00–8:00) se lee cada 3 h: margen de 4 h. */
export function turnosAtrasados(turnos: TurnoLista[], ahoraMs: number): TurnoLista[] {
  const hora = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ahoraMs))
  );
  // A las 8 y a las 9 todavía puede valer la última lectura de la noche.
  const margen = hora >= 9 && hora < 22 ? 60 * MIN : 240 * MIN;
  return turnos.filter((t) => !t.leidoAt || ahoraMs - Date.parse(t.leidoAt) > margen);
}

/** Minutos desde la lectura más antigua de todos los turnos; null si alguno no se ha leído nunca. */
export function minutosLectura(turnos: TurnoLista[], ahoraMs: number): number | null {
  if (!turnos.length || turnos.some((t) => !t.leidoAt)) return null;
  return Math.max(0, Math.round((ahoraMs - Math.min(...turnos.map((t) => Date.parse(t.leidoAt as string)))) / MIN));
}

export function textoMinutos(min: number) {
  return min < 1 ? 'ahora mismo' : min < 90 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`;
}

/** ¿Se apuntó después del cierre (martes de esa semana, 13:00)? `desde` ya viene en hora de Madrid. */
export function trasElCierre(fechaTurno: string, desde: string | null): boolean {
  if (!desde) return false;
  const d = new Date(`${fechaTurno.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 1);
  return desde.slice(0, 16) >= `${d.toISOString().slice(0, 10)}T13:00`;
}

export function textoDesde(desde: string | null) {
  const m = String(desde || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return m ? `desde el ${m[3]}/${m[2]} a las ${m[4]}` : '';
}

type SesionConNuevos = {
  fecha: string;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  modalidad?: string | null;
  agendaDirecta?: { sesion_id: string; total_alumnos?: number | null; total_conocidos?: number | null } | null;
};

/**
 * `total_nuevos` de la agenda solo cuenta el estado NUEVO; los pendientes de Alta/Test
 * son los que no están como conocidos.
 */
const sinConocer = (s: SesionConNuevos) =>
  Number(s.agendaDirecta?.total_alumnos || 0) - Number(s.agendaDirecta?.total_conocidos || 0);

/** Turnos Baby desde hoy con niños nuevos sin ficha: hay que prepararles el Alta/Test. */
export function sesionesConAltaPendiente(sesiones: SesionConNuevos[], hoyIso: string) {
  return sesiones
    .filter(
      (s) =>
        s.agendaDirecta &&
        sinConocer(s) > 0 &&
        String(s.modalidad || '').trim().toUpperCase() === 'BABY' &&
        s.fecha.slice(0, 10) >= hoyIso.slice(0, 10)
    )
    .map((s) => ({
      sesionId: String(s.agendaDirecta?.sesion_id),
      fecha: s.fecha.slice(0, 10),
      inicio: String(s.hora_inicio || '').slice(0, 5),
      fin: String(s.hora_fin || '').slice(0, 5),
      nuevos: sinConocer(s),
    }));
}
