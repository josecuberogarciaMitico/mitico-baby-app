// Intensivos (31/12, Jose): los grupos se cambian en un solo sitio, el día abierto en
// Entrenamientos. Aquí se calcula qué pasa cada día antes de guardar nada: el mismo
// grupo de otro día se busca por los niños que comparten, no por el nombre (el nombre
// se reescribe solo con los niveles). Si no está claro, se pregunta. No guarda nada.
import { ordenarGruposPorNivel } from '../agenda/ordenGruposNivel';
import { codigoNivel, grupoDeNino, grupoNuevoDelDia, idsColocados, type GrupoDelDia } from './gruposFijosLogic';

export type GrupoCurso = GrupoDelDia & { entrenadorId?: string | null };
export type DiaCurso = { diaId: string; numero: number; fecha: string; sesionId: string | null; grupos: GrupoCurso[] };
export type Hasta = 'final' | 'dia';

/** Lo que se manda a `aplicar_cambios_intensivo_app`. */
export type CambioIntensivo =
  | { dia: string; tipo: 'mover'; alumno_id: string; origen: string; destino: string }
  | { dia: string; tipo: 'meter'; alumno_id: string; nombre: string; nivel: string; destino: string }
  | { dia: string; tipo: 'grupo_nuevo'; alumnos: string[]; nombre: string; nivel: string; origen: string }
  | { dia: string; tipo: 'juntar'; origen: string; destino: string }
  | { dia: string; tipo: 'entrenador'; destino: string; entrenador_id: string; excepcional: boolean };

export type LineaPlan = {
  diaId: string;
  numero: number;
  fecha: string;
  /** cambia: se guarda · elige: falta decir a qué grupo · el resto no toca ese día. */
  estado: 'cambia' | 'igual' | 'reporte' | 'sin_grupos' | 'distinto' | 'elige';
  texto: string;
  opciones?: { valor: string; texto: string }[];
  cambio?: CambioIntensivo;
};

export type ConReporte = (diaId: string, alumnoId: string) => boolean;

/** Mismos números que el tablero de Entrenamientos (orden fijo por nivel). */
export function gruposNumerados(dia: DiaCurso) {
  return ordenarGruposPorNivel(dia.grupos).map((g, i) => ({ ...g, numero: i + 1 }));
}

export function tituloGrupo(dia: DiaCurso, grupoId: string) {
  const g = gruposNumerados(dia).find((x) => x.grupo_id === grupoId);
  return g ? `Grupo ${g.numero}` : 'Grupo';
}

const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0].toLowerCase().replace(/^\p{L}/u, (c) => c.toUpperCase());

/** «Ana, Luis y 3 más», para reconocer un grupo por quién está. */
export function quienEsta(g: GrupoDelDia) {
  const n = g.alumnos.map((a) => primerNombre(a.alumno));
  if (n.length === 0) return 'sin niños';
  return n.length <= 3 ? n.join(', ') : `${n.slice(0, 2).join(', ')} y ${n.length - 2} más`;
}

const comunes = (a: GrupoDelDia, b: GrupoDelDia, sinContar: Set<string>) =>
  a.alumnos.filter((x) => !sinContar.has(x.alumno_id) && b.alumnos.some((y) => y.alumno_id === x.alumno_id)).length;

function unicoMejor(g: GrupoDelDia, candidatos: GrupoDelDia[], sinContar: Set<string>) {
  const puntos = candidatos.map((c) => ({ c, n: comunes(g, c, sinContar) })).sort((a, b) => b.n - a.n);
  if (!puntos.length || puntos[0].n === 0 || puntos[1]?.n === puntos[0].n) return null;
  return puntos[0];
}

/** El mismo grupo en otro día: el que comparte más niños, en los dos sentidos. Con dudas, null. */
export function mismoGrupo(g: GrupoDelDia, deReferencia: GrupoDelDia[], delOtroDia: GrupoCurso[], sinContar: string[] = []): GrupoCurso | null {
  const fuera = new Set(sinContar);
  const mejor = unicoMejor(g, delOtroDia, fuera);
  if (!mejor || unicoMejor(mejor.c, deReferencia, fuera)?.c.grupo_id !== g.grupo_id) return null;
  const tam = (x: GrupoDelDia) => x.alumnos.filter((a) => !fuera.has(a.alumno_id)).length;
  return mejor.n * 2 >= Math.min(tam(g), tam(mejor.c)) ? (mejor.c as GrupoCurso) : null;
}

