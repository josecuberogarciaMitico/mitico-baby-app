// Pantalla de Paco (30/12, Jose): qué espera y qué es solo para saber. Lógica pura.
import type { ListaAutomatica, TurnoLista } from '../agenda/listaAutomaticaLogic';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** «Domingo 3/1». */
export function diaLargo(fecha: string) {
  const f = fecha.slice(0, 10);
  return `${DIAS[new Date(`${f}T12:00:00Z`).getUTCDay()]} ${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;
}

export function modalidadBonita(m: string) {
  const t = String(m || '').trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** «Domingo 3/1 · 11:45 · Ocio». */
export function tituloTurno(t: { fecha: string; hora: string; modalidad: string }) {
  return `${diaLargo(t.fecha)} · ${t.hora.slice(0, 5)} · ${modalidadBonita(t.modalidad)}`;
}

export type TurnoEspera = {
  clave: string;
  titulo: string;
  /** Sin colocar todavía. */
  esperan: number;
  /** Ya puestos por Jose: solo falta su plaza en AimHarder. */
  sinPlaza: number;
  texto: string;
  turno: TurnoLista;
};

/** Lista de espera por día y turno, del más próximo al más lejano. */
export function esperaPorTurno(lista: ListaAutomatica | null): TurnoEspera[] {
  return (lista?.turnos || [])
    .filter((t) => t.espera.length > 0)
    .map((turno) => {
      const esperan = turno.espera.filter((n) => !n.puestoEn).length;
      const sinPlaza = turno.espera.length - esperan;
      return {
        clave: `${turno.fecha.slice(0, 10)}|${turno.hora.slice(0, 5)}|${turno.modalidad}`,
        titulo: tituloTurno(turno),
        esperan,
        sinPlaza,
        texto: [esperan ? `${esperan} en espera` : '', sinPlaza ? `${sinPlaza} por confirmar en AimHarder` : ''].filter(Boolean).join(' · '),
        turno,
      };
    })
    .sort((a, b) => a.clave.localeCompare(b.clave));
}

/** Solo los turnos de la semana que empieza ese lunes. */
export function esperaDeSemana(espera: TurnoEspera[], lunes: string): TurnoEspera[] {
  const desde = Date.parse(`${lunes.slice(0, 10)}T12:00:00Z`);
  return espera.filter((t) => {
    const dias = (Date.parse(`${t.turno.fecha.slice(0, 10)}T12:00:00Z`) - desde) / 86400000;
    return dias >= 0 && dias < 7;
  });
}

// ---- Avisos de Paco --------------------------------------------------------

export type AvisoBasico = { id: string; tipo: string; titulo: string; cuerpo: string; created_at: string };

const PIDEN = new Set(['DISPONIBILIDAD_MARTES', 'CAMBIO_TURNO_FAMILIA', 'CONFIRMACION_PENDIENTE']);
/** De estos solo vale el último: el anterior ya no dice la verdad. */
const SOLO_EL_ULTIMO = new Set(['PARTE_MANANA', 'DISPONIBILIDAD_MARTES', 'MATERIAL_FINDE']);

/**
 * piden: hay que hacer algo. saber: solo informan. sobran: repetidos, porque los
 * cancelados ya salen en «Bajas» o porque hay uno más nuevo del mismo tipo.
 */
export function repartirAvisos<T extends AvisoBasico>(avisos: T[], bajasALaVista: boolean) {
  const piden: T[] = [];
  const saber: T[] = [];
  const sobran: T[] = [];
  const vistos = new Set<string>();
  for (const a of [...avisos].sort((x, y) => y.created_at.localeCompare(x.created_at))) {
    const tipo = String(a.tipo || '').toUpperCase();
    if ((tipo === 'CANCELACION_AIMHARDER' && bajasALaVista) || (SOLO_EL_ULTIMO.has(tipo) && vistos.has(tipo))) {
      sobran.push(a);
      continue;
    }
    vistos.add(tipo);
    (PIDEN.has(tipo) ? piden : saber).push(a);
  }
  return { piden, saber, sobran };
}

// ---- Lo que espera ---------------------------------------------------------

export type SeccionPaco = 'espera' | 'bajas' | 'altas';
export type FilaPaco = { id: SeccionPaco; titulo: string; detalle: string; total: number };

export type CuentaPaco = {
  esperan: number;
  turnosEspera: number;
  cancelados: number;
  repetidos: number;
  altas: number;
  intensivos: number;
  testsContestados: number;
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Una línea por asunto, solo de lo que tiene algo pendiente. */
export function filasPaco(c: CuentaPaco): FilaPaco[] {
  const filas: FilaPaco[] = [
    { id: 'espera', titulo: 'Lista de espera', detalle: `En ${plural(c.turnosEspera, 'turno', 'turnos')}`, total: c.esperan },
    {
      id: 'bajas',
      titulo: 'Bajas y repetidos',
      detalle: [
        c.cancelados ? plural(c.cancelados, 'ha cancelado', 'han cancelado') : '',
        c.repetidos ? `${c.repetidos} en varios turnos` : '',
      ].filter(Boolean).join(' · '),
      total: c.cancelados + c.repetidos,
    },
    {
      id: 'altas',
      titulo: 'Altas test',
      detalle: [
        c.altas ? `${c.altas} por hacer` : '',
        c.intensivos ? `${c.intensivos} de Intensivos` : '',
        c.testsContestados ? plural(c.testsContestados, 'test contestado', 'tests contestados') : '',
      ].filter(Boolean).join(' · '),
      // Un test contestado y un niño nuevo de Intensivos ya cuentan en «por hacer».
      total: Math.max(c.altas, c.intensivos, c.testsContestados),
    },
  ];
  return filas.filter((f) => f.total > 0);
}

export function tituloPaco(n: number) {
  return n === 0 ? 'Todo al día' : n === 1 ? 'Te espera 1 cosa' : `Te esperan ${n} cosas`;
}
