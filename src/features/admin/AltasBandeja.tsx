import { useState, type ReactNode } from 'react';
import type { AltaNivelInicialApp } from '../../core/enrolment/enrolmentTypes';
import type { NinoAltaResumen } from '../../core/enrolment/altasEnvio';
import {
  construirBandejaAltas,
  mensajeParaOficina,
  modalidadInicial,
  MODALIDADES_PESTANA,
  NOMBRE_MODALIDAD,
  seccionesModalidad,
  TEXTO_ACCION,
  type FilaBandeja,
  type ModalidadBandeja,
} from '../../core/enrolment/altasBandeja';
import { pedirTextoApp } from '../../components/dialogos';
import './AltasBandeja.css';

// 16-17/12/2026 (Jose): bandeja de Altas / Test por modalidad.
// Pestañas Baby · Ocio · Intensivos. Dentro: Por hacer (bloques por tarea),
// Esperando respuesta y Últimos cerrados (fecha de cierre y lo que contestó la
// familia). Una fila por niño y un botón por fila. El detalle de siempre se
// abre al tocar el nombre.
type Props = {
  altas: AltaNivelInicialApp[];
  faltaDato: Array<NinoAltaResumen & { fecha?: string | null }>;
  abiertaId: string;
  onAbrir: (id: string) => void;
  onEnviar: (alta: AltaNivelInicialApp) => void;
  onRecordar: (alta: AltaNivelInicialApp) => void;
  onCompletar: (nino: NinoAltaResumen & { fecha?: string | null }) => void;
  onBorrar: (alta: AltaNivelInicialApp) => void;
  /** Quita un nombre de «Para la oficina» (no toca su listado). */
  onBorrarOficina: (nino: NinoAltaResumen) => void;
  /** Lo que contestó la familia (título y respuesta legible). */
  respuestas?: (alta: AltaNivelInicialApp) => Array<[string, string]>;
  /** Texto extra (día de Ocio, intensivo…). */
  extra?: (fila: FilaBandeja) => string;
  renderDetalle: (alta: AltaNivelInicialApp) => ReactNode;
};

const CERRADOS_A_LA_VISTA = 8;