/** Días a los que afecta: el abierto y, si es «hasta el final», los siguientes. Los anteriores nunca. */
export function diasAfectados(dias: DiaCurso[], diaId: string, hasta: Hasta) {
  const abierto = dias.find((d) => d.diaId === diaId);
  if (!abierto) return [];
  if (hasta === 'dia') return [abierto];
  return dias.filter((d) => d.numero >= abierto.numero).sort((a, b) => a.numero - b.numero);
}

type Base = { dias: DiaCurso[]; diaId: string; hasta: Hasta; conReporte: ConReporte };

function porDias(e: Base, hacer: (d: DiaCurso, abierto: DiaCurso) => Omit<LineaPlan, 'diaId' | 'numero' | 'fecha'>): LineaPlan[] {
  const abierto = e.dias.find((d) => d.diaId === e.diaId);
  if (!abierto) return [];
  return diasAfectados(e.dias, e.diaId, e.hasta).map((d) => ({
    diaId: d.diaId,
    numero: d.numero,
    fecha: d.fecha,
    ...(d.grupos.length === 0
      ? { estado: 'sin_grupos' as const, texto: 'Todavía no tiene grupos' }
      : hacer(d, abierto)),
  }));
}

const etiqueta = (d: DiaCurso) => `Día ${d.numero}`;
const REPORTE = { estado: 'reporte' as const, texto: 'Ya tiene reporte: ese día no se toca' };

/** Cambiar a un niño de grupo, meterlo si no está en ninguno, o sacarlo a un grupo nuevo. */
export function planNino(
  e: Base & {
    nino: { alumno_id: string; alumno: string; nivel: string };
    /** Id de un grupo del día abierto, o `nuevo`. */
    destino: string;
    /** Grupo elegido a mano en los días que no estaban claros (`-` = ese día no cambia). */
    elecciones?: Record<string, string>;
  },
): LineaPlan[] {
  const { nino } = e;
  return porDias(e, (d, abierto) => {
    const actual = grupoDeNino(nino.alumno_id, d.grupos);
    if (e.conReporte(d.diaId, nino.alumno_id)) return REPORTE;
    const de = actual ? tituloGrupo(d, actual.grupo_id) : 'Sin colocar';
    if (e.destino === 'nuevo') {
      if (!actual) return { estado: 'igual', texto: 'No está en ningún grupo' };
      if (actual.alumnos.length < 2) return { estado: 'igual', texto: `Ya está solo en ${de}` };
      const nuevo = grupoNuevoDelDia(d.grupos, nino.nivel);
      return {
        estado: 'cambia',
        texto: `${de} → grupo nuevo`,
        cambio: { dia: etiqueta(d), tipo: 'grupo_nuevo', alumnos: [nino.alumno_id], nombre: nuevo.nombre, nivel: nuevo.nivel, origen: actual.grupo_id },
      };
    }
    const elegido = e.elecciones?.[d.diaId];
    const ref = abierto.grupos.find((g) => g.grupo_id === e.destino);
    const destino =
      d.diaId === e.diaId ? ref
        : elegido ? d.grupos.find((g) => g.grupo_id === elegido)
          : ref && mismoGrupo(ref, abierto.grupos, d.grupos, [nino.alumno_id]);
    // Los días en que hay que elegir conservan su lista aunque ya se haya elegido.
    const dudoso = d.diaId !== e.diaId && Boolean(ref) && !mismoGrupo(ref as GrupoCurso, abierto.grupos, d.grupos, [nino.alumno_id]);
    const opciones = dudoso
      ? [
          ...gruposNumerados(d).map((g) => ({ valor: g.grupo_id, texto: `Grupo ${g.numero}: ${quienEsta(g)}` })),
          { valor: '-', texto: 'Ese día no cambia' },
        ]
      : undefined;
    if (elegido === '-') return { estado: 'igual', texto: 'No cambia', opciones };
    if (!destino) return { estado: 'elige', texto: 'Los grupos son distintos ese día. ¿A cuál va?', opciones };
    const a = tituloGrupo(d, destino.grupo_id);
    if (actual?.grupo_id === destino.grupo_id) return { estado: 'igual', texto: `Ya está en ${a}`, opciones };
    return {
      estado: 'cambia',
      texto: `${de} → ${a}`,
      opciones,
      cambio: actual
        ? { dia: etiqueta(d), tipo: 'mover', alumno_id: nino.alumno_id, origen: actual.grupo_id, destino: destino.grupo_id }
        : { dia: etiqueta(d), tipo: 'meter', alumno_id: nino.alumno_id, nombre: nino.alumno, nivel: codigoNivel(nino.nivel) || 'INICIACION', destino: destino.grupo_id },
    };
  });
}

