// Nuevos de Intensivos (30/12): apuntados en AimHarder que no están en el intensivo.

export type NuevoIntensivo = {
  nombre: string;
  invitado: boolean;
  /** Ficha conocida: no necesita Alta/Test, solo entrar en el intensivo. */
  alumnoId: string | null;
  /** Estado de su Alta/Test más reciente; null si no tiene. */
  alta: string | null;
  desde: string | null;
};
export type IntensivoNuevos = {
  intensivoId: string;
  intensivo: string;
  leidoAt: string;
  apuntados: number;
  nuevos: NuevoIntensivo[];
};
export type ResultadoAltas = {
  creadas?: Array<{ nombre: string }>;
  falta_dato?: Array<{ nombre: string; motivo: string }>;
  revisar?: Array<{ nombre: string; motivo: string }>;
};

/** Niños sin ficha ni Alta/Test, por intensivo. `hechos` evita pedir dos veces lo mismo. */
export function altasPorPreparar(lista: IntensivoNuevos[], hechos: Set<string>) {
  return lista
    .map((i) => ({
      intensivoId: i.intensivoId,
      nombres: i.nuevos.filter((n) => !n.alumnoId && !n.alta && !hechos.has(`${i.intensivoId}|${n.nombre}`)).map((n) => n.nombre),
    }))
    .filter((i) => i.nombres.length > 0);
}

export function textoAlta(n: NuevoIntensivo, motivo?: string) {
  if (n.alumnoId) return 'Ya tiene ficha y no necesita test: ya puedes añadirlo';
  if (n.alta === 'PENDIENTE_ENVIO') return 'Nuevo: su Alta/Test está lista para enviar';
  if (n.alta === 'ENVIADO') return 'Alta/Test enviada, esperando respuesta';
  if (n.alta === 'RESPONDIDO') return 'Ha respondido: falta validar su nivel';
  if (n.alta === 'VALIDADO') return 'Nivel validado: ya puedes añadirlo';
  if (n.alta === 'DESCARTADO') return 'Descartaste su Alta/Test';
  if (n.alta === 'ANADIDO') return 'Alta/Test terminada, pero no está en este intensivo';
  return motivo ? `Nuevo: no puedo preparar su Alta/Test (${motivo})` : 'Nuevo: necesita Alta/Test';
}

export const claveNombre = (x: string) =>
  String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().toUpperCase();

/** El Alta/Test que corresponde a ese niño (la más reciente de Intensivos, no la de otro intensivo). */
export function altaDelNuevo<A extends { nombre_completo: string; modalidad: string; estado: string; creado_at: string; intensivo_id?: string | null }>(
  n: NuevoIntensivo,
  intensivoId: string,
  altas: A[]
): A | null {
  return (
    altas
      .filter(
        (a) =>
          a.modalidad === 'INTENSIVOS' &&
          a.estado === n.alta &&
          (!a.intensivo_id || a.intensivo_id === intensivoId) &&
          claveNombre(a.nombre_completo) === claveNombre(n.nombre)
      )
      .sort((a, b) => b.creado_at.localeCompare(a.creado_at))[0] || null
  );
}

export type PasoNuevo = 'anadir_ficha' | 'enviar' | 'reenviar' | 'validar' | 'anadir_alta' | 'ver_altas' | null;

/** El único botón que toca ahora. Si no tenemos su Alta/Test a mano, lleva a Altas / Test. */
export function pasoDelNuevo(n: NuevoIntensivo, tieneAlta: boolean): PasoNuevo {
  if (n.alumnoId) return 'anadir_ficha';
  if (!n.alta || !tieneAlta) return 'ver_altas';
  if (n.alta === 'PENDIENTE_ENVIO') return 'enviar';
  if (n.alta === 'ENVIADO') return 'reenviar';
  if (n.alta === 'RESPONDIDO') return 'validar';
  if (n.alta === 'VALIDADO') return 'anadir_alta';
  return 'ver_altas';
}

export function resumenLectura(i: IntensivoNuevos, cancelados = 0) {
  const hora = new Date(i.leidoAt);
  const leido = Number.isNaN(hora.getTime())
    ? ''
    : ` · leído el ${hora.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
  const falta = i.nuevos.length
    ? `${i.nuevos.length} sin añadir al curso`
    : 'todos están en el curso';
  const fuera = cancelados ? ` · ${cancelados} ${cancelados === 1 ? 'inscrito ha cancelado' : 'inscritos han cancelado'}` : '';
  return `AimHarder: ${i.apuntados} ${i.apuntados === 1 ? 'apuntado' : 'apuntados'}, ${falta}${fuera}${leido}`;
}
