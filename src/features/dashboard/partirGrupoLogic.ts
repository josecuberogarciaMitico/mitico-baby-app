// Trabajo en pista · «✂️ Partir grupo» (07/12/2026, Jose): reglas puras.

export type GrupoParaPartir = {
  grupo_id: string;
  pista?: string | null;
  entrenador_id?: string | null;
  entrenador_apoyo_id?: string | null;
  entrenador_tercero_id?: string | null;
};

export type EntrenadorParaPartir = { entrenador_id: string; nombre_completo: string; activo?: boolean | null };

/** Pista propuesta para el grupo nuevo: si el original es de pequeña, grande; si no, la misma. */
export function pistaPorDefecto(pistaOrigen: string | null | undefined): string {
  const p = String(pistaOrigen || '').toLowerCase();
  if (p.includes('peque') && !p.includes('grande')) return 'Grande';
  if (p.includes('grande') && !p.includes('peque')) return 'Grande';
  return 'Pequeña/Grande';
}

/** Entrenadores activos que no llevan ya un grupo de este turno, por nombre. */
export function entrenadoresLibres(entrenadores: EntrenadorParaPartir[], grupos: GrupoParaPartir[]) {
  const ocupados = new Set(
    grupos.flatMap((g) => [g.entrenador_id, g.entrenador_apoyo_id, g.entrenador_tercero_id]).filter(Boolean) as string[]
  );
  return entrenadores
    .filter((e) => e.activo !== false && !ocupados.has(e.entrenador_id))
    .sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo, 'es'));
}

/** Motivo por el que aún no se puede partir (o null si se puede). */
export function motivoNoPartir(total: number, elegidos: number, entrenadorId: string): string | null {
  if (elegidos === 0) return 'Marca los niños que pasan al grupo nuevo.';
  if (elegidos >= total) return 'Deja al menos un niño en el grupo original.';
  if (!entrenadorId) return 'Elige el entrenador del grupo nuevo.';
  return null;
}
