import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { EnlaceWhatsappFamilia, nombreTablero } from '../agenda/GruposTableroAgenda';
import {
  bajaDesde,
  cambiosDelPlan,
  gruposNumerados,
  planEntrenador,
  planJuntar,
  planListo,
  planNino,
  planPartir,
  quienEsta,
  sinColocar,
  tituloGrupo,
  type CambioIntensivo,
  type DiaCurso,
  type GrupoCurso,
  type Hasta,
  type InscritoCurso,
  type LineaPlan,
} from './cambiosCursoLogic';
import { codigoNivel, grupoDeNino, grupoRecomendado } from './gruposFijosLogic';
import './cambiosIntensivo.css';

// Intensivos dentro de Entrenamientos (31/12, Jose): el único sitio donde se cambian los
// grupos del curso. Franja con los días, niños sin colocar y una hoja que pregunta «¿hasta
// cuándo?» y enseña cómo queda cada día antes de guardar.

export type SolicitudIntensivo =
  | { tipo: 'nino'; alumnoId: string; destino?: string }
  | { tipo: 'partir'; grupoId: string }
  | { tipo: 'juntar'; grupoId: string }
  | { tipo: 'entrenador'; grupoId: string; entrenadorId: string; excepcional: boolean };

export type SugerenciaIntensivo = { alumno_id: string; alumno: string; grupo_origen_id: string; grupo_destino_id: string; motivo: string };

type Props = {
  diaId: string;
  dias: { intensivo_dia_id: string; numero_dia: number; fecha: string }[];
  /** Cambia cuando cambian los grupos del día abierto: vuelve a leer el curso. */
  firma: string;
  /** Grupos sin niños del día abierto (la lectura del curso no los trae). */
  vacios: GrupoCurso[];
  inscritos: InscritoCurso[];
  nombreEntrenador: (id?: string | null) => string;
  leerDias: () => Promise<DiaCurso[]>;
  conReporte: (diaId: string, alumnoId: string) => boolean;
  vino: (diaId: string, alumnoId: string) => boolean;
  noViene: (diaId: string, alumnoId: string) => boolean;
  sugerencias: (diaId: string) => Promise<SugerenciaIntensivo[]>;
  aplicar: (cambios: CambioIntensivo[], dias: DiaCurso[]) => Promise<void>;
  dejarCurso: (alumnoId: string, desde: string, debeDias: boolean) => Promise<void>;
  abrirDia: (diaId: string) => void;
  marcarNoViene: (grupoId: string, alumnoId: string, noVieneAhora: boolean) => void;
  solicitud: SolicitudIntensivo | null;
  pedir: (s: SolicitudIntensivo | null) => void;
  /** Enlace de WhatsApp de la familia, si la ficha tiene teléfono. */
  whatsapp: (alumnoId: string) => string | null;
  soloLectura: boolean;
  /** Los niños sin colocar y las sugerencias solo se enseñan donde se organizan los grupos. */
  conAvisos: boolean;
};

