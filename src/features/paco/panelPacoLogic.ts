// Panel de Paco en Entrenamientos (30/12, Jose): todo lo de la semana, por turno. Lógica pura.
import type { PrepararAltasResultado } from '../../core/enrolment/altasEnvio';
import type { CanceladoAimHarder } from '../agenda/canceladosAimHarderLogic';
import { fueraDelTurno, type TurnoLista } from '../agenda/listaAutomaticaLogic';
import type { NinoRepetido } from '../agenda/repetidosSemanaLogic';
import type { PreparadoGrande } from '../baby/pistaGrandeCache';

/** El turno abierto. Sin él, el panel enseña la semana entera. */
export type TurnoAbierto = { sesionId: string; fecha: string; hora: string; modalidad: string };

type Turno = { fecha: string; hora: string; modalidad: string };
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** «Domingo 3/1 · 11:45 · Ocio». */
export function tituloTurno(t: Turno) {
  const f = t.fecha.slice(0, 10);
  const m = t.modalidad.trim().toLowerCase();
  return `${DIAS[new Date(`${f}T12:00:00Z`).getUTCDay()]} ${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))} · ${t.hora.slice(0, 5)} · ${m.charAt(0).toUpperCase()}${m.slice(1)}`;
}

export type FilaCancelado = {
  nombre: string;
  invitado: boolean;
  cuando: string | null;
  /** true = sigue en el turno; false = ya no está; undefined = el servidor no lo dice. */
  dentro?: boolean;
  /** Sigue en la app y se puede quitar o dejar desde aquí. */
  fila?: CanceladoAimHarder;
};
export type FilaEspera = TurnoLista['espera'][number] & { sinMeter?: boolean };
export type FilaInvitado = { nombre: string; nuevo: boolean; motivo?: string | null };
export type BloqueTurno<F> = { clave: string; titulo: string; turno: Turno; sesionId: string | null; filas: F[] };

/** Mismo niño aunque cambien las tildes, las mayúsculas o el orden de los apellidos. */
export function clavePersona(nombre: string) {
  return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(' ');
}

export function claveTurno(t: Turno) {
  return `${t.fecha.slice(0, 10)}|${t.hora.slice(0, 5)}|${t.modalidad.trim().toUpperCase()}`;
}

/** De hoy en adelante; con un turno abierto, solo ese. */
export function turnosDelPanel(turnos: TurnoLista[] | null, hoyIso: string, abierto?: TurnoAbierto | null): TurnoLista[] {
  return (turnos || [])
    .filter((t) => (abierto ? t.sesionId === abierto.sesionId || claveTurno(t) === claveTurno(abierto) : t.fecha.slice(0, 10) >= hoyIso.slice(0, 10)))
    .sort((a, b) => claveTurno(a).localeCompare(claveTurno(b)));
}

function bloques<F>(turnos: TurnoLista[], filas: (t: TurnoLista) => F[]): BloqueTurno<F>[] {
  return turnos
    .map((t) => ({ clave: claveTurno(t), titulo: tituloTurno(t), turno: t, sesionId: t.sesionId || null, filas: filas(t) }))
    .filter((b) => b.filas.length > 0);
}

/**
 * Los que han cancelado en AimHarder, una sola vez cada uno: lo que dice el listado
 * más los que siguen en un turno de la app (esos, primero, porque hay que decidir).
 */
export function canceladosDelPanel(turnos: TurnoLista[], siguen: CanceladoAimHarder[], abierto?: TurnoAbierto | null): BloqueTurno<FilaCancelado>[] {
  const porTurno = new Map<string, BloqueTurno<FilaCancelado>>();
  for (const f of siguen) {
    if (abierto && f.sesion_id !== abierto.sesionId) continue;
    const turno = { fecha: f.fecha.slice(0, 10), hora: f.hora_inicio.slice(0, 5), modalidad: f.modalidad };
    const clave = claveTurno(turno);
    const b = porTurno.get(clave) || { clave, titulo: tituloTurno(turno), turno, sesionId: f.sesion_id, filas: [] };
    b.filas.push({ nombre: f.alumno, invitado: false, cuando: f.cancelada_at, dentro: true, fila: f });
    porTurno.set(clave, b);
  }
  for (const b of bloques(turnos, (t) => t.cancelados || [])) {
    const ya = porTurno.get(b.clave);
    if (!ya) {
      porTurno.set(b.clave, { ...b, filas: [...b.filas] });
      continue;
    }
    for (const n of b.filas) {
      const mismo = ya.filas.find((f) => clavePersona(f.nombre) === clavePersona(n.nombre));
      if (mismo) Object.assign(mismo, { invitado: n.invitado, cuando: mismo.cuando || n.cuando });
      else ya.filas.push({ ...n });
    }
  }
  return [...porTurno.values()].sort((a, b) => a.clave.localeCompare(b.clave));
}

