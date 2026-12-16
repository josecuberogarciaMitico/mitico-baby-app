// 16/12/2026 (Jose): en Ocio, el niño NUEVO del listado de AimHarder (sin ficha)
// tiene su Alta/Test creada sola si AimHarder trae teléfono y fecha. Lógica pura:
// decide a quién crearle el alta. El servidor evita repetidos.
import { normalizeRosterName } from '../../core/sessions/rosterSync';
import type {
  OcioAimHarderEstadoAlumnoApp,
  OcioAimHarderTurnoApp,
} from '../../services/aimharder/aimHarderContract';

export type AltaOcioAutomatica = {
  nombre: string;
  telefono: string;
  fechaNacimiento: string;
  diaFijo: 'Jueves' | 'Sábado' | 'Domingo';
};

export function diaFijoOcio(fechaIso: string): AltaOcioAutomatica['diaFijo'] | '' {
  const m = String(fechaIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const dia = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  return dia === 4 ? 'Jueves' : dia === 6 ? 'Sábado' : dia === 0 ? 'Domingo' : '';
}

export function altasOcioAutomaticas(
  turnos: OcioAimHarderTurnoApp[],
  estados: Record<string, OcioAimHarderEstadoAlumnoApp>
): AltaOcioAutomatica[] {
  const vistos = new Set<string>();
  const lista: AltaOcioAutomatica[] = [];
  for (const turno of turnos || []) {
    const diaFijo = diaFijoOcio(turno.fecha);
    for (const a of turno.asistentes || []) {
      const clave = normalizeRosterName(a.nombre || '');
      if (!clave || vistos.has(clave)) continue;
      if (estados[clave]?.resultado === 'EXISTENTE') continue;
      const telefono = String(a.telefono || '').replace(/\D/g, '');
      const fecha = String(a.fechaNacimiento || '').slice(0, 10);
      if (!diaFijo || telefono.length < 9 || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) continue;
      vistos.add(clave);
      lista.push({ nombre: String(a.nombre).trim(), telefono: String(a.telefono).trim(), fechaNacimiento: fecha, diaFijo });
    }
  }
  return lista;
}