const fechaCorta = (fecha: string) =>
  new Date(`${fecha.slice(0, 10)}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
const mensajeError = (e: unknown) => (e instanceof Error ? e.message : 'No se ha podido guardar.');

export function CambiosIntensivoAgenda(props: Props) {
  const { diaId, inscritos, solicitud, pedir, soloLectura } = props;
  const [leidos, setLeidos] = useState<DiaCurso[] | null>(null);
  const [fallo, setFallo] = useState('');
  const [vuelta, setVuelta] = useState(0);
  const [propuestas, setPropuestas] = useState<SugerenciaIntensivo[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const claveDias = props.dias.map((d) => d.intensivo_dia_id).join('|');

  useEffect(() => {
    let vivo = true;
    setFallo('');
    props.leerDias()
      .then((d) => { if (vivo) setLeidos(d); })
      .catch((e) => { if (vivo) setFallo(mensajeError(e)); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveDias, props.firma, vuelta]);
  useEffect(() => setPropuestas(null), [diaId, props.firma]);

  const dias = useMemo(
    () => leidos?.map((d) => (d.diaId === diaId
      ? { ...d, grupos: [...d.grupos, ...props.vacios.filter((v) => !d.grupos.some((g) => g.grupo_id === v.grupo_id))] }
      : d)) || null,
    [leidos, diaId, props.vacios],
  );
  const abierto = dias?.find((d) => d.diaId === diaId) || null;
  const pendientes = abierto ? sinColocar(abierto, inscritos) : [];

  async function buscar() {
    setBuscando(true);
    try { setPropuestas(await props.sugerencias(diaId)); } catch (e) { setFallo(mensajeError(e)); }
    setBuscando(false);
  }

  return (
    <section className="ci" aria-label="Días del intensivo">
      <div className="ci-dias">
        {props.dias.map((d) => {
          const curso = dias?.find((x) => x.diaId === d.intensivo_dia_id);
          const faltan = curso ? sinColocar(curso, inscritos).length : 0;
          const sel = d.intensivo_dia_id === diaId;
          return (
            <button key={d.intensivo_dia_id} type="button" aria-current={sel ? 'date' : undefined} onClick={() => { if (!sel) props.abrirDia(d.intensivo_dia_id); }}>
              <b>Día {d.numero_dia}</b>
              <span>{fechaCorta(d.fecha)}</span>
              <small className={curso && (faltan || !curso.grupos.length) ? 'is-ojo' : ''}>
                {!curso ? ' ' : !curso.grupos.length ? 'Sin grupos' : faltan ? `${faltan} sin colocar` : 'Todos colocados'}
              </small>
            </button>
          );
        })}
      </div>
      {fallo && (
        <p className="ci-fallo">No he podido leer los días del curso: {fallo} <button type="button" onClick={() => setVuelta((n) => n + 1)}>Reintentar</button></p>
      )}

      {props.conAvisos && abierto && pendientes.length > 0 && (
        <div className="ci-pendientes">
          <strong>{pendientes.length === 1 ? '1 niño sin colocar' : `${pendientes.length} niños sin colocar`}</strong>
          <ul>
            {pendientes.map((n) => {
              const rec = soloLectura || !codigoNivel(n.nivel) ? null : grupoRecomendado(n.nivel, abierto.grupos);
              return (
                <li key={n.alumno_id}>
                  <span>{nombreTablero(n.alumno)} <small>{codigoNivel(n.nivel) || 'sin nivel'}</small></span>
                  {!soloLectura && (
                    <button type="button" onClick={() => pedir({ tipo: 'nino', alumnoId: n.alumno_id, destino: rec?.grupo_id })}>
                      {rec ? `Meter en ${tituloGrupo(abierto, rec.grupo_id)}` : 'Elegir grupo'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {props.conAvisos && !soloLectura && abierto && abierto.numero >= 2 && abierto.grupos.length > 1 && (
        propuestas === null ? (
          <button type="button" className="ci-enlace" disabled={buscando} onClick={() => void buscar()}>
            {buscando ? 'Mirando los reportes…' : '¿Alguien encaja mejor en otro grupo?'}
          </button>
        ) : propuestas.length === 0 ? (
          <p className="ci-nota">Con los últimos reportes, yo no cambiaría a nadie.</p>
        ) : (
          <div className="ci-pendientes is-idea">
            <strong>Según los últimos reportes</strong>
            <ul>
              {propuestas.map((s) => (
                <li key={s.alumno_id}>
                  <span>{nombreTablero(s.alumno)} <small>{tituloGrupo(abierto, s.grupo_origen_id)} → {tituloGrupo(abierto, s.grupo_destino_id)} · {s.motivo}</small></span>
                  <button type="button" onClick={() => pedir({ tipo: 'nino', alumnoId: s.alumno_id, destino: s.grupo_destino_id })}>Ver cambio</button>
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {solicitud && dias && abierto && createPortal(
        <Hoja key={JSON.stringify(solicitud)} {...props} solicitud={solicitud} cursoDias={dias} abierto={abierto} />,
        document.body,
      )}
    </section>
  );
}

function Hoja(props: Omit<Props, 'solicitud'> & { solicitud: SolicitudIntensivo; cursoDias: DiaCurso[]; abierto: DiaCurso }) {
  const { solicitud: s, cursoDias, abierto, inscritos, pedir } = props;
  const inscrito = s.tipo === 'nino' ? inscritos.find((n) => n.alumno_id === s.alumnoId) : undefined;
  const actual = s.tipo === 'nino' ? grupoDeNino(s.alumnoId, abierto.grupos) : null;
  const delGrupo = actual?.alumnos.find((a) => s.tipo === 'nino' && a.alumno_id === s.alumnoId);
  const nino = delGrupo || inscrito;
  // Quien recupera no es del curso: solo viene este día.
  const recupera = s.tipo === 'nino' && !inscrito;
  const quedanDias = cursoDias.some((d) => d.numero > abierto.numero);
  const [hasta, setHasta] = useState<Hasta>(recupera || !quedanDias || s.tipo === 'entrenador' ? 'dia' : 'final');
  const [destino, setDestino] = useState((s.tipo === 'nino' && s.destino) || '');
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  const [salen, setSalen] = useState<string[]>([]);
  const [otro, setOtro] = useState('');
  const [queda, setQueda] = useState(s.tipo === 'juntar' ? s.grupoId : '');
  const [paso, setPaso] = useState<'cambio' | 'baja'>('cambio');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const cerrar = () => { if (!guardando) pedir(null); };
  useEffect(() => {
    // Escape cierra solo esta hoja, no el turno que hay detrás.
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); cerrar(); } };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  });

  const grupos = gruposNumerados(abierto);
  const grupo = s.tipo === 'nino' ? actual : abierto.grupos.find((g) => g.grupo_id === s.grupoId) || null;
  if (s.tipo === 'nino' ? !nino : !grupo) return null;

  const base = { dias: cursoDias, diaId: abierto.diaId, hasta, conReporte: props.conReporte };
  let plan: LineaPlan[] = [];
  let titulo = '';
  let boton = '';
  if (s.tipo === 'nino' && nino) {
    titulo = nombreTablero(nino.alumno);
    boton = actual ? 'Cambiar de grupo' : 'Meter en el grupo';
    if (destino) plan = planNino({ ...base, nino, destino, elecciones });
  } else if (s.tipo === 'partir') {
    titulo = `Partir ${tituloGrupo(abierto, s.grupoId)}`;
    boton = 'Partir el grupo';
    if (salen.length) plan = planPartir({ ...base, grupoId: s.grupoId, alumnos: salen });
  } else if (s.tipo === 'juntar') {
    titulo = `Juntar ${tituloGrupo(abierto, s.grupoId)}`;
    boton = 'Juntar los grupos';
    if (otro) plan = planJuntar({ ...base, quedaId: queda, saleId: queda === otro ? s.grupoId : otro });
  } else if (s.tipo === 'entrenador') {
    titulo = nombreTablero(props.nombreEntrenador(s.entrenadorId));
    boton = 'Cambiar entrenador';
    plan = planEntrenador({ ...base, grupoId: s.grupoId, entrenadorId: s.entrenadorId, excepcional: s.excepcional });
  }

  async function hacer(fn: () => Promise<void>) {
    setGuardando(true);
    setError('');
    try {
      await fn();
      pedir(null);
    } catch (e) {
      setError(mensajeError(e));
      setGuardando(false);
    }
  }

  const enlaceFamilia = s.tipo === 'nino' ? props.whatsapp(s.alumnoId) : null;
  const noVieneHoy = s.tipo === 'nino' && props.noViene(abierto.diaId, s.alumnoId);
  const vinoHoy = s.tipo === 'nino' && props.vino(abierto.diaId, s.alumnoId);
  const baja = s.tipo === 'nino' && inscrito && !inscrito.baja
    ? bajaDesde(cursoDias, abierto.diaId, (d) => props.vino(d, s.alumnoId) || props.conReporte(d, s.alumnoId))
    : null;
  const diasBaja = baja ? baja.dias.map((n) => `Día ${n}`).join(', ').replace(/, ([^,]*)$/, ' y $1') : '';

  const opcion = (id: string, activo: boolean, titulo1: string, detalle: string, elegir: () => void) => (
    <button key={id} type="button" className="ci-opcion" aria-pressed={activo} onClick={elegir}>
      <b>{titulo1}</b>
      <small>{detalle}</small>
    </button>
  );
  const nivelesDe = (g: GrupoCurso) => (g.nivel_grupo || '').replace('INICIACION', 'INICIACIÓN') || 'sin nivel';

  return (
    <div className="hoja-fondo" onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="hoja ci-hoja" role="dialog" aria-modal="true" aria-labelledby="ci-titulo">
        <header>
          <div>
            <h3 id="ci-titulo">{titulo}</h3>
            <small>
              Día {abierto.numero} · {fechaCorta(abierto.fecha)}
              {s.tipo === 'nino' && ` · ${actual ? tituloGrupo(abierto, actual.grupo_id) : 'sin colocar'}`}
              {s.tipo === 'entrenador' && ` · ${tituloGrupo(abierto, s.grupoId)}`}
            </small>
          </div>
          <button type="button" className="hoja-cerrar" aria-label="Cerrar" onClick={cerrar}>✕</button>
        </header>

        {paso === 'baja' && baja && s.tipo === 'nino' ? (
          <>
            <div className="hoja-cuerpo">
              <h4>Deja el curso desde el Día {baja.dias[0]}. ¿Se le {baja.dias.length === 1 ? 'debe' : 'deben'} {diasBaja}?</h4>
              <p className="ci-nota">Sale de los grupos de {baja.dias.length === 1 ? 'ese día' : 'esos días'}. Lo anterior se queda como está y no le cuenta como falta. Si se le deben, salen en «Faltas y recuperaciones».</p>
              {error && <p className="hoja-aviso is-ojo" role="alert">{error}</p>}
            </div>
            <footer>
              <button type="button" className="is-si" disabled={guardando} onClick={() => void hacer(() => props.dejarCurso(s.alumnoId, baja.desde, true))}>Sí, se le deben</button>
              <button type="button" className="is-si" disabled={guardando} onClick={() => void hacer(() => props.dejarCurso(s.alumnoId, baja.desde, false))}>No se le debe nada</button>
              <button type="button" disabled={guardando} onClick={() => { setPaso('cambio'); setError(''); }}>Volver</button>
            </footer>
          </>
        ) : (
          <>
            <div className="hoja-cuerpo">
              {s.tipo === 'nino' && (
                <>
                  <h4>¿A qué grupo?</h4>
                  <div className="ci-opciones">
                    {grupos.filter((g) => g.grupo_id !== actual?.grupo_id).map((g) =>
                      opcion(g.grupo_id, destino === g.grupo_id, `Grupo ${g.numero}`, `${nivelesDe(g)} · ${g.alumnos.length} ${g.alumnos.length === 1 ? 'niño' : 'niños'}`, () => { setDestino(g.grupo_id); setElecciones({}); }))}
                    {actual && actual.alumnos.length > 1 && opcion('nuevo', destino === 'nuevo', 'Grupo nuevo', 'Sin publicar y sin entrenador', () => { setDestino('nuevo'); setElecciones({}); })}
                  </div>
                </>
              )}
              {s.tipo === 'partir' && grupo && (
                <>
                  <h4>¿Quién pasa al grupo nuevo?</h4>
                  <div className="ci-opciones">
                    {grupo.alumnos.map((a) => opcion(a.alumno_id, salen.includes(a.alumno_id), nombreTablero(a.alumno), a.nivel || 'sin nivel', () =>
                      setSalen((v) => (v.includes(a.alumno_id) ? v.filter((x) => x !== a.alumno_id) : [...v, a.alumno_id]))))}
                  </div>
                  {salen.length === grupo.alumnos.length
                    ? <p className="hoja-aviso is-ojo">Deja al menos un niño en el grupo.</p>
                    : <p className="ci-nota">El grupo nuevo sale sin publicar y sin entrenador.</p>}
                </>
              )}
              {s.tipo === 'juntar' && grupo && (
                <>
                  <h4>¿Con cuál?</h4>
                  <div className="ci-opciones">
                    {grupos.filter((g) => g.grupo_id !== s.grupoId).map((g) =>
                      opcion(g.grupo_id, otro === g.grupo_id, `Grupo ${g.numero}`, quienEsta(g), () => { setOtro(g.grupo_id); setQueda(abierto.grupos.find((x) => x.grupo_id === g.grupo_id)?.entrenadorId && !abierto.grupos.find((x) => x.grupo_id === s.grupoId)?.entrenadorId ? g.grupo_id : s.grupoId); }))}
                  </div>
                  {otro && (
                    <>
                      <h4>¿Qué entrenador se queda?</h4>
                      <div className="ci-opciones">
                        {[s.grupoId, otro].map((id) => {
                          const e = abierto.grupos.find((g) => g.grupo_id === id)?.entrenadorId;
                          return opcion(id, queda === id, e ? nombreTablero(props.nombreEntrenador(e)) : 'Sin entrenador', `El de ${tituloGrupo(abierto, id)}`, () => setQueda(id));
                        })}
                      </div>
                    </>
                  )}
                </>
              )}

              {recupera ? (
                <p className="ci-nota">Está recuperando: el cambio es solo para este día.</p>
              ) : quedanDias && (
                <>
                  <h4>¿Hasta cuándo?</h4>
                  <div className="ci-opciones">
                    {opcion('final', hasta === 'final', 'Hasta el final', `Desde el Día ${abierto.numero}`, () => setHasta('final'))}
                    {opcion('dia', hasta === 'dia', 'Solo este día', `Día ${abierto.numero}`, () => setHasta('dia'))}
                  </div>
                </>
              )}

              {plan.length > 0 && (
                <>
                  <h4>Así queda</h4>
                  <ul className="ci-plan">
                    {plan.map((l) => (
                      <li key={l.diaId} className={`is-${l.estado}`}>
                        <b>Día {l.numero}</b>
                        <span>{l.texto}</span>
                        {l.opciones && (
                          <select aria-label={`Grupo del Día ${l.numero}`} value={elecciones[l.diaId] || ''} onChange={(e) => setElecciones((v) => ({ ...v, [l.diaId]: e.target.value }))}>
                            <option value="" disabled>Elige…</option>
                            {l.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                          </select>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {error && <p className="hoja-aviso is-ojo" role="alert">{error} No se ha cambiado ningún día.</p>}
              {s.tipo === 'nino' && (!props.soloLectura || enlaceFamilia) && (
                <div className="ci-otros">
                  {enlaceFamilia && <EnlaceWhatsappFamilia url={enlaceFamilia} />}
                  {!props.soloLectura && actual && (noVieneHoy || !vinoHoy) && (
                    <button type="button" disabled={guardando} onClick={() => { pedir(null); props.marcarNoViene(actual.grupo_id, s.alumnoId, noVieneHoy); }}>
                      {noVieneHoy ? 'Al final sí viene este día' : 'No viene este día'}
                    </button>
                  )}
                  {!props.soloLectura && baja && <button type="button" className="is-peligro" disabled={guardando} onClick={() => { setPaso('baja'); setError(''); }}>Deja el curso</button>}
                </div>
              )}
            </div>
            <footer>
              <button type="button" className="is-si" disabled={guardando || props.soloLectura || !planListo(plan)} onClick={() => void hacer(() => props.aplicar(cambiosDelPlan(plan), cursoDias))}>
                {guardando ? 'Guardando…' : boton}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
