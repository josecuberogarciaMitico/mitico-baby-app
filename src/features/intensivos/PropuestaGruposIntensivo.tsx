import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { preguntarApp } from '../../components/dialogos';
import { etiquetaPistaVisualApp } from '../../lib/appHelpers';
import { nombreTablero } from '../agenda/GruposTableroAgenda';
import { ordenarGruposPorNivel } from '../agenda/ordenGruposNivel';
import { codigoNivel } from './gruposFijosLogic';
import {
  DESTINO_SIN_COLOCAR_INTENSIVO,
  destinoAlumnoPropuestaIntensivo,
  diferenciasPropuestaIntensivo,
  moverAlumnoPropuestaIntensivo,
  pendientesColocarPropuestaIntensivo,
  pistaPorNivelesPropuesta,
  sincronizarPropuestaIntensivo,
} from './intensiveProposalSync';
import type { RecomendacionGrupoIntensivoDiaApp } from './intensiveTypes';
import { textoAlta } from './intensivosNuevosLogic';
import { motivosAlta, useNovedadesIntensivos } from './novedadesIntensivos';
import '../agenda/GruposTablero.css';
import './cambiosIntensivo.css';

// Primeros grupos de un intensivo (31/12, Jose: «está raro y es lioso»). Se abre con la propuesta
// ya hecha y los grupos a la vista; se toca a un niño para cambiarlo y un solo botón los crea en
// los 4 días. Al crearlos, los cambios se hacen ya en Entrenamientos.

type Recomendacion = RecomendacionGrupoIntensivoDiaApp;
type Dia = { intensivo_dia_id: string; intensivo_id: string; numero_dia: number; fecha: string };
type Textos = { trabajo: string; observacionesAuto: string; observaciones: string };

type Props = {
  intensivoId: string;
  dias: Dia[];
  inscritosIds: string[];
  propuesta: Recomendacion[];
  destinos: Record<string, string>;
  cargando: boolean;
  /** Lo que haya fallado al proponer o crear: se enseña aquí, junto al botón. */
  error: string;
  setPropuesta: (valor: Recomendacion[]) => void;
  setDestinos: (valor: Record<string, string>) => void;
  /** Pide la propuesta y la deja igual en todos los días. */
  proponer: () => Promise<void>;
  /** Crea en todos los días los grupos que se ven. */
  usar: () => Promise<void>;
  leerRecomendador: (diaId: string) => Promise<Recomendacion[]>;
  avisosGrupo: (ninos: Recomendacion[]) => { estado: string; mensajes: string[] };
  textosGrupo: (nombreGrupo: string, ninos: Recomendacion[]) => Textos;
  guardarTextos: (nombreGrupo: string, textos: Pick<Textos, 'trabajo' | 'observaciones'>) => void;
  irAAlumnos: () => void;
};

type GrupoPropuesto = { nombre: string; titulo: string; niveles: string; pista: string; ninos: Recomendacion[]; estado: string; avisos: string[] };

const nivelNino = (n: Recomendacion) => (n.fuente_nivel === 'Sin nivel' ? '' : codigoNivel(n.nivel_resumen));
const nivelVisible = (codigo: string) => (codigo === 'INICIACION' ? 'INIC' : codigo);
const cuantos = (n: number) => `${n} ${n === 1 ? 'niño' : 'niños'}`;

