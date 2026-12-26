// 03/12/2026 (Jose): «Informes para familias» de un Intensivo, todo dentro de la app.
//   1. La IA redacta cada informe con los datos de la app (asistencia, niveles,
//      habilidades de los reportes). Nunca comentarios internos ni entrenadores.
//   2. Coordinación revisa: valoración, fase técnica, próximo reto y objetivos.
//   3. Descarga el PDF de cada niño (diseño aprobado) y lo aprueba.
//   4. Enviar: un WhatsApp por familia (hermanos juntos) con el enlace corto.
// Sustituye a «Copiar historial» + página externa + subir los PDF a mano.
import React from 'react';
import type { ReporteDetalleIntensivoApp, ResumenFinalIntensivoApp } from '../../core/evaluations/evaluationTypes';
import {
  EDICION_VACIA,
  avisosIntensivo,
  completarReportesIntensivo,
  datosParaIA,
  guardarEdicion,
  informeFamiliaIntensivo,
  leerEdicion,
  nombreArchivoFamilia,
  nombreObjetivoFamilia,
  type AsistenciaPorDia,
  type DiaIntensivo,
  type EdicionFamilia,
  type EstadoObjetivo,
  type InformeFamilia,
} from '../../core/evaluations/familyReport';
import {
  cargarTelefonosAlumnos,
  cargarTextosFamilia,
  guardarTextoFamilia,
  redactarInformeFamiliaIA,
  subirPdfFamilia,
} from '../../services/intensivos/evaluacionFamiliaService';
import { cargarReportesAlumno } from '../../services/intensivos/informesTemporadaService';
import type { HistorialReporteAlumnoFichaApp } from '../../core/reports/reportTypes';
import { AVISO_WHATSAPP_ORDENADOR, FilaEnvioFamilia } from './FilaEnvioFamilia';
import { agruparFamilias, mensajeFamilia, nombrePila, type NinoEnvio } from '../intensivos/envioInformesLogic';
import { generarPdfInformeFamilia } from './informeFamiliaPdf';
import { cargarLogoInforme } from './logoInforme';
import './InformesFamilia.css';

type Props = {
  intensivoId: string;
  intensivo: string;
  registros: ResumenFinalIntensivoApp[];
  dias: DiaIntensivo[];
  reportesDe: (alumnoId: string) => ReporteDetalleIntensivoApp[];
  asistenciaDe: (alumnoId: string) => AsistenciaPorDia;
  estiloBoton: React.CSSProperties;
};

type Vista = { tipo: 'lista' } | { tipo: 'editar'; id: string } | { tipo: 'enviar' };
type Enlace = { url: string; firma: string; creado?: number };
/** El PDF puede borrarse 7 días después de abrirse: pasados 6 días desde que se subió, se vuelve a subir. */
const ENLACE_VALIDO_MS = 6 * 24 * 3600 * 1000;

const CLAVE_ENLACES = (id: string) => `mitico_informes_familia_enlaces_${id}`;
const CLAVE_ENVIADOS = (id: string) => `mitico_informes_enviados_${id}`;

function leerLocal<T>(clave: string, defecto: T): T {
  try {
    return JSON.parse(localStorage.getItem(clave) || '') as T;
  } catch {
    return defecto;
  }
}
function guardarLocal(clave: string, valor: unknown) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* sin almacenamiento: solo se pierde la marca */
  }
}

