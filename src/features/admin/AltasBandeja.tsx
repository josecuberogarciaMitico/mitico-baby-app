import { useState, type ReactNode } from 'react';
import type { AltaNivelInicialApp } from '../../core/enrolment/enrolmentTypes';
import type { NinoAltaResumen } from '../../core/enrolment/altasEnvio';
import {
  agruparPorModalidad,
  construirBandejaAltas,
  NOMBRE_MODALIDAD,
  TEXTO_ACCION,
  type FilaBandeja,
  type PestanaBandeja,
} from '../../core/enrolment/altasBandeja';
import './AltasBandeja.css';

// 16/12/2026 (Jose: «así sí»): bandeja única de Altas / Test.
// Una fila por niño y un botón por fila; tres pestañas; separada por
// Intensivos, Ocio y Baby. El detalle de cada alta (respuestas, validar,
// añadir…) es el de siempre y se abre al tocar la fila.
type Props = {
  altas: AltaNivelInicialApp[];
  faltaDato: Array<NinoAltaResumen & { fecha?: string | null }>;
  abiertaId: string;
  onAbrir: (id: string) => void;
  onEnviar: (alta: AltaNivelInicialApp) => void;
  onRecordar: (alta: AltaNivelInicialApp) => void;
  onCompletar: (nino: NinoAltaResumen & { fecha?: string | null }) => void;
  onBorrar: (alta: AltaNivelInicialApp) => void;
  /** Texto extra junto a la modalidad (día de Ocio, intensivo…). */
  extra?: (fila: FilaBandeja) => string;
  renderDetalle: (alta: AltaNivelInicialApp) => ReactNode;
};

const PESTANAS: Array<[PestanaBandeja, string]> = [
  ['por_hacer', 'Por hacer'],
  ['esperando', 'Esperando'],
  ['hechos', 'Hechos'],
];

const VACIO: Record<PestanaBandeja, string> = {
  por_hacer: 'Nada por hacer. ¡Todo al día!',
  esperando: 'Ninguna familia pendiente de contestar.',
  hechos: 'Nada hecho en el último mes.',
};

export function AltasBandeja({
  altas,
  faltaDato,
  abiertaId,
  onAbrir,
  onEnviar,
  onRecordar,
  onCompletar,
  onBorrar,
  extra,
  renderDetalle,
}: Props) {
  const [pestana, setPestana] = useState<PestanaBandeja>('por_hacer');
  const bandeja = construirBandejaAltas(altas, faltaDato);
  const grupos = agruparPorModalidad(bandeja[pestana]);

  function pulsar(fila: FilaBandeja) {
    const alta = fila.alta;
    if (fila.accion === 'completar' && fila.nino) return onCompletar(fila.nino);
    if (!alta) return;
    if (fila.accion === 'enviar') return onEnviar(alta);
    if (fila.accion === 'recordar') return onRecordar(alta);
    onAbrir(abiertaId === alta.id ? '' : alta.id);
  }

  return (
    <section className="altas-bandeja" aria-label="Altas / Test">
      <div className="altas-bandeja__pestanas" role="tablist">
        {PESTANAS.map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            role="tab"
            aria-selected={pestana === valor}
            className={`altas-bandeja__pestana${pestana === valor ? ' is-activa' : ''}`}
            onClick={() => setPestana(valor)}
          >
            {texto}
            <span className="altas-bandeja__cuenta">{bandeja[valor].length}</span>
          </button>
        ))}
      </div>

      {grupos.length === 0 && <p className="altas-bandeja__vacio">{VACIO[pestana]}</p>}

      {grupos.map((g) => (
        <div key={g.modalidad} className={`altas-bandeja__grupo is-${g.modalidad.toLowerCase()}`}>
          <h3 className="altas-bandeja__grupo-titulo">
            {NOMBRE_MODALIDAD[g.modalidad]} <span>{g.filas.length}</span>
          </h3>
          <ul className="altas-bandeja__lista">
            {g.filas.map((fila) => {
              const abierta = Boolean(fila.alta && abiertaId === fila.alta.id);
              const textoExtra = extra ? extra(fila) : '';
              return (
                <li key={fila.clave} className={`altas-bandeja__fila${abierta ? ' is-abierta' : ''}`}>
                  <div className="altas-bandeja__fila-cabecera">
                    <button
                      type="button"
                      className="altas-bandeja__nombre"
                      onClick={() => fila.alta && onAbrir(abierta ? '' : fila.alta.id)}
                      disabled={!fila.alta}
                      aria-expanded={fila.alta ? abierta : undefined}
                    >
                      <strong>{fila.nombre}</strong>
                      <small>
                        {fila.fechaAlta ? `Alta ${fila.fechaAlta} · ` : ''}
                        {textoExtra ? `${textoExtra} · ` : ''}
                        {fila.detalle}
                      </small>
                    </button>
                    <div className="altas-bandeja__acciones">
                      {fila.accion && (
                        <button
                          type="button"
                          className={`altas-bandeja__boton is-${fila.accion}`}
                          onClick={() => pulsar(fila)}
                        >
                          {fila.accion === 'revisar' || fila.accion === 'anadir'
                            ? abierta
                              ? 'Cerrar'
                              : TEXTO_ACCION[fila.accion]
                            : TEXTO_ACCION[fila.accion]}
                        </button>
                      )}
                      {fila.borrable && fila.alta && (
                        <button
                          type="button"
                          className="altas-bandeja__borrar"
                          onClick={() => fila.alta && onBorrar(fila.alta)}
                          aria-label={`Borrar a ${fila.nombre} de la lista`}
                          title="Borrar de la lista"
                        >
                          Borrar
                        </button>
                      )}
                    </div>
                  </div>
                  {abierta && fila.alta && <div className="altas-bandeja__detalle">{renderDetalle(fila.alta)}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
