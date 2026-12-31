import { parsePastedRoster, rosterTextForServerImport } from '../../core/imports/pastedRoster';
import { normalizeRosterName } from '../../core/sessions/rosterSync';
import type {
  DiaIntensivoFormState,
  GrupoIntensivoFormState,
  IntensivoFormState,
  PlantillaCuatroSesionesIntensivoState,
} from './intensiveTypes';

export function intensivoInicial(): IntensivoFormState {
  return { temporada: '', nombre: '', lugar: 'Madrid SnowZone', estado: 'Abierto' };
}

export function diaIntensivoInicial(): DiaIntensivoFormState {
  return { fecha: '', hora_inicio: '18:00', hora_fin: '20:00' };
}

export function plantillaCuatroSesionesInicial(): PlantillaCuatroSesionesIntensivoState {
  return { fechaInicio: '', horaInicio: '18:00', horaFin: '20:00', tipo: 'cuatro_dias' };
}

export function grupoIntensivoInicial(): GrupoIntensivoFormState {
  return {
    nombre_grupo: 'Grupo Intensivo',
    nivel_grupo: '',
    pista: 'Pequeña/Grande',
    punto_encuentro: '5',
    trabajo_diario: '',
    observaciones_importantes: '',
    entrenador_id: '',
    entrenador_apoyo_id: '',
    alumnos_ids: [],
    publicado: true,
  };
}

function addDaysIso(dateIso: string, days: number): string {
  const match = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error('La fecha inicial del intensivo no es válida.');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.toISOString().slice(0, 10) !== dateIso) {
    throw new Error('La fecha inicial del intensivo no es válida.');
  }
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function calcularFechasCuatroSesionesIntensivo(
  fechaInicio: string,
  tipo: PlantillaCuatroSesionesIntensivoState['tipo']
): string[] {
  if (!fechaInicio) return [];
  const offsets = tipo === 'cuatro_dias'
    ? [0, 1, 2, 3]
    : tipo === 'dos_fines_semana'
      ? [0, 1, 7, 8]
      : [0, 7, 14, 21];
  return offsets.map((offset) => addDaysIso(fechaInicio, offset));
}

export function nombreTipoCuatroSesionesIntensivo(
  tipo: PlantillaCuatroSesionesIntensivoState['tipo']
): string {
  if (tipo === 'cuatro_dias') return '4 días seguidos';
  if (tipo === 'dos_fines_semana') return '2 fines de semana consecutivos';
  if (tipo === 'cuatro_sabados') return '4 sábados';
  return '4 domingos';
}

export function grupoEdadIntensivo(
  fechaNacimiento?: string | null,
  fechaReferencia = new Date()
): 'Sin edad' | 'Mayores' | 'Pequeños' {
  if (!fechaNacimiento) return 'Sin edad';
  const nacimiento = new Date(`${fechaNacimiento}T00:00:00`);
  if (Number.isNaN(nacimiento.getTime())) return 'Sin edad';
  let edad = fechaReferencia.getFullYear() - nacimiento.getFullYear();
  const diferenciaMes = fechaReferencia.getMonth() - nacimiento.getMonth();
  if (diferenciaMes < 0 || (diferenciaMes === 0 && fechaReferencia.getDate() < nacimiento.getDate())) edad -= 1;
  return edad >= 7 ? 'Mayores' : 'Pequeños';
}

// Listado pegado de un intensivo: se limpia igual que en Baby antes de enviarlo a
// volcar_alumnos_intensivo_app (un niño por línea, sin «[Invitado]» ni textos de
// la pantalla de AimHarder, y con el nivel al final si venía escrito).
export function prepareIntensiveRosterImport(rawText: string): {
  serverText: string;
  names: string[];
} {
  const parsed = parsePastedRoster(rawText);
  return {
    serverText: rosterTextForServerImport(rawText),
    names: parsed.names,
  };
}

// Nombres del listado que la base de datos no ha devuelto en el resultado (los
// ha descartado sin avisar: p. ej. con guion o apóstrofo, antes de la migración
// 20261015_000001).
export function intensiveRosterNamesNotRead(
  names: string[],
  result: Array<{ alumno: string | null }>
): string[] {
  const read = new Set(result.map((row) => normalizeRosterName(row.alumno)).filter(Boolean));
  return names.filter((name) => !read.has(normalizeRosterName(name)));
}
