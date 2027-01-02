// ---------------------------------------------------------------------------
// automaticos.ts · lógica pura de «Paco persigue por Jose» (29/10/2026)
//
// Sin imports ni acceso a datos: decide CUÁNDO toca cada aviso y escribe los
// textos. index.ts lee los datos, llama aquí y manda los push.
//   1. Grupos publicados que a <12 h siguen sin confirmar: aviso a Jose.
//   2 y 3. Recordatorios a entrenadores (confirmar, disponibilidad, reportes):
//      quitados el 02/01/2027, los junta mitico-recordatorio-diario.
//   8. Viernes 10:00: material del finde (camisetas rosas y chaquetas).
// ---------------------------------------------------------------------------

export const HORA_MS = 3600000;

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function diaSemanaIso(iso: string) {
  return DIAS[new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).getUTCDay()];
}

export function fechaCorta(iso: string) {
  const [, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** Fecha + hora de Madrid («2026-10-31», «12:00») → instante en ms (UTC). */
export function madridAMs(fecha: string, hora: string): number | null {
  const m = `${String(fecha).slice(0, 10)}T${String(hora || '').slice(0, 5)}`.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2})/
  );
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const deseado = Date.UTC(y, mo - 1, d, h, mi);
  let t = deseado;
  for (let i = 0; i < 2; i++) {
    const p = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(t));
    const g = (x: string) => Number(p.find((q) => q.type === x)?.value || 0);
    t += deseado - Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
  }
  return t;
}

/** A Jose, de 08:00 a 23:00. */
export function horaDeAvisarJose(horaMadrid: number) {
  return horaMadrid >= 8 && horaMadrid < 23;
}

// ---- 1. confirmaciones -------------------------------------------------------

export type Pendiente = {
  grupoId: string;
  entrenadorId: string;
  entrenador: string;
  grupo: string;
  fecha: string;
  hora: string;
  inicioMs: number;
  /** Desde cuándo lo tiene (publicación del grupo o asignación, lo más tarde). */
  desdeMs: number;
};

/** Aviso a Jose: faltan ≤12 h y lo tiene desde hace ≥3 h. */
export function tocaAvisarJoseConfirmar(p: Pendiente, ahoraMs: number) {
  const falta = p.inicioMs - ahoraMs;
  return falta > 0 && falta <= 12 * HORA_MS && ahoraMs - p.desdeMs >= 3 * HORA_MS;
}

export function textoJoseConfirmaciones(lista: Pick<Pendiente, 'entrenador' | 'grupo' | 'fecha' | 'hora'>[]) {
  const linea = (p: (typeof lista)[number]) =>
    `• ${p.entrenador} — «${p.grupo}» ${diaSemanaIso(p.fecha)} ${fechaCorta(p.fecha)} ${String(p.hora).slice(0, 5)}`;
  const nombres = [...new Set(lista.map((p) => p.entrenador.split(' ')[0]))];
  return {
    titulo: lista.length === 1 ? 'Grupo sin confirmar' : `${lista.length} grupos sin confirmar`,
    cuerpoCorto:
      lista.length === 1
        ? `${lista[0].entrenador.split(' ')[0]} no ha confirmado «${lista[0].grupo}» (${diaSemanaIso(lista[0].fecha)} ${String(lista[0].hora).slice(0, 5)}).`
        : `Sin confirmar: ${nombres.slice(0, 4).join(', ')}${nombres.length > 4 ? '…' : ''}.`,
    cuerpoLargo: `Señor Cubero, quedan menos de 12 horas y estos grupos siguen sin confirmar por el entrenador:\n${lista.map(linea).join('\n')}\n\nQuizá convenga llamarles.`,
  };
}

// ---- 8. material del finde -----------------------------------------------------

export type MaterialDia = { fecha: string; camisetas: string[]; chaquetas: string[] };

/** Viernes entre 10:00 y 10:09 de Madrid (una vuelta del cron de 5 min… o dos). */
export function tocaMaterial(dow: number, hora: number, minuto: number) {
  return dow === 5 && hora === 10 && minuto < 10;
}

export function textoMaterial(dias: MaterialDia[]) {
  const camisetas = new Set(dias.flatMap((d) => d.camisetas));
  const chaquetas = new Set(dias.flatMap((d) => d.chaquetas));
  if (!camisetas.size && !chaquetas.size) return null;
  const partes: string[] = [];
  if (camisetas.size) partes.push(`${camisetas.size} camiseta${camisetas.size === 1 ? '' : 's'} rosa${camisetas.size === 1 ? '' : 's'}`);
  if (chaquetas.size) partes.push(`${chaquetas.size} chaqueta${chaquetas.size === 1 ? '' : 's'}`);
  const lineas = dias
    .filter((d) => d.camisetas.length || d.chaquetas.length)
    .map((d) => {
      const l = [`${diaSemanaIso(d.fecha).replace(/^./, (c) => c.toUpperCase())} ${fechaCorta(d.fecha)}:`];
      if (d.camisetas.length) l.push(`  • Camisetas (${d.camisetas.length}): ${d.camisetas.join(', ')}`);
      if (d.chaquetas.length) l.push(`  • Chaquetas (${d.chaquetas.length}): ${d.chaquetas.join(', ')}`);
      return l.join('\n');
    });
  return {
    titulo: 'Material para el finde',
    cuerpoCorto: `Hay que llevar ${partes.join(' y ')}.`,
    cuerpoLargo: `Señor Cubero, para este fin de semana hay que llevar ${partes.join(' y ')} (solo cuenta niños ya metidos en grupos y entrenadores asignados):\n\n${lineas.join('\n\n')}`,
  };
}