/** En espera y, si los hay, apuntados que faltan en el turno. */
export function esperaDelPanel(turnos: TurnoLista[]): BloqueTurno<FilaEspera>[] {
  return bloques(turnos, (t) => [
    ...fueraDelTurno(t).map((n): FilaEspera => ({ nombre: n.nombre, invitado: n.invitado, desde: null, motivo: n.motivo, sinMeter: true })),
    ...t.espera,
  ]);
}

export function invitadosDelPanel(turnos: TurnoLista[]): BloqueTurno<FilaInvitado>[] {
  return bloques(turnos, (t) => (t.ninos || []).filter((n) => n.invitado));
}

export function repetidosDelPanel(ninos: NinoRepetido[], abierto?: TurnoAbierto | null) {
  return abierto ? ninos.filter((n) => n.turnos.some((t) => t.sesion_id === abierto.sesionId)) : ninos;
}

export function preparadosDelPanel(filas: PreparadoGrande[], abierto?: TurnoAbierto | null) {
  return filas
    .filter((f) => !abierto || (f.turnos || []).some((t) => claveTurno(t) === claveTurno(abierto)))
    .sort((a, b) => Number(b.estado === 'listo') - Number(a.estado === 'listo') || a.alumno.localeCompare(b.alumno, 'es'));
}

/** Mensajes del centro apuntados en AimHarder como si fueran un invitado. */
export function mensajesDelPanel(turnos: TurnoLista[]) {
  return turnos.flatMap((t) => (t.avisos || []).map((texto) => ({ clave: claveTurno(t), titulo: tituloTurno(t), texto })));
}

export const cuantos = (b: { filas: unknown[] }[]) => b.reduce((n, x) => n + x.filas.length, 0);

export type SinTest = { nombre: string; sesionId: string; turno: Turno };
export type AltaSemana = { nombre: string; titulos: string[]; estado: string; hacer: boolean };

/**
 * Altas test de la semana: solo los niños apuntados en ella que no tienen el nivel hecho,
 * una vez cada uno. Lo que falta por hacer con cada uno sale de Altas / Test.
 */
export function altasDeLaSemana(sinTest: SinTest[], r: PrepararAltasResultado | null): AltaSemana[] {
  const estados = new Map<string, { estado: string; hacer: boolean }>();
  const pon = (lista: { nombre: string; motivo?: string }[] | undefined, estado: (m?: string) => string, hacer = true) =>
    (lista || []).forEach((n) => estados.set(clavePersona(n.nombre), { estado: estado(n.motivo), hacer }));
  pon(r?.para_recordar, () => 'Sin contestar: toca recordárselo');
  pon(r?.falta_dato, (m) => `Lo arregla la oficina${m ? `: ${m}` : ''}`, false);
  pon(r?.revisar, (m) => `Por revisar${m ? `: ${m}` : ''}`);
  pon(r?.para_enviar, () => 'Test por enviar');
  const salida = new Map<string, AltaSemana>();
  for (const n of [...sinTest].sort((a, b) => claveTurno(a.turno).localeCompare(claveTurno(b.turno)))) {
    const clave = clavePersona(n.nombre);
    const ya = salida.get(clave);
    if (ya) ya.titulos.push(tituloTurno(n.turno));
    else salida.set(clave, { nombre: n.nombre, titulos: [tituloTurno(n.turno)], ...(estados.get(clave) || { estado: 'Test enviado o contestado', hacer: false }) });
  }
  return [...salida.values()].sort((a, b) => Number(b.hacer) - Number(a.hacer));
}
