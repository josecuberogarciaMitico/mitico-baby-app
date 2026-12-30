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
  if (n.alumnoId) return 'Ya tiene ficha: falta añadirlo al intensivo';
  if (n.alta === 'PENDIENTE_ENVIO') return 'Nuevo: su Alta/Test está lista para enviar';
  if (n.alta === 'ENVIADO') return 'Alta/Test enviada, esperando respuesta';
  if (n.alta === 'RESPONDIDO') return 'Ha respondido: valida su nivel en Altas / Test';
  if (n.alta === 'VALIDADO') return 'Nivel validado: añádelo desde Altas / Test';
  if (n.alta === 'DESCARTADO') return 'Descartaste su Alta/Test';
  if (n.alta === 'ANADIDO') return 'Alta/Test terminada, pero no está en este intensivo';
  return motivo ? `Nuevo: no puedo preparar su Alta/Test (${motivo})` : 'Nuevo: necesita Alta/Test';
}
