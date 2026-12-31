import { preguntarApp } from '../../components/dialogos';
import React, { useState } from 'react';
import { entrenadoresLibres, motivoNoPartir, pistaPorDefecto, type EntrenadorParaPartir, type GrupoParaPartir } from './partirGrupoLogic';

/**
 * Trabajo en pista · Ajustes de hoy · «✂️ Partir grupo» (07/12/2026, Jose).
 *
 * Un grupo se parte en dos en un solo paso: se marcan los niños que se van, se
 * elige entrenador y pista, y el grupo nuevo queda creado con su entrenador y
 * publicado (si el original lo estaba). La asistencia ya marcada se mantiene.
 * En Intensivos se puede repetir en los días siguientes.
 * Supabase: partir_grupo_en_pista_app (migración 20261207_partir_grupo_en_pista.sql).
 */

type Grupo = GrupoParaPartir & { nombre_grupo: string; publicado?: boolean | null };
type Nino = { alumno_id: string; alumno: string };

type Props = {
  grupos: Grupo[];
  entrenadores: EntrenadorParaPartir[];
  esIntensivo: boolean;
  nombreGrupoVisual: (grupo: Grupo, indice: number) => string;
  ninosDe: (grupo: Grupo) => Nino[];
  partir: (params: {
    p_grupo_id: string;
    p_alumnos_ids: string[];
    p_entrenador_id: string;
    p_pista: string;
    p_dias_siguientes: boolean;
  }) => Promise<unknown>;
  alTerminar: (mensaje: string) => Promise<void>;
  labelCampo: React.CSSProperties;
  inputCampo: React.CSSProperties;
  botonPrincipal: React.CSSProperties;
};

type DiaResultado = { fecha?: string; nombre?: string; publicado?: boolean; aviso?: string | null };

export function PartirGrupoPista(props: Props) {
  const { grupos, labelCampo, inputCampo } = props;
  const [grupoId, setGrupoId] = useState('');
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [entrenadorId, setEntrenadorId] = useState('');
  const [pista, setPista] = useState('');
  const [diasSiguientes, setDiasSiguientes] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const indice = grupos.findIndex((g) => g.grupo_id === grupoId);
  const grupo = indice >= 0 ? grupos[indice] : null;
  const ninos = grupo ? props.ninosDe(grupo) : [];
  const libres = entrenadoresLibres(props.entrenadores, grupos);
  const motivo = grupo ? motivoNoPartir(ninos.length, elegidos.length, entrenadorId) : 'Elige el grupo que se parte.';

  function elegirGrupo(id: string) {
    setGrupoId(id);
    setElegidos([]);
    setError('');
    const g = grupos.find((x) => x.grupo_id === id);
    setPista(pistaPorDefecto(g?.pista));
  }

  function alternar(id: string) {
    setElegidos((actual) => (actual.includes(id) ? actual.filter((x) => x !== id) : [...actual, id]));
  }

  async function confirmar() {
    if (!grupo || motivo) return;
    const entrenador = libres.find((e) => e.entrenador_id === entrenadorId);
    const nombres = ninos.filter((n) => elegidos.includes(n.alumno_id)).map((n) => n.alumno);
    const texto =
      `¿Partir ${props.nombreGrupoVisual(grupo, indice)}?\n\n` +
      `Grupo nuevo con ${entrenador?.nombre_completo || 'el entrenador elegido'} (pista ${pista}):\n${nombres.join(', ')}` +
      (props.esIntensivo && diasSiguientes ? '\n\nSe repite en los días siguientes del intensivo.' : '');
    if (!await preguntarApp(texto)) return;
    setGuardando(true);
    setError('');
    try {
      const res = (await props.partir({
        p_grupo_id: grupo.grupo_id,
        p_alumnos_ids: elegidos,
        p_entrenador_id: entrenadorId,
        p_pista: pista,
        p_dias_siguientes: props.esIntensivo && diasSiguientes,
      })) as { dias?: DiaResultado[] } | null;
      const dias = res?.dias || [];
      const lineas = dias.map((d) =>
        d.aviso && !d.nombre
          ? `${d.fecha || ''}: no se pudo (${d.aviso})`
          : `${d.fecha || ''}: ${d.nombre || 'grupo nuevo'}${d.publicado ? ' publicado' : ' sin publicar'}${d.aviso ? ` (${d.aviso})` : ''}`
      );
      await props.alTerminar(`Grupo partido. ${lineas.join(' · ')}`);
      setGrupoId('');
      setElegidos([]);
      setEntrenadorId('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo partir el grupo.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 9 }}>
      <label style={labelCampo}>
        Grupo que se parte
        <select value={grupoId} onChange={(e) => elegirGrupo(e.target.value)} style={inputCampo}>
          <option value="">Selecciona grupo…</option>
          {grupos.map((g, i) =>
            props.ninosDe(g).length >= 2 ? (
              <option key={g.grupo_id} value={g.grupo_id}>
                {props.nombreGrupoVisual(g, i)} · {props.ninosDe(g).length} niños
              </option>
            ) : null
          )}
        </select>
      </label>

      {grupo && (
        <>
          <div style={{ display: 'grid', gap: 4 }}>
            <span style={{ ...labelCampo, display: 'block' }}>Niños que pasan al grupo nuevo</span>
            {ninos.map((n) => (
              <label
                key={n.alumno_id}
                style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 36, fontSize: 14, fontWeight: 700 }}
              >
                <input
                  type="checkbox"
                  checked={elegidos.includes(n.alumno_id)}
                  onChange={() => alternar(n.alumno_id)}
                  style={{ width: 20, height: 20 }}
                />
                {n.alumno}
              </label>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 9 }}>
            <label style={labelCampo}>
              Entrenador del grupo nuevo
              <select value={entrenadorId} onChange={(e) => setEntrenadorId(e.target.value)} style={inputCampo}>
                <option value="">Selecciona entrenador…</option>
                {libres.map((e) => (
                  <option key={e.entrenador_id} value={e.entrenador_id}>
                    {e.nombre_completo}
                  </option>
                ))}
              </select>
            </label>
            <label style={labelCampo}>
              Pista
              <select value={pista} onChange={(e) => setPista(e.target.value)} style={inputCampo}>
                {['Pequeña', 'Grande', 'Pequeña/Grande'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {props.esIntensivo && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 800 }}>
              <input type="checkbox" checked={diasSiguientes} onChange={(e) => setDiasSiguientes(e.target.checked)} />
              Repetir en los días siguientes del intensivo
            </label>
          )}
        </>
      )}

      {error && <div style={{ color: '#b91c1c', fontWeight: 800, fontSize: 13 }}>{error}</div>}
      {grupo && motivo && <div style={{ color: '#64748b', fontSize: 12 }}>{motivo}</div>}

      <button
        type="button"
        disabled={guardando || Boolean(motivo)}
        onClick={() => void confirmar()}
        style={{ ...props.botonPrincipal, minHeight: 44, opacity: guardando || motivo ? 0.55 : 1 }}
      >
        {guardando ? 'Guardando…' : '✂️ Partir grupo'}
      </button>
    </div>
  );
}