// ---- Resumen de sesión (01/11) ----------------------------------------------
// 45 minutos antes de cada turno: grupos con su objetivo, para Jose. El cron
// pasa cada 5 min, así que la ventana (40, 45] min recoge siempre una vuelta.

export function tocaResumenSesion(inicioMs: number, ahoraMs: number) {
  const falta = inicioMs - ahoraMs;
  return falta > 40 * 60000 && falta <= 45 * 60000;
}

/** El apartado «OBJETIVO · …» del trabajo diario de un grupo. */
export function objetivoDeTrabajo(trabajo: string | null | undefined) {
  const m = String(trabajo || '').replace(/\r/g, '').match(/(?:^|\n)\s*OBJETIVO\s*·\s*([\s\S]*?)(?=\n\s*\n|$)/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

export type GrupoResumenSesion = { modalidad: string; nombre: string; nivel: string; entrenador: string; objetivo: string };

// 10/12 (Jose: «es pesado»): ya no lista el objetivo de cada grupo; dice
// cuántos grupos hay y solo avisa de lo que falte (entrenador u objetivo).
// Los objetivos siguen en «Grupos y objetivos» (botón ligado a la clave del aviso).
export function textoResumenSesion(_fecha: string, hora: string, grupos: GrupoResumenSesion[]) {
  const hh = String(hora).slice(0, 5);
  const porModalidad = new Map<string, number>();
  for (const g of grupos) porModalidad.set(g.modalidad, (porModalidad.get(g.modalidad) || 0) + 1);
  const reparto = [...porModalidad.entries()].map(([m, n]) => `${m || 'Sin modalidad'} ${n}`).join(' · ');
  const n = grupos.length;
  const base = `Sesión ${hh} · ${n} grupo${n === 1 ? '' : 's'}${porModalidad.size > 1 ? ` (${reparto})` : ''}`;
  const sinEntrenador = grupos.filter((g) => !String(g.entrenador || '').trim());
  const sinObjetivo = grupos.filter((g) => !String(g.objetivo || '').trim()).length;
  const faltas: string[] = [];
  if (sinEntrenador.length) {
    faltas.push(`⚠️ ${sinEntrenador.length} sin entrenador (${sinEntrenador.slice(0, 3).map((g) => g.nombre).join(', ')}${sinEntrenador.length > 3 ? '…' : ''})`);
  }
  if (sinObjetivo) faltas.push(`${sinObjetivo} sin objetivo`);
  const estado = faltas.length
    ? faltas.join(' · ')
    : n === 1 ? 'con entrenador ✅' : 'todos con entrenador ✅';
  return {
    titulo: `Sesión de las ${hh}: ${n} grupo${n === 1 ? '' : 's'}`,
    cuerpoCorto: `${faltas.length ? faltas.join(' · ') : `${n === 1 ? 'Con entrenador' : 'Todos con entrenador'} ✅`}`,
    cuerpoLargo: `${base}, ${estado}`,
  };
}

// ---- Cancelados en AimHarder (03/11) ----------------------------------------
// Niños que han cancelado en AimHarder y siguen apuntados en una sesión de la
// app que aún no ha empezado. Un aviso por niño y turno (no se repite).

export type CanceladoAviso = { alumno: string; fecha: string; hora: string; modalidad: string; grupo: string | null; publicado: boolean };

export function textoCancelados(lista: CanceladoAviso[]) {
  if (!lista.length) return null;
  const linea = (c: CanceladoAviso) =>
    `• ${c.alumno} — ${c.modalidad} ${diaSemanaIso(c.fecha)} ${fechaCorta(c.fecha)} ${c.hora.slice(0, 5)}` +
    (c.grupo ? ` (${c.grupo}${c.publicado ? ', publicado' : ''})` : ' (sin grupo)');
  const n = lista.length;
  const primero = lista[0];
  return {
    titulo: n === 1 ? `Cancelación en AimHarder: ${primero.alumno}` : `${n} cancelaciones en AimHarder`,
    cuerpoCorto:
      n === 1
        ? `${primero.modalidad} ${diaSemanaIso(primero.fecha)} ${primero.hora.slice(0, 5)}${primero.grupo ? ` · ${primero.grupo}` : ''}. Sigue apuntado: quítalo en la Agenda.`
        : `${lista.map((c) => c.alumno.split(/\s+/)[0]).join(', ')}. Siguen apuntados: quítalos en la Agenda.`,
    cuerpoLargo: `Señor Cubero, ${n === 1 ? 'este niño ha cancelado' : 'estos niños han cancelado'} en AimHarder y ${n === 1 ? 'sigue apuntado' : 'siguen apuntados'} en la app:\n${lista.map(linea).join('\n')}\n\nEn la Agenda, arriba, pulse «Ver y quitar».`,
  };
}