function gemelo(d: DiaCurso, abierto: DiaCurso, grupoId: string) {
  const ref = abierto.grupos.find((g) => g.grupo_id === grupoId);
  if (!ref) return null;
  return d.diaId === abierto.diaId ? ref : mismoGrupo(ref, abierto.grupos, d.grupos);
}
const DISTINTO = { estado: 'distinto' as const, texto: 'Los grupos son distintos: no cambia. Hazlo abriendo ese día' };

/** Partir un grupo: los niños elegidos pasan a uno nuevo. */
export function planPartir(e: Base & { grupoId: string; alumnos: string[] }): LineaPlan[] {
  return porDias(e, (d, abierto) => {
    const g = gemelo(d, abierto, e.grupoId);
    if (!g) return DISTINTO;
    const salen = g.alumnos.filter((a) => e.alumnos.includes(a.alumno_id));
    if (salen.some((a) => e.conReporte(d.diaId, a.alumno_id))) return REPORTE;
    if (salen.length === 0) return { estado: 'igual', texto: 'No están en ese grupo' };
    if (salen.length === g.alumnos.length) return { estado: 'igual', texto: 'Ya están solos en su grupo' };
    const { nombre, nivel } = grupoNuevoDelDia(d.grupos, salen[0].nivel);
    return {
      estado: 'cambia',
      texto: `${tituloGrupo(d, g.grupo_id)} se queda con ${g.alumnos.length - salen.length} · el nuevo, con ${salen.length}`,
      cambio: { dia: etiqueta(d), tipo: 'grupo_nuevo', alumnos: salen.map((a) => a.alumno_id), nombre, nivel, origen: g.grupo_id },
    };
  });
}

/** Juntar dos grupos: `saleId` se vacía y desaparece; `quedaId` conserva entrenador y publicación. */
export function planJuntar(e: Base & { quedaId: string; saleId: string }): LineaPlan[] {
  return porDias(e, (d, abierto) => {
    const queda = gemelo(d, abierto, e.quedaId);
    const sale = gemelo(d, abierto, e.saleId);
    if (!queda || !sale || queda.grupo_id === sale.grupo_id) return DISTINTO;
    if (sale.alumnos.some((a) => e.conReporte(d.diaId, a.alumno_id))) return REPORTE;
    return {
      estado: 'cambia',
      texto: `${tituloGrupo(d, sale.grupo_id)} pasa a ${tituloGrupo(d, queda.grupo_id)} · ${sale.alumnos.length + queda.alumnos.length} niños`,
      cambio: { dia: etiqueta(d), tipo: 'juntar', origen: sale.grupo_id, destino: queda.grupo_id },
    };
  });
}

export function planEntrenador(e: Base & { grupoId: string; entrenadorId: string; excepcional: boolean }): LineaPlan[] {
  return porDias(e, (d, abierto) => {
    const g = gemelo(d, abierto, e.grupoId);
    if (!g) return DISTINTO;
    if (g.alumnos.some((a) => e.conReporte(d.diaId, a.alumno_id))) return REPORTE;
    const titulo = tituloGrupo(d, g.grupo_id);
    if (g.entrenadorId === e.entrenadorId) return { estado: 'igual', texto: `Ya lleva ${titulo}` };
    return {
      estado: 'cambia',
      texto: `Lleva ${titulo}`,
      cambio: { dia: etiqueta(d), tipo: 'entrenador', destino: g.grupo_id, entrenador_id: e.entrenadorId, excepcional: e.excepcional },
    };
  });
}

export const cambiosDelPlan = (plan: LineaPlan[]) => plan.flatMap((l) => (l.cambio ? [l.cambio] : []));
/** Se puede guardar si cambia algo y no queda ningún día por elegir. */
export const planListo = (plan: LineaPlan[]) => cambiosDelPlan(plan).length > 0 && !plan.some((l) => l.estado === 'elige');