/** Huella del contenido: si el informe cambia, hay que volver a subir su PDF. */
function firma(inf: InformeFamilia) {
  const s = JSON.stringify(inf);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

function descargar(bytes: Uint8Array, nombre: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function InformesFamiliaIntensivo({ intensivoId, intensivo, registros, dias, reportesDe, asistenciaDe, estiloBoton }: Props) {
  const [abierto, setAbierto] = React.useState(false);
  const [vista, setVista] = React.useState<Vista>({ tipo: 'lista' });
  const [ediciones, setEdiciones] = React.useState<Record<string, EdicionFamilia> | null>(null);
  const [borrador, setBorrador] = React.useState<EdicionFamilia>(EDICION_VACIA);
  const [ocupado, setOcupado] = React.useState('');
  const [error, setError] = React.useState('');
  const [telefonos, setTelefonos] = React.useState<Record<string, string> | null>(null);
  const [enlaces, setEnlaces] = React.useState<Record<string, Enlace>>(() => leerLocal(CLAVE_ENLACES(intensivoId), {}));
  const [enviados, setEnviados] = React.useState<string[]>(() => leerLocal(CLAVE_ENVIADOS(intensivoId), []));
  // 09/12: reportes completos de cada niño (habilidades valoradas y notas por habilidad), que la
  // vista del intensivo no trae. Sin ellos la IA solo veía «Paralelo consolidado» y la recomendación.
  const [historiales, setHistoriales] = React.useState<Record<string, HistorialReporteAlumnoFichaApp[]> | null>(null);

  const ordenados = React.useMemo(
    () => [...registros].sort((a, b) => String(a.alumno).localeCompare(String(b.alumno), 'es')),
    [registros]
  );

  React.useEffect(() => {
    if (!abierto || ediciones) return;
    cargarTextosFamilia(intensivoId)
      .then((filas) => {
        const mapa: Record<string, EdicionFamilia> = {};
        for (const f of filas) mapa[f.intensivo_alumno_id] = leerEdicion(f.texto_familia, f.mensaje_familia);
        setEdiciones(mapa);
      })
      .catch(() => {
        setEdiciones({});
        setError('No he podido cargar los informes guardados.');
      });
    void cargarLogoInforme();
  }, [abierto, ediciones, intensivoId]);

  React.useEffect(() => {
    if (!abierto || historiales) return;
    let vivo = true;
    (async () => {
      const mapa: Record<string, HistorialReporteAlumnoFichaApp[]> = {};
      const ids = [...new Set(registros.map((r) => r.alumno_id).filter(Boolean))];
      for (let i = 0; i < ids.length; i += 4) {
        await Promise.all(
          ids.slice(i, i + 4).map((id) =>
            cargarReportesAlumno(id)
              .then((filas) => {
                mapa[id] = filas;
              })
              .catch(() => {
                mapa[id] = [];
              })
          )
        );
      }
      if (vivo) setHistoriales(mapa);
    })();
    return () => {
      vivo = false;
    };
  }, [abierto, historiales, registros]);

  React.useEffect(() => {
    if (vista.tipo !== 'enviar' || telefonos) return;
    cargarTelefonosAlumnos(registros.map((r) => r.alumno_id))
      .then(setTelefonos)
      .catch(() => {
        setTelefonos({});
        setError('No he podido cargar los teléfonos de las fichas.');
      });
  }, [vista, telefonos, registros]);

  const edicionDe = (id: string) => ediciones?.[id] || EDICION_VACIA;
  const reportesCompletos = (alumnoId: string) => completarReportesIntensivo(reportesDe(alumnoId), historiales?.[alumnoId] || []);
  const informeDe = (r: ResumenFinalIntensivoApp, e: EdicionFamilia = edicionDe(r.intensivo_alumno_id)) =>
    informeFamiliaIntensivo({ registro: r, reportes: reportesCompletos(r.alumno_id), dias, asistencia: asistenciaDe(r.alumno_id), edicion: e });

  async function guardar(id: string, e: EdicionFamilia) {
    const g = guardarEdicion(e);
    await guardarTextoFamilia(id, g.texto, g.mensaje);
    setEdiciones((prev) => ({ ...(prev || {}), [id]: e }));
  }

  async function redactar(r: ResumenFinalIntensivoApp, base: EdicionFamilia) {
    if (!historiales) throw new Error('Todavía estoy cargando las habilidades de los reportes. Espera un momento.');
    const ia = await redactarInformeFamiliaIA(datosParaIA(r, reportesCompletos(r.alumno_id), informeDe(r, base)), r.intensivo_alumno_id);
    return {
      ...base,
      valoracion: ia.valoracion,
      faseTecnica: ia.faseTecnica || base.faseTecnica,
      reto: ia.reto,
      preguntale: ia.preguntale || base.preguntale,
      lista: ia.lista.length ? ia.lista : base.lista,
      objetivos: ia.lista.length ? {} : base.objetivos,
      aprobado: false,
    };
  }

  /** Sin argumento: los que no tienen texto. Con «rehacer»: todos los que no están aprobados. */
  async function redactarFaltan(rehacer = false) {
    const faltan = ordenados.filter((r) =>
      rehacer ? !edicionDe(r.intensivo_alumno_id).aprobado : !edicionDe(r.intensivo_alumno_id).valoracion
    );
    setError('');
    let hechos = 0;
    for (const r of faltan) {
      setOcupado(`Redactando ${hechos + 1} de ${faltan.length}…`);
      try {
        await guardar(r.intensivo_alumno_id, await redactar(r, edicionDe(r.intensivo_alumno_id)));
        hechos++;
      } catch (e) {
        setError(`No he podido redactar el de ${nombrePila(r.alumno)}: ${e instanceof Error ? e.message : 'error'}. Vuelve a pulsar para seguir.`);
        break;
      }
    }
    setOcupado('');
  }

  function abrirEditor(id: string) {
    setBorrador(edicionDe(id));
    setError('');
    setVista({ tipo: 'editar', id });
  }

  async function pdfDe(r: ResumenFinalIntensivoApp, e?: EdicionFamilia) {
    const inf = informeDe(r, e);
    return { inf, bytes: generarPdfInformeFamilia(inf, await cargarLogoInforme()) };
  }

  async function descargarPdf(r: ResumenFinalIntensivoApp, e?: EdicionFamilia) {
    try {
      const { inf, bytes } = await pdfDe(r, e);
      descargar(bytes, nombreArchivoFamilia(inf.nombre, inf.modalidad));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido crear el PDF.');
    }
  }

  const aprobados = ordenados.filter((r) => edicionDe(r.intensivo_alumno_id).aprobado);
  const conTexto = ordenados.filter((r) => edicionDe(r.intensivo_alumno_id).valoracion).length;
  const sinTexto = ordenados.length - conTexto;

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} disabled={!registros.length} style={estiloBoton}>
        📄 Informes para familias
      </button>
    );
  }

  const cerrar = () => {
    setAbierto(false);
    setVista({ tipo: 'lista' });
  };

  let contenido: React.ReactNode;

  if (!ediciones) {
    contenido = <p className="ifa-nota">Cargando…</p>;
  } else if (vista.tipo === 'editar') {
    const r = ordenados.find((x) => x.intensivo_alumno_id === vista.id);
    if (!r) {
      contenido = <p className="ifa-nota">No encuentro a este niño.</p>;
    } else {
      const inf = informeDe(r, borrador);
      const indice = ordenados.indexOf(r);
      const cambiado = JSON.stringify(guardarEdicion(borrador)) !== JSON.stringify(guardarEdicion(edicionDe(r.intensivo_alumno_id)));
      const set = (p: Partial<EdicionFamilia>) => setBorrador((b) => ({ ...b, ...p, aprobado: p.aprobado ?? false }));
      const siguiente = () => {
        const sig = ordenados.slice(indice + 1).find((x) => !edicionDe(x.intensivo_alumno_id).aprobado);
        if (sig) abrirEditor(sig.intensivo_alumno_id);
        else setVista({ tipo: 'lista' });
      };
      contenido = (
        <div className="ifa-editor">
          <div className="ifa-nav">
            <button type="button" className="ifa-link" onClick={() => setVista({ tipo: 'lista' })}>
              ‹ Lista
            </button>
            <span>
              {indice + 1} de {ordenados.length}
            </span>
          </div>
          <h3 className="ifa-nombre">{inf.nombre}</h3>
          <div className="ifa-datos">
            {inf.kpis.map((k) => (
              <span key={k.etiqueta}>
                {k.etiqueta} <b>{k.valor}{k.sufijo || ''}</b>
              </span>
            ))}
          </div>
          <p className="ifa-nota">Estos datos salen de la asistencia y los reportes; se cambian en el intensivo, no aquí.</p>
          {avisosIntensivo(r, inf).map((a) => (
            <p key={a} className="ifa-aviso">
              ⚠️ {a}
            </p>
          ))}

          <label className="ifa-campo">
            Técnica actual · sale en un recuadro de arriba
            <input value={borrador.faseTecnica} onChange={(e) => set({ faseTecnica: e.target.value })} placeholder="p. ej. Viraje fundamental" />
          </label>

          <div className="ifa-campo">
            Objetivos técnicos · toca para cambiar
            {inf.objetivos.length ? (
              <ul className="ifa-objetivos">
                {inf.objetivos.map((o) => (
                  <li key={o.texto}>
                    <span>{nombreObjetivoFamilia(o.texto)}</span>
                    <button
                      type="button"
                      className={`ifa-pill ${o.estado === 'conseguido' ? 'is-ok' : 'is-prog'}`}
                      onClick={() => {
                        const nuevo: EstadoObjetivo = o.estado === 'conseguido' ? 'en_progreso' : 'conseguido';
                        set({ objetivos: { ...borrador.objetivos, [o.texto]: nuevo } });
                      }}
                    >
                      {o.estado === 'conseguido' ? 'Conseguido' : 'En progreso'}
                    </button>
                    {borrador.lista.some((l) => l.texto === o.texto) && (
                      <button
                        type="button"
                        className="ifa-quitar"
                        aria-label={`Quitar «${o.texto}»`}
                        onClick={() => set({ lista: borrador.lista.filter((l) => l.texto !== o.texto) })}
                      >
                        ✕
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="ifa-nota">Sin objetivos todavía. Pulsa «Rehacer con IA» abajo para que los proponga.</span>
            )}
          </div>

          <label className="ifa-campo">
            Valoración del equipo técnico
            <textarea rows={6} value={borrador.valoracion} onChange={(e) => set({ valoracion: e.target.value })} placeholder="Pulsa «Redactar con IA» o escríbela tú." />
          </label>

          <label className="ifa-campo">
            Su próximo reto · título
            <input
              value={borrador.reto?.titulo || ''}
              onChange={(e) => set({ reto: { titulo: e.target.value, texto: borrador.reto?.texto || '' } })}
              placeholder="p. ej. Pasar al paralelo"
            />
          </label>
          <label className="ifa-campo">
            Por qué es importante
            <textarea
              rows={3}
              value={borrador.reto?.texto || ''}
              onChange={(e) => set({ reto: { titulo: borrador.reto?.titulo || '', texto: e.target.value } })}
            />
          </label>
          <label className="ifa-campo">
            Pregúntale a {nombrePila(r.alumno)} · va dentro del recuadro del reto
            <input
              value={borrador.preguntale}
              onChange={(e) => set({ preguntale: e.target.value })}
              placeholder="p. ej. que te explique qué es cargar el esquí de fuera"
            />
          </label>

          <div className="ifa-botones">
            <button
              type="button"
              className="ifa-sec"
              disabled={Boolean(ocupado)}
              onClick={async () => {
                setOcupado('Redactando…');
                setError('');
                try {
                  setBorrador(await redactar(r, borrador));
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'No se ha podido redactar.');
                }
                setOcupado('');
              }}
            >
              {ocupado === 'Redactando…' ? 'Redactando…' : borrador.valoracion ? 'Rehacer con IA' : 'Redactar con IA'}
            </button>
            <button type="button" className="ifa-sec" onClick={() => void descargarPdf(r, borrador)}>
              Descargar PDF
            </button>
            {cambiado && (
              <button
                type="button"
                className="ifa-sec"
                disabled={Boolean(ocupado)}
                onClick={async () => {
                  setOcupado('Guardando…');
                  try {
                    await guardar(r.intensivo_alumno_id, borrador);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'No se ha podido guardar.');
                  }
                  setOcupado('');
                }}
              >
                Guardar sin aprobar
              </button>
            )}
          </div>
          <button
            type="button"
            className="ifa-principal"
            disabled={Boolean(ocupado) || !borrador.valoracion.trim()}
            onClick={async () => {
              setOcupado('Guardando…');
              setError('');
              try {
                await guardar(r.intensivo_alumno_id, { ...borrador, aprobado: true });
                siguiente();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'No se ha podido guardar.');
              }
              setOcupado('');
            }}
          >
            {edicionDe(r.intensivo_alumno_id).aprobado && !cambiado ? '✓ Aprobado · siguiente' : 'Aprobar y siguiente'}
          </button>
        </div>
      );
    }
  } else if (vista.tipo === 'enviar') {
    const ninos: NinoEnvio[] = aprobados.map((r) => ({
      intensivoAlumnoId: r.intensivo_alumno_id,
      alumnoId: r.alumno_id,
      nombre: r.alumno,
      telefono: telefonos?.[r.alumno_id] || '',
    }));
    const { familias, sinTelefono } = agruparFamilias(ninos);
    const firmas = Object.fromEntries(aprobados.map((r) => [r.intensivo_alumno_id, firma(informeDe(r))]));
    const urlVigente = (id: string) => {
      const e = enlaces[id];
      return e && e.firma === firmas[id] && Date.now() - (e.creado || 0) < ENLACE_VALIDO_MS ? e.url : '';
    };
    const faltanEnlace = aprobados.filter((r) => !urlVigente(r.intensivo_alumno_id));

    const prepararEnlaces = async () => {
      setError('');
      const nuevos = { ...enlaces };
      let i = 0;
      for (const r of faltanEnlace) {
        setOcupado(`Creando y subiendo PDF ${++i} de ${faltanEnlace.length}…`);
        try {
          const { inf, bytes } = await pdfDe(r);
          const url = await subirPdfFamilia(r.intensivo_alumno_id, nombreArchivoFamilia(inf.nombre, inf.modalidad), bytes, inf);
          nuevos[r.intensivo_alumno_id] = { url, firma: firmas[r.intensivo_alumno_id], creado: Date.now() };
          setEnlaces({ ...nuevos });
          guardarLocal(CLAVE_ENLACES(intensivoId), nuevos);
        } catch (e) {
          setError(`No he podido subir el de ${nombrePila(r.alumno)}: ${e instanceof Error ? e.message : 'error'}. Vuelve a pulsar para seguir.`);
          break;
        }
      }
      setOcupado('');
    };

    const marcarEnviado = (tel: string) => {
      const lista = [...new Set([...enviados, tel])];
      setEnviados(lista);
      guardarLocal(CLAVE_ENVIADOS(intensivoId), lista);
    };

    contenido = (
      <div className="ifa-enviar">
        <div className="ifa-nav">
          <button type="button" className="ifa-link" onClick={() => setVista({ tipo: 'lista' })}>
            ‹ Lista
          </button>
        </div>
        <h3 className="ifa-nombre">Enviar a las familias</h3>
        <p className="ifa-nota">
          Solo van los informes aprobados ({aprobados.length} de {ordenados.length}). Cada botón abre WhatsApp con el mensaje y un enlace corto al PDF.
          No se envía nada solo. Para no gastar espacio, el PDF se borra 7 días después de que la familia lo abra (o a los 30 días si no lo abre).
        </p>
        <p className="ifa-aviso">⚠️ {AVISO_WHATSAPP_ORDENADOR}</p>
        {faltanEnlace.length > 0 && (
          <button type="button" className="ifa-principal" disabled={Boolean(ocupado)} onClick={() => void prepararEnlaces()}>
            {ocupado || `Preparar los PDF y enlaces (${faltanEnlace.length})`}
          </button>
        )}
        {!telefonos ? (
          <p className="ifa-nota">Cargando teléfonos…</p>
        ) : (
          <ul className="ifa-familias">
            {familias.map((fam) => (
              <FilaEnvioFamilia
                key={fam.telefono}
                telefono={fam.telefono}
                ninos={fam.ninos.map((n) => ({ nombre: n.nombre, url: urlVigente(n.intensivoAlumnoId) }))}
                mensaje={mensajeFamilia(
                  intensivo,
                  fam.ninos.map((n) => ({ nombre: n.nombre, url: urlVigente(n.intensivoAlumnoId) }))
                )}
                enviado={enviados.includes(fam.telefono)}
                onEnviado={() => marcarEnviado(fam.telefono)}
              />
            ))}
          </ul>
        )}
        {telefonos && sinTelefono.length > 0 && (
          <div className="ifa-aviso">
            Sin teléfono en la ficha:
            {sinTelefono.map((n) => {
              const url = urlVigente(n.intensivoAlumnoId);
              return (
                <div key={n.intensivoAlumnoId} className="ifa-sintel">
                  {nombrePila(n.nombre)}
                  {url && (
                    <button type="button" className="ifa-sec" onClick={() => void navigator.clipboard?.writeText(url)}>
                      Copiar enlace
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  } else {
    contenido = (
      <div className="ifa-lista">
        <div className="ifa-cuenta">
          <span>
            <b>{aprobados.length}</b> aprobados
          </span>
          <span>
            <b>{conTexto - aprobados.length}</b> por revisar
          </span>
          <span>
            <b>{sinTexto}</b> sin redactar
          </span>
        </div>
        {/* 03/12: un solo botón, siempre visible: redacta todos los que no están aprobados
            (los que no tienen texto y los borradores). Los aprobados no se tocan. */}
        {/* 03/12 (Jose: «termina de redactar y se queda así»): cuando ya hay borradores, lo siguiente
            es revisarlos uno a uno; ese pasa a ser el botón principal. */}
        {(() => {
          const porRevisar = ordenados.filter((r) => {
            const e = edicionDe(r.intensivo_alumno_id);
            return !e.aprobado && e.valoracion;
          });
          const noAprobados = ordenados.length - aprobados.length;
          if (!noAprobados) return null;
          const revisarPrimero = porRevisar.length > 0 && sinTexto === 0;
          return (
            <>
              {revisarPrimero && !ocupado && (
                <button type="button" className="ifa-principal" onClick={() => abrirEditor(porRevisar[0].intensivo_alumno_id)}>
                  Revisar y aprobar ({porRevisar.length}) →
                </button>
              )}
              {/* 03/12 (Jose: «que redacte solo los que faltan»): no vuelve a redactar borradores
                  (gasta IA). Para rehacer uno, «Rehacer con IA» dentro de su informe. */}
              {(sinTexto > 0 || ocupado) && (
                <button type="button" className="ifa-principal" disabled={Boolean(ocupado)} onClick={() => void redactarFaltan()}>
                  {ocupado || `✨ Redactar con IA los que faltan (${sinTexto})`}
                </button>
              )}
              {revisarPrimero && !ocupado && (
                <p className="ifa-nota">
                  Ya están redactados. Ábrelos uno a uno, léelos, retoca si quieres y pulsa «Aprobar y siguiente». Solo los aprobados se pueden enviar. Si uno no te convence, dentro tienes «Rehacer con IA».
                </p>
              )}
            </>
          );
        })()}
        <p className="ifa-nota">
          La IA lee los reportes de cada jornada (habilidades valoradas, notas de cada habilidad, técnica, nivel y autonomía) y escribe en positivo. Nunca pone nombres de entrenadores
          ni nada que pueda preocupar a los padres. Los aprobados no se vuelven a redactar.
        </p>
        <ul className="ifa-ninos">
          {ordenados.map((r) => {
            const e = edicionDe(r.intensivo_alumno_id);
            const inf = informeDe(r);
            const avisos = avisosIntensivo(r, inf);
            const estado = e.aprobado ? 'Aprobado' : e.valoracion ? 'Por revisar' : 'Sin redactar';
            return (
              <li key={r.intensivo_alumno_id}>
                <button type="button" className="ifa-nino" onClick={() => abrirEditor(r.intensivo_alumno_id)}>
                  <span className={`ifa-estado ${e.aprobado ? 'is-ok' : e.valoracion ? 'is-rev' : ''}`}>{e.aprobado ? '✓' : e.valoracion ? '✎' : '·'}</span>
                  <span className="ifa-nino-txt">
                    <b>{inf.nombre}</b>
                    <small>
                      {inf.kpis[3].valor} · Nivel {inf.kpis[0].valor} · {estado}
                      {avisos.length ? ` · ⚠️ ${avisos[0]}` : ''}
                    </small>
                  </span>
                </button>
                <button type="button" className="ifa-pdf" onClick={() => void descargarPdf(r)} disabled={!e.valoracion} title="Descargar PDF">
                  PDF
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="ifa-enviar-btn" disabled={!aprobados.length} onClick={() => setVista({ tipo: 'enviar' })}>
          {aprobados.length ? `Enviar a las familias (${aprobados.length})` : 'Enviar a las familias · aprueba antes los informes'}
        </button>
      </div>
    );
  }

  return (
    <div className="ifa-fondo" role="dialog" aria-modal="true" aria-label="Informes para familias">
      <div className="ifa-panel">
        <div className="ifa-cab">
          <div>
            <small>Informes para familias</small>
            <strong>{intensivo}</strong>
          </div>
          <button type="button" className="ifa-cerrar" onClick={cerrar}>
            Cerrar
          </button>
        </div>
        {error && <p className="ifa-error">⚠️ {error}</p>}
        <div className="ifa-cuerpo">{contenido}</div>
      </div>
    </div>
  );
}