export function PropuestaGruposIntensivo(props: Props) {
  const { dias, inscritosIds, propuesta, destinos, cargando } = props;
  // Los 4 días salen iguales: se trabaja sobre el primero y cada cambio se aplica a todos.
  const dia = dias[0];
  const diasIds = dias.map((d) => d.intensivo_dia_id);
  const delDia = propuesta.filter((r) => r.intensivo_dia_id === dia.intensivo_dia_id);
  const { nuevosIds, sobrantes } = diferenciasPropuestaIntensivo(delDia, inscritosIds);
  const pendientes = pendientesColocarPropuestaIntensivo(delDia, destinos);
  const sinAnadir = useNovedadesIntensivos().nuevos.find((i) => i.intensivoId === props.intensivoId)?.nuevos || [];

  const [ninoId, setNinoId] = useState('');
  const [textosDe, setTextosDe] = useState('');
  const [fallo, setFallo] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const ocupado = cargando || trabajando;

  const porNombre = new Map<string, Recomendacion[]>();
  delDia.forEach((r) => {
    const destino = destinoAlumnoPropuestaIntensivo(destinos, r);
    if (destino !== DESTINO_SIN_COLOCAR_INTENSIVO) porNombre.set(destino, [...(porNombre.get(destino) || []), r]);
  });
  const grupos: GrupoPropuesto[] = ordenarGruposPorNivel(
    [...porNombre].map(([nombre, lista]) => {
      const ninos = [...lista].sort((a, b) => a.nivel_orden - b.nivel_orden || a.alumno.localeCompare(b.alumno, 'es'));
      return {
        nombre_grupo: nombre,
        nivel_grupo: [...new Set(ninos.map((n) => n.nivel_resumen).filter(Boolean))].join(' / '),
        pista: pistaPorNivelesPropuesta(ninos.map(nivelNino)) || ninos[0].pista_recomendada,
        ninos,
      };
    }),
  ).map((g, i) => {
    const { estado, mensajes } = props.avisosGrupo(g.ninos);
    return {
      nombre: g.nombre_grupo, titulo: `Grupo ${i + 1}`, niveles: g.nivel_grupo.replace('INICIACION', 'INICIACIÓN'),
      pista: g.pista || '', ninos: g.ninos, estado, avisos: estado === 'BLOQUEADO' || estado === 'SUPERVISION_JOSE' ? mensajes : [],
    };
  });
  const bloqueado = grupos.find((g) => g.estado === 'BLOQUEADO');
  const sinNivel = delDia.filter((n) => !nivelNino(n) && !pendientes.includes(n));

  async function hacer(fn: () => Promise<void>) {
    setTrabajando(true);
    setFallo('');
    try {
      await fn();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se ha podido hacer.');
    }
    setTrabajando(false);
  }

  // Al abrir sin propuesta, se pide sola (una vez: si falla queda el botón).
  const pedida = useRef(false);
  const vacia = delDia.length === 0 && inscritosIds.length > 0;
  useEffect(() => {
    if (!vacia || pedida.current || cargando) return;
    pedida.current = true;
    void hacer(props.proponer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vacia, cargando]);

  // Si se apunta o se quita un niño del curso, la propuesta se pone al día sola: los nuevos quedan
  // sin colocar. Si desaparecieran todos es más probable un fallo de carga, y no se toca nada.
  const fiable = inscritosIds.length > 0 && delDia.length > 0 && sobrantes.length < delDia.length;
  const firma = [...nuevosIds, '|', ...sobrantes.map((r) => r.alumno_id)].join();
  const intentada = useRef('');
  useEffect(() => {
    if (!fiable || cargando || firma === '|' || intentada.current === firma) return;
    intentada.current = firma;
    void hacer(async () => {
      const filasBase = nuevosIds.length
        ? (await props.leerRecomendador(dia.intensivo_dia_id)).filter((f) => nuevosIds.includes(f.alumno_id))
        : [];
      const r = sincronizarPropuestaIntensivo({ propuesta, destinos, dias, inscritosIds, filasBase });
      props.setPropuesta(r.propuesta);
      props.setDestinos(r.destinos);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma, fiable, cargando]);

  const nino = delDia.find((n) => n.alumno_id === ninoId);
  const conTextos = grupos.find((g) => g.nombre === textosDe);
  const colocados = delDia.length - pendientes.length;

  function mover(alumnoId: string, destino: string) {
    let nombre = destino;
    if (destino === 'nuevo') {
      const usados = [...new Set([...delDia.map((r) => r.grupo_recomendado), ...Object.values(destinos)])]
        .map((n) => Number(n.match(/Grupo\s+(\d+)/i)?.[1] || 0));
      nombre = `Grupo ${Math.max(0, ...usados) + 1}`;
    }
    props.setDestinos(moverAlumnoPropuestaIntensivo(destinos, diasIds, alumnoId, nombre));
    setNinoId('');
  }

  async function otraVez() {
    const tocada = delDia.some((r) => destinoAlumnoPropuestaIntensivo(destinos, r) !== r.grupo_recomendado);
    if (tocada && !await preguntarApp('¿Volver a proponer los grupos? Se pierden los cambios que has hecho aquí.')) return;
    await hacer(props.proponer);
  }

  const aviso = (fallo || props.error) && <p className="hoja-aviso is-ojo" role="alert">{fallo || props.error}</p>;
  const porResolver = pendientes.length
    ? `Falta colocar a ${cuantos(pendientes.length)}`
    : bloqueado
      ? `Arregla el ${bloqueado.titulo} antes de seguir`
      : '';

  return (
    <section className="ci pg" aria-label="Primeros grupos del curso">
      {grupos.length > 0 && (
        <p className="ci-nota">
          <b>{grupos.length} {grupos.length === 1 ? 'grupo' : 'grupos'} · {colocados} de {inscritosIds.length} niños colocados.</b>{' '}
          Toca a un niño para cambiarlo de grupo.
        </p>
      )}

      {pendientes.length > 0 && (
        <div className="ci-pendientes">
          <strong>{cuantos(pendientes.length)} sin colocar</strong>
          <ul>
            {pendientes.map((n) => (
              <li key={n.alumno_id}>
                <span>{nombreTablero(n.alumno)} <small>{nivelNino(n) || 'sin nivel'}</small></span>
                <button type="button" disabled={ocupado} onClick={() => setNinoId(n.alumno_id)}>Elegir grupo</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {sinNivel.length > 0 && (
        <p className="hoja-aviso is-ojo">
          {sinNivel.map((n) => nombreTablero(n.alumno)).join(', ')}: aún sin nivel. {sinNivel.length === 1 ? 'Sale' : 'Salen'} con Iniciación. Si no te encaja, toca su nombre y elige otro grupo.
        </p>
      )}

      {sinAnadir.length > 0 && (
        <div className="ci-pendientes">
          <strong>{sinAnadir.length === 1 ? 'Falta 1 niño de AimHarder' : `Faltan ${sinAnadir.length} niños de AimHarder`}</strong>
          <ul>
            {sinAnadir.map((n) => (
              <li key={n.nombre}>
                <span>{nombreTablero(n.nombre)} <small>{textoAlta(n, motivosAlta.get(n.nombre.trim().toUpperCase()))}</small></span>
                <button type="button" onClick={props.irAAlumnos}>Ver</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {vacia && aviso}
      {vacia && (ocupado
        ? <p className="ci-nota" role="status">Preparando la propuesta de grupos…</p>
        : <button type="button" className="pg-usar" onClick={() => void hacer(props.proponer)}>Proponer los grupos</button>)}

      {grupos.length > 0 && (
        <>
          <div className="gt-tablero">
            {grupos.map((g) => (
              <section key={g.nombre} className={`gt-col ${/grande/i.test(g.pista) ? 'gt-col--grande' : 'gt-col--pequena'}`} aria-label={g.titulo}>
                <div className="gt-barra" />
                <header className="gt-cab">
                  <div className="gt-titulo"><b>{g.titulo}</b><span className="gt-niveles">{g.niveles}</span><span className="gt-num">{cuantos(g.ninos.length)}</span></div>
                  <div className="gt-meta"><span className="gt-pista">{etiquetaPistaVisualApp(g.pista)}</span></div>
                </header>
                {g.avisos.map((a) => <div key={a} className="gt-aviso">{a}</div>)}
                <ul className="gt-ninos">
                  {g.ninos.map((n) => (
                    <li key={n.alumno_id}>
                      <button type="button" className="gt-nino pg-nino" disabled={ocupado} aria-label={`Cambiar de grupo a ${nombreTablero(n.alumno)}`} onClick={() => setNinoId(n.alumno_id)}>
                        <span className="gt-nombre">{nombreTablero(n.alumno)}</span>
                        <span className={`gt-nivel${nivelNino(n) ? '' : ' is-sin'}`}>{nivelVisible(nivelNino(n)) || 'sin nivel'}</span>
                        <span className="gt-edad">{n.edad ?? ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <footer className="gt-pie"><button type="button" onClick={() => setTextosDe(g.nombre)}>Trabajo y obs.</button></footer>
              </section>
            ))}
          </div>
          <div className="pg-final">
            {aviso}
            <button type="button" className="pg-usar" disabled={ocupado || Boolean(porResolver)} onClick={() => void hacer(props.usar)}>
              {ocupado ? 'Un momento…' : porResolver || `Usar estos grupos los ${dias.length} días`}
            </button>
            <p className="ci-nota">Se crean sin publicar. Entrenadores, puntos y cambios de cada día, en Entrenamientos.</p>
            <button type="button" className="ci-enlace" disabled={ocupado} onClick={() => void otraVez()}>Volver a proponer los grupos</button>
          </div>
        </>
      )}

      {nino && (
        <Ventana titulo={nombreTablero(nino.alumno)} detalle={`${nivelNino(nino) || 'Sin nivel'}${nino.edad ? ` · ${nino.edad} años` : ''} · los ${dias.length} días`} cerrar={() => setNinoId('')}>
          <div className="hoja-cuerpo pg-cuerpo">
            <h4>¿A qué grupo?</h4>
            <div className="ci-opciones">
              {grupos.map((g) => {
                const aqui = g.ninos.some((n) => n.alumno_id === ninoId);
                return (
                  <button key={g.nombre} type="button" className="ci-opcion" aria-pressed={aqui} onClick={() => (aqui ? setNinoId('') : mover(ninoId, g.nombre))}>
                    <b>{g.titulo}</b>
                    <small>{aqui ? 'Está aquí' : `${g.niveles || 'sin nivel'} · ${cuantos(g.ninos.length)}`}</small>
                  </button>
                );
              })}
              {!grupos.some((g) => g.ninos.length === 1 && g.ninos[0].alumno_id === ninoId) && (
                <button type="button" className="ci-opcion" onClick={() => mover(ninoId, 'nuevo')}><b>Grupo nuevo</b><small>Empieza con este niño</small></button>
              )}
            </div>
            {!pendientes.includes(nino) && (
              <div className="ci-otros"><button type="button" onClick={() => mover(ninoId, DESTINO_SIN_COLOCAR_INTENSIVO)}>Dejar sin colocar</button></div>
            )}
          </div>
        </Ventana>
      )}
      {conTextos && (
        <VentanaTextos
          grupo={conTextos}
          textos={props.textosGrupo(conTextos.nombre, conTextos.ninos)}
          cerrar={() => setTextosDe('')}
          guardar={(t) => { props.guardarTextos(conTextos.nombre, t); setTextosDe(''); }}
        />
      )}
    </section>
  );
}

function VentanaTextos({ grupo, textos, cerrar, guardar }: {
  grupo: GrupoPropuesto; textos: Textos; cerrar: () => void; guardar: (t: Pick<Textos, 'trabajo' | 'observaciones'>) => void;
}) {
  const [trabajo, setTrabajo] = useState(textos.trabajo);
  const [observaciones, setObservaciones] = useState(textos.observaciones);
  return (
    <Ventana titulo={`Trabajo y observaciones · ${grupo.titulo}`} detalle="Para el Día 1. El resto de días se prepara con los reportes." cerrar={cerrar}>
      <div className="hoja-cuerpo">
        <h4 id="pg-trabajo">Trabajo diario</h4>
        <textarea aria-labelledby="pg-trabajo" rows={6} value={trabajo} onChange={(e) => setTrabajo(e.target.value)} />
        <h4 id="pg-obs">Observaciones</h4>
        {textos.observacionesAuto && <p className="ci-nota pg-auto">{textos.observacionesAuto}</p>}
        <textarea aria-labelledby="pg-obs" rows={3} placeholder="Añade algo más, si quieres" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </div>
      <footer><button type="button" className="is-si" onClick={() => guardar({ trabajo, observaciones })}>Guardar</button></footer>
    </Ventana>
  );
}

function Ventana({ titulo, detalle, cerrar, children }: { titulo: string; detalle: string; cerrar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });
  return createPortal(
    <div className="hoja-fondo" onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="hoja ci-hoja" role="dialog" aria-modal="true" aria-labelledby="pg-titulo">
        <header>
          <div><h3 id="pg-titulo">{titulo}</h3><small>{detalle}</small></div>
          <button type="button" className="hoja-cerrar" aria-label="Cerrar" onClick={cerrar}>✕</button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