export function AltasBandeja({
  altas,
  faltaDato,
  abiertaId,
  onAbrir,
  onEnviar,
  onRecordar,
  onCompletar,
  onBorrar,
  onBorrarOficina,
  extra,
  respuestas,
  renderDetalle,
}: Props) {
  const bandeja = construirBandejaAltas(altas, faltaDato);
  const [modalidad, setModalidad] = useState<ModalidadBandeja>(() => modalidadInicial(bandeja));
  const [verTodosCerrados, setVerTodosCerrados] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const sec = seccionesModalidad(bandeja, modalidad);
  const totalPorHacer = sec.porHacer.reduce((t, g) => t + g.filas.length, 0);
  const cerrados = verTodosCerrados ? sec.cerrados : sec.cerrados.slice(0, CERRADOS_A_LA_VISTA);

  async function copiarParaOficina() {
    const texto = mensajeParaOficina(sec.oficina);
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      await pedirTextoApp('Copia el mensaje para la oficina', texto);
    }
  }

  function pulsar(fila: FilaBandeja) {
    const alta = fila.alta;
    if (fila.accion === 'completar' && fila.nino) return onCompletar(fila.nino);
    if (!alta) return;
    if (fila.accion === 'enviar') return onEnviar(alta);
    if (fila.accion === 'recordar') return onRecordar(alta);
    onAbrir(abiertaId === alta.id ? '' : alta.id);
  }

  function fila(f: FilaBandeja, verRespuestas: boolean) {
    const abierta = Boolean(f.alta && abiertaId === f.alta.id);
    const textoExtra = extra ? extra(f) : '';
    const cerrado = f.alta?.estado === 'ANADIDO' || f.alta?.estado === 'DESCARTADO';
    const contestado = verRespuestas && respuestas && f.alta ? respuestas(f.alta) : [];
    return (
      <li
        key={f.clave}
        className={`altas-bandeja__fila is-${f.modalidad.toLowerCase()}${abierta ? ' is-abierta' : ''}${
          f.alta?.estado === 'DESCARTADO' ? ' is-borrada' : ''
        }`}
      >
        <div className="altas-bandeja__fila-cabecera">
          <button
            type="button"
            className="altas-bandeja__nombre"
            onClick={() => f.alta && onAbrir(abierta ? '' : f.alta.id)}
            disabled={!f.alta}
            aria-expanded={f.alta ? abierta : undefined}
          >
            <strong>{f.nombre}</strong>
            <small>
              {!cerrado && f.fechaAlta ? `Alta ${f.fechaAlta} · ` : ''}
              {textoExtra ? `${textoExtra} · ` : ''}
              {f.detalle}
            </small>
          </button>
          <div className="altas-bandeja__acciones">
            {f.accion && (
              <button type="button" className={`altas-bandeja__boton is-${f.accion}`} onClick={() => pulsar(f)}>
                {(f.accion === 'revisar' || f.accion === 'anadir') && abierta ? 'Cerrar' : TEXTO_ACCION[f.accion]}
              </button>
            )}
            {((f.borrable && f.alta) || f.pestana === 'oficina') && (
              <button
                type="button"
                className="altas-bandeja__borrar"
                onClick={() => (f.alta ? onBorrar(f.alta) : f.nino && onBorrarOficina(f.nino))}
                aria-label={`Borrar a ${f.nombre} de la lista`}
                title="Borrar de la lista"
              >
                Borrar
              </button>
            )}
          </div>
        </div>
        {contestado.length > 0 && !abierta && (
          <ul className="altas-bandeja__respuestas" aria-label="Lo que contestó la familia">
            {contestado.map(([titulo, texto]) => (
              <li key={titulo}>
                <span>{titulo}</span> {texto}
              </li>
            ))}
          </ul>
        )}
        {abierta && f.alta && <div className="altas-bandeja__detalle">{renderDetalle(f.alta)}</div>}
      </li>
    );
  }

  return (
    <section className="altas-bandeja" aria-label="Altas / Test">
      <div className="altas-bandeja__pestanas" role="tablist">
        {MODALIDADES_PESTANA.map((m) => {
          const n = bandeja.por_hacer.filter((f) => f.modalidad === m).length;
          return (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={modalidad === m}
              className={`altas-bandeja__pestana is-${m.toLowerCase()}${modalidad === m ? ' is-activa' : ''}`}
              onClick={() => {
                setModalidad(m);
                setVerTodosCerrados(false);
              }}
            >
              {NOMBRE_MODALIDAD[m]}
              {n > 0 && (
                <span className="altas-bandeja__cuenta" title={`${n} por hacer`}>
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className={`altas-bandeja__seccion is-${modalidad.toLowerCase()}`}>
        <h2 className="altas-bandeja__seccion-titulo">
          Por hacer <span>{totalPorHacer}</span>
        </h2>
        {totalPorHacer === 0 && <p className="altas-bandeja__vacio">Nada por hacer en {NOMBRE_MODALIDAD[modalidad]}.</p>}
        {sec.porHacer.map((g) => (
          <div key={g.clave} className={`altas-bandeja__grupo is-${g.tono}`}>
            <h3 className="altas-bandeja__grupo-titulo">
              {g.titulo} <span>{g.filas.length}</span>
            </h3>
            <ul className="altas-bandeja__lista">{g.filas.map((f) => fila(f, f.accion === 'revisar'))}</ul>
          </div>
        ))}
      </div>

      {sec.esperando.length > 0 && (
        <div className={`altas-bandeja__seccion is-${modalidad.toLowerCase()}`}>
          <h2 className="altas-bandeja__seccion-titulo">
            Esperando respuesta <span>{sec.esperando.length}</span>
          </h2>
          <ul className="altas-bandeja__lista">{sec.esperando.map((f) => fila(f, false))}</ul>
        </div>
      )}

      {/* 01/01 (Jose): los fallos de la oficina en AimHarder no son tarea suya. Plegados, para no perder a un niño real. */}
      {sec.oficina.length > 0 && (
        <details className="altas-bandeja__seccion altas-bandeja__oficina">
          <summary>
            Para la oficina <span>{sec.oficina.length}</span>
          </summary>
          <p>
            Reservas que no cuadran con las fichas de AimHarder. Mientras no se corrijan, siguen en su listado sin test. Si es un niño nuevo,
            al corregirla su alta se crea sola.
          </p>
          <button type="button" className="altas-bandeja__copiar" onClick={() => void copiarParaOficina()}>
            {copiado ? 'Copiado' : 'Copiar mensaje para la oficina'}
          </button>
          <ul className="altas-bandeja__lista">{sec.oficina.map((f) => fila(f, false))}</ul>
        </details>
      )}

      {sec.cerrados.length > 0 && (
        <div className={`altas-bandeja__seccion is-${modalidad.toLowerCase()}`}>
          <h2 className="altas-bandeja__seccion-titulo">
            Últimos cerrados <span>{sec.cerrados.length}</span>
          </h2>
          <ul className="altas-bandeja__lista">{cerrados.map((f) => fila(f, f.alta?.estado === 'ANADIDO'))}</ul>
          {sec.cerrados.length > CERRADOS_A_LA_VISTA && (
            <button type="button" className="altas-bandeja__plegar" onClick={() => setVerTodosCerrados((v) => !v)}>
              {verTodosCerrados ? 'Ver menos' : `Ver los ${sec.cerrados.length - CERRADOS_A_LA_VISTA} anteriores`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
