// Lista automática de AimHarder (29/12): lógica pura del aviso de Entrenamientos.

export type EsperaTurno = {
  nombre: string;
  invitado: boolean;
  desde: string | null;
  /** Dónde lo ha puesto ya Jose: en ese mismo turno o en otro de la semana. */
  puestoEn?: { fecha: string; hora: string; modalidad: string; mismo: boolean } | null;
  /** Por qué es invitado, deducido de sus reservas. Falta si el servidor no lo manda; null = no se ha encontrado. */
  motivo?: string | null;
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
  /** Quiénes son. Falta si el servidor aún no lo manda. */
  ninos?: { nombre: string; invitado: boolean; nuevo: boolean; /** Ya está en el turno de la app. */ dentro?: boolean; motivo?: string | null }[];
  /** Cancelaron y no han vuelto a reservar. `cuando` ya viene en hora de Madrid. */
  cancelados?: { nombre: string; invitado: boolean; cuando: string | null; /** Sigue en el turno de la app. */ dentro?: boolean }[];
  /** Mensajes que el centro apunta como si fueran un invitado. */
  avisos?: string[];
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
  const margen = pausaDeNoche(ahoraMs) ? 240 * MIN : 60 * MIN;
  // Los turnos de más allá de 7 días se leen cada 3 h también de día.
  const limite = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date(ahoraMs + 7 * 24 * 60 * MIN));
  return turnos.filter((t) => !t.leidoAt || ahoraMs - Date.parse(t.leidoAt) > (t.fecha.slice(0, 10) > limite ? 240 * MIN : margen));
}

/** De 22:00 a 8:00 se lee cada 3 h; hasta las 9 puede valer la última de la noche. */
export function pausaDeNoche(ahoraMs: number) {
  const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ahoraMs)));
  return hora < 9 || hora >= 22;
}

/**
 * ¿Hace falta traer los Baby a mano? Solo si la lectura automática no llega (más allá de
 * 13 días) o lleva más de 4 h sin leer algún Baby. Si no, entran solos.
 */
export function cargaBabyAMano(turnos: TurnoLista[] | null, domingo: string, hoyIso: string, ahoraMs: number): 'lejos' | 'parada' | null {
  const limite = new Date(Date.parse(`${hoyIso.slice(0, 10)}T12:00:00Z`) + 13 * 24 * 60 * MIN).toISOString().slice(0, 10);
  if (domingo.slice(0, 10) > limite) return 'lejos';
  const parado = (turnos || []).some((t) => t.modalidad.trim().toUpperCase() === 'BABY' && (!t.leidoAt || ahoraMs - Date.parse(t.leidoAt) > 240 * MIN));
  return parado ? 'parada' : null;
}

/**
 * ¿Hacen falta «Refrescar listado» y «Pegar listado» en la tarjeta de un Baby? Solo si aún no
 * ha empezado y AimHarder no se ha leído en las últimas 4 h o dio error. Si no, entran solos.
 */
export function listadoBabyAMano(turnos: TurnoLista[] | null, fecha: string, horaInicio: string, ahoraMs: number): boolean {
  if (!turnos) return false;
  const inicio = `${fecha.slice(0, 10)} ${horaInicio.slice(0, 5)}`;
  if (inicio <= new Date(ahoraMs).toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' }).slice(0, 16)) return false;
  const t = turnos.find((x) => x.modalidad.trim().toUpperCase() === 'BABY' && `${x.fecha.slice(0, 10)} ${x.hora.slice(0, 5)}` === inicio);
  return !t || Boolean(t.error) || !t.leidoAt || ahoraMs - Date.parse(t.leidoAt) > 240 * MIN;
}

/** Minutos desde la lectura más antigua de todos los turnos; null si alguno no se ha leído nunca. */
export function minutosLectura(turnos: TurnoLista[], ahoraMs: number): number | null {
  if (!turnos.length || turnos.some((t) => !t.leidoAt)) return null;
  return Math.max(0, Math.round((ahoraMs - Math.min(...turnos.map((t) => Date.parse(t.leidoAt as string)))) / MIN));
}

export function textoMinutos(min: number) {
  return min < 1 ? 'ahora mismo' : min < 90 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`;
}

/** Turnos de un día que ya se han leído en AimHarder, por hora. */
export function apuntadosDelDia(turnos: TurnoLista[] | null, fecha: string): TurnoLista[] {
  return (turnos || [])
    .filter((t) => t.fecha === fecha.slice(0, 10) && t.leidoAt)
    .sort((a, b) => a.hora.localeCompare(b.hora) || a.modalidad.localeCompare(b.modalidad));
}

/** Apuntados en AimHarder que no están en el turno, que ya existe en la app. */
export function fueraDelTurno(t: TurnoLista) {
  return t.sesionId ? (t.ninos || []).filter((n) => n.dentro === false) : [];
}

/** 2026-12-29T20:21 → 29/12 20:21 */
export function textoCuando(cuando: string | null) {
  const m = String(cuando || '').match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[2]}/${m[1]} ${m[3]}` : '';
}

export function textoLeido(leidoAt: string | null, ahoraMs: number) {
  return leidoAt ? `Leído ${textoMinutos(Math.max(0, Math.round((ahoraMs - Date.parse(leidoAt)) / MIN)))}` : '';
}

/** ¿Se apuntó después del cierre (martes de esa semana, 13:00)? `desde` ya viene en hora de Madrid. */
export function trasElCierre(fechaTurno: string, desde: string | null): boolean {
  if (!desde) return false;
  const d = new Date(`${fechaTurno.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 1);
  return desde.slice(0, 16) >= `${d.toISOString().slice(0, 10)}T13:00`;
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