export type InscritoCurso = {
  alumno_id: string;
  alumno: string;
  nivel: string;
  /** Día en que se apuntó: los anteriores no cuentan para él. */
  desde?: string | null;
  /** Primer día en que ya no viene (dejó el curso). */
  baja?: string | null;
};

export const leToca = (n: InscritoCurso, fecha: string) => (!n.desde || n.desde <= fecha) && (!n.baja || n.baja > fecha);

export function sinColocar(dia: DiaCurso, inscritos: InscritoCurso[]) {
  if (dia.grupos.length === 0) return [];
  const dentro = idsColocados(dia.grupos);
  return inscritos.filter((n) => leToca(n, dia.fecha) && !dentro.has(n.alumno_id));
}

/**
 * Desde qué día deja el curso. Si el día abierto ya tiene su reporte o vino, se cuenta
 * y lo deja desde el siguiente. Null si ya no queda ninguno.
 */
export function bajaDesde(dias: DiaCurso[], diaId: string, vino: (diaId: string) => boolean) {
  const quedan = diasAfectados(dias, diaId, 'final');
  const ultimo = quedan.reduce((n, d, i) => (vino(d.diaId) ? i : n), -1);
  const libres = quedan.slice(ultimo + 1);
  return libres.length ? { desde: libres[0].fecha, dias: libres.map((d) => d.numero) } : null;
}

export type CeldaCurso = { diaId: string; texto: string; tipo: 'grupo' | 'falta_grupo' | 'no_viene' | 'fuera'; cambia: boolean };
export type FilaCurso = { alumno_id: string; alumno: string; nivel: string; recupera: boolean; baja: string | null; celdas: CeldaCurso[] };

/** Niños por días, solo para mirar. `cambia` marca el día en que pasa a otro grupo. */
export function tablaCurso(dias: DiaCurso[], inscritos: InscritoCurso[], noViene: (diaId: string, alumnoId: string) => boolean): FilaCurso[] {
  const ordenados = [...dias].sort((a, b) => a.numero - b.numero);
  const apuntados = new Set(inscritos.map((n) => n.alumno_id));
  const recuperan = new Map<string, InscritoCurso>();
  for (const d of ordenados) for (const g of d.grupos) for (const a of g.alumnos) if (!apuntados.has(a.alumno_id)) recuperan.set(a.alumno_id, a);
  const fila = (n: InscritoCurso, recupera: boolean): FilaCurso => {
    let antes: { dia: DiaCurso; grupo: GrupoDelDia } | null = null;
    const celdas = ordenados.map((d): CeldaCurso => {
      const grupo = grupoDeNino(n.alumno_id, d.grupos);
      if (!grupo) {
        const falta = !recupera && d.grupos.length > 0 && leToca(n, d.fecha);
        return { diaId: d.diaId, texto: falta ? '?' : '–', tipo: falta ? 'falta_grupo' : 'fuera', cambia: false };
      }
      // Con dudas no se marca: mejor no señalar un cambio que quizá no lo es.
      const esperado: GrupoCurso | null = antes && mismoGrupo(antes.grupo, antes.dia.grupos, d.grupos, [n.alumno_id]);
      const cambia = Boolean(esperado && esperado.grupo_id !== grupo.grupo_id);
      antes = { dia: d, grupo };
      if (noViene(d.diaId, n.alumno_id)) return { diaId: d.diaId, texto: 'No', tipo: 'no_viene', cambia: false };
      return { diaId: d.diaId, texto: tituloGrupo(d, grupo.grupo_id).replace('Grupo ', ''), tipo: 'grupo', cambia };
    });
    return { alumno_id: n.alumno_id, alumno: n.alumno, nivel: n.nivel, recupera, baja: n.baja || null, celdas };
  };
  const clave = (f: FilaCurso) => Number(f.celdas.find((c) => c.tipo === 'grupo')?.texto || 99);
  return [...inscritos.map((n) => fila(n, false)), ...[...recuperan.values()].map((n) => fila(n, true))]
    .sort((a, b) => clave(a) - clave(b) || a.alumno.localeCompare(b.alumno, 'es'));
}
