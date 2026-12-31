/**
 * 31/12 (Jose): «¿tengo que ir uno a uno publicando?». Publica de una vez los
 * grupos listos del turno abierto, con una sola pregunta. Es lo mismo que pulsar
 * «Publicar» en cada uno: no cierra la semana ni toca los demás turnos (eso es
 * «Cerrar semana y avisar», en agendaWeekClosing.ts).
 */
export type GrupoParaPublicar = {
  id: string;
  titulo: string;
  entrenadores: string;
  publicado: boolean;
  listo: boolean;
  falta: string | null;
  aviso: string | null;
};

export function gruposListosParaPublicar<T extends GrupoParaPublicar>(grupos: T[]): T[] {
  return grupos.filter((g) => !g.publicado && g.listo);
}

export function preguntaPublicarTurno(grupos: GrupoParaPublicar[]): string {
  const listos = gruposListosParaPublicar(grupos);
  const pendientes = grupos.filter((g) => !g.publicado && !g.listo);
  return [
    `¿Publicar los ${listos.length} grupos listos de este turno? Cada entrenador podrá ver el suyo.`,
    listos.map((g) => `• ${g.titulo} · ${g.entrenadores}${g.aviso ? ` (⚠️ ${g.aviso})` : ''}`).join('\n'),
    pendientes.length
      ? `No se publican:\n${pendientes.map((g) => `• ${g.titulo}: ${g.falta || 'pendiente de completar'}`).join('\n')}`
      : '',
  ].filter(Boolean).join('\n\n');
}

/** Publica uno detrás de otro. Si uno falla, sigue con los demás y devuelve cuáles no salieron. */
export async function publicarGruposTurno(
  grupos: GrupoParaPublicar[],
  publicarUno: (grupoId: string) => Promise<void>
): Promise<string[]> {
  const fallos: string[] = [];
  for (const g of gruposListosParaPublicar(grupos)) {
    try {
      await publicarUno(g.id);
    } catch (err) {
      fallos.push(`${g.titulo}: ${err instanceof Error ? err.message : 'no se pudo publicar'}`);
    }
  }
  return fallos;
}
