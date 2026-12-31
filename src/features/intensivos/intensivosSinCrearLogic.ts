// Intensivos que están en AimHarder y no en la app (31/12, Jose): lógica pura del aviso.
import type { TurnoLista } from '../agenda/listaAutomaticaLogic';

export type DiaCurso = { intensivo_id: string; fecha: string; hora_inicio: string; hora_fin: string };
export type IntensivoSinCrear = {
  clave: string;
  hora: string;
  /** Días que ya enseña AimHarder (lee 13 días). */
  vistos: string[];
  /** Los que faltan hasta 4, a la misma hora cada semana. Es una suposición: se pregunta. */
  supuestos: string[];
  ninos: { nombre: string; nuevo: boolean }[];
};
export type IntensivoPorRevisar = { clave: string; fecha: string; hora: string; intensivoId: string; horaCurso: string | null };

const MAX_DIAS = 4;
const DURACION_MIN = 120;
const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const normal = (h: string) => hhmm(min(h.padStart(5, '0')));
const mas7 = (f: string) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
};
export const horaFinIntensivo = (hora: string) => hhmm(min(normal(hora)) + DURACION_MIN);

const nombres = (t: TurnoLista) => new Set((t.ninos || []).map((n) => n.nombre.trim().toUpperCase()));
/** Mismo curso si comparten al menos la mitad de los niños del turno más pequeño. */
function mismoCurso(a: TurnoLista, b: TurnoLista) {
  const x = nombres(a);
  const y = nombres(b);
  const menor = Math.min(x.size, y.size);
  return menor > 0 && normal(a.hora) === normal(b.hora) && [...x].filter((n) => y.has(n)).length * 2 >= menor;
}

export function intensivosSinCrear(turnos: TurnoLista[], dias: DiaCurso[]): { sinCrear: IntensivoSinCrear[]; revisar: IntensivoPorRevisar[] } {
  const res = { sinCrear: [] as IntensivoSinCrear[], revisar: [] as IntensivoPorRevisar[] };
  // Sin los días de los cursos cargados, todo parecería sin crear.
  if (!dias.length) return res;
  const deInt = turnos
    .filter((t) => t.modalidad === 'INTENSIVOS' && (t.ninos || []).length > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora));

  const grupos: TurnoLista[][] = [];
  for (const t of deInt) {
    const g = grupos.find((x) => x.some((y) => mismoCurso(y, t)));
    if (g) g.push(t);
    else grupos.push([t]);
  }

  for (const g of grupos) {
    const cursoDe = (t: TurnoLista) => {
      const ini = min(normal(t.hora));
      const delDia = dias.filter((d) => d.fecha.slice(0, 10) === t.fecha);
      return (
        delDia.find((d) => min(d.hora_inicio) === ini) ||
        delDia.find((d) => min(d.hora_inicio) < ini + DURACION_MIN && ini < min(d.hora_fin)) ||
        null
      );
    };
    const cursos = g.map(cursoDe);
    const conocido = cursos.find(Boolean);
    if (conocido) {
      // El curso existe: no se ofrece otro. Solo se dice qué no cuadra para que se enlacen.
      g.forEach((t, i) => {
        const c = cursos[i];
        if (c && min(c.hora_inicio) === min(normal(t.hora))) return;
        const deEse = dias.filter((d) => d.intensivo_id === conocido.intensivo_id).length;
        if (!c && deEse >= MAX_DIAS) return;
        res.revisar.push({
          clave: `${t.fecha}|${normal(t.hora)}`,
          fecha: t.fecha,
          hora: normal(t.hora),
          intensivoId: (c || conocido).intensivo_id,
          horaCurso: c ? c.hora_inicio.slice(0, 5) : null,
        });
      });
      continue;
    }
    const vistos = [...new Set(g.map((t) => t.fecha))].slice(0, MAX_DIAS);
    const supuestos: string[] = [];
    let ronda = vistos;
    while (vistos.length + supuestos.length < MAX_DIAS) {
      ronda = ronda.map(mas7);
      for (const f of ronda) if (vistos.length + supuestos.length < MAX_DIAS && !vistos.includes(f)) supuestos.push(f);
    }
    const ninos = new Map<string, { nombre: string; nuevo: boolean }>();
    g.forEach((t) => (t.ninos || []).forEach((n) => ninos.set(n.nombre.trim().toUpperCase(), { nombre: n.nombre, nuevo: n.nuevo })));
    res.sinCrear.push({ clave: `${vistos[0]}|${normal(g[0].hora)}`, hora: normal(g[0].hora), vistos, supuestos, ninos: [...ninos.values()] });
  }
  return res;
}

const parte = (f: string, o: Intl.DateTimeFormatOptions) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-ES', { timeZone: 'UTC', ...o });
export const diaLargo = (f: string) => parte(f, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
export const diaCorto = (f: string) => parte(f, { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '');

/** Como los que ya pone Jose: «INTENSIVO DOMINGO ENERO». Se puede cambiar antes de crear. */
export function nombreSugerido(i: IntensivoSinCrear) {
  const dias = [...new Set(i.vistos.map((f) => parte(f, { weekday: 'long' })))].join(' Y ');
  return `INTENSIVO ${dias} ${parte(i.vistos[0], { month: 'long' })}`.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function preguntaCrear(i: IntensivoSinCrear) {
  const nuevos = i.ninos.filter((n) => n.nuevo).length;
  const conFicha = i.ninos.length - nuevos;
  return [
    `¿Crear este intensivo, de ${i.hora} a ${horaFinIntensivo(i.hora)}?`,
    '',
    `Días que ya están en AimHarder: ${i.vistos.map(diaCorto).join(', ')}.`,
    i.supuestos.length ? `Los demás aún no se ven y los pongo cada semana: ${i.supuestos.map(diaCorto).join(', ')}. Si no son esos, cámbialos después en Fechas.` : '',
    `Niños: ${conFicha} con ficha entran ya${nuevos ? ` y ${nuevos} ${nuevos === 1 ? 'nuevo queda' : 'nuevos quedan'} con su Alta/Test preparada` : ''}.`,
    '',
    'Nombre del curso:',
  ]
    .filter((x, n, todo) => x || (n > 0 && todo[n - 1] !== ''))
    .join('\n');
}
