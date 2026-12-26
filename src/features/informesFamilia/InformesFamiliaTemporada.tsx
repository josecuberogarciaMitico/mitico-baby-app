// 03/12/2026 (Jose): informes de temporada para familias, igual que los del intensivo.
//   · Ocio: Navidad y final de temporada (el final recuerda el de Navidad).
//   · Baby: solo si la familia lo pide (desde la ficha, un niño).
// Pasos: la IA redacta → revisas y apruebas → PDF → WhatsApp por familia.
// Los textos se guardan en informes_familia_temporada; los PDF, hasta fin de temporada.
import React from 'react';
import type { HistorialReporteAlumnoFichaApp } from '../../core/reports/reportTypes';
import {
  EDICION_VACIA,
  guardarEdicion,
  nombreArchivoFamilia,
  nombreObjetivoFamilia,
  type EdicionFamilia,
  type EstadoObjetivo,
  type InformeFamilia,
} from '../../core/evaluations/familyReport';
import {
  ETIQUETA_TIPO,
  avisosTemporada,
  datosParaIATemporada,
  informeFamiliaTemporada,
  reportesDeTemporada,
  type ModalidadTemporada,
  type TemporadaInforme,
  type TipoInformeTemporada,
} from '../../core/evaluations/familyReportTemporada';
import {
  cargarInformesTemporada,
  cargarReportesAlumno,
  cargarTemporadaActiva,
  edicionDeFila,
  guardarInformeTemporada,
  redactarInformeTemporadaIA,
  subirPdfTemporada,
} from '../../services/intensivos/informesTemporadaService';
import { cargarTelefonosAlumnos } from '../../services/intensivos/evaluacionFamiliaService';
import { agruparFamilias, mensajeFamiliaCurso, nombrePila, type NinoEnvio } from '../intensivos/envioInformesLogic';
import { AVISO_WHATSAPP_ORDENADOR, FilaEnvioFamilia } from './FilaEnvioFamilia';
import { generarPdfInformeFamilia } from './informeFamiliaPdf';
import { cargarLogoInforme } from './logoInforme';
import './InformesFamilia.css';

export type AlumnoInforme = { alumno_id: string; alumno: string; detalle?: string; /** Día fijo de Ocio (Jueves, Sábado…). */ dia?: string | null };

type Props = {
  modalidad: ModalidadTemporada;
  tipo: TipoInformeTemporada;
  alumnos: AlumnoInforme[];
  onClose: () => void;
  /** Subtítulo de la cabecera («Jueves», «Ficha de …»). */
  subtitulo?: string;
  /** Desde la ficha: un solo niño, directo a su informe (sin lista). */
  unico?: boolean;
};

type Vista = { tipo: 'lista' } | { tipo: 'editar'; id: string } | { tipo: 'enviar' };
type Enlace = { url: string; firma: string };
type Guardado = { id: string; edicion: EdicionFamilia };

const clave = (t: string, tipo: string, m: string) => `mitico_informes_temporada_${t}_${m}_${tipo}`;

function leerLocal<T>(k: string, defecto: T): T {
  try {
    return (JSON.parse(localStorage.getItem(k) || '') as T) ?? defecto;
  } catch {
    return defecto;
  }
}
function guardarLocal(k: string, valor: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(valor));
  } catch {
    /* sin almacenamiento */
  }
}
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

export function InformesFamiliaTemporada({ modalidad, tipo, alumnos, onClose, subtitulo, unico = false }: Props) {
  const [temporada, setTemporada] = React.useState<TemporadaInforme | null>(null);
  const [guardados, setGuardados] = React.useState<Record<string, Guardado> | null>(null);
  const [reportes, setReportes] = React.useState<Record<string, HistorialReporteAlumnoFichaApp[]>>({});
  const [cargandoReportes, setCargandoReportes] = React.useState('');
  const [vista, setVista] = React.useState<Vista>(() =>
    unico && alumnos.length ? { tipo: 'editar', id: alumnos[0].alumno_id } : { tipo: 'lista' }
  );
  const [borrador, setBorrador] = React.useState<EdicionFamilia>(EDICION_VACIA);
  const [ocupado, setOcupado] = React.useState('');
  const [confirmarRehacer, setConfirmarRehacer] = React.useState(false);
  const [error, setError] = React.useState('');
  const [telefonos, setTelefonos] = React.useState<Record<string, string> | null>(null);
  const [enlaces, setEnlaces] = React.useState<Record<string, Enlace>>({});
  const [enviados, setEnviados] = React.useState<string[]>([]);
  const borradorDe = React.useRef<string>('');

  // El padre crea la lista en cada render: se usa una clave estable para no recargar.
  const claveAlumnos = alumnos.map((a) => a.alumno_id).join(',');
  const ordenados = React.useMemo(
    () => [...alumnos].sort((a, b) => String(a.alumno).localeCompare(String(b.alumno), 'es')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [claveAlumnos]
  );

  // Temporada + informes guardados.
  React.useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const t = await cargarTemporadaActiva();
        if (!vivo) return;
        if (!t) throw new Error('No hay ninguna temporada activa.');
        setTemporada(t);
        setEnlaces(leerLocal(clave(t.id, tipo, modalidad) + '_enlaces', {}));
        setEnviados(leerLocal(clave(t.id, tipo, modalidad) + '_enviados', []));
        const filas = await cargarInformesTemporada(t.id, unico ? alumnos[0]?.alumno_id : undefined);
        if (!vivo) return;
        const mapa: Record<string, Guardado> = {};
        for (const f of filas) if (f.tipo === tipo) mapa[f.alumno_id] = { id: f.id, edicion: edicionDeFila(f) };
        setGuardados(mapa);
      } catch (e) {
        if (!vivo) return;
        setGuardados({});
        setError(e instanceof Error ? e.message : 'No he podido cargar los informes guardados.');
      }
    })();
    void cargarLogoInforme();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveAlumnos, tipo, modalidad]);

  // Reportes de cada niño (de 4 en 4).
  React.useEffect(() => {
    let vivo = true;
    (async () => {
      const pendientes = ordenados.filter((a) => !reportes[a.alumno_id]);
      if (!pendientes.length) return;
      let hechos = 0;
      const cola = [...pendientes];
      const trabajar = async () => {
        while (cola.length && vivo) {
          const a = cola.shift()!;
          try {
            const filas = await cargarReportesAlumno(a.alumno_id);
            if (vivo) setReportes((prev) => ({ ...prev, [a.alumno_id]: filas }));
          } catch {
            if (vivo) setReportes((prev) => ({ ...prev, [a.alumno_id]: [] }));
          }
          hechos++;
          if (vivo) setCargandoReportes(pendientes.length > 1 && hechos < pendientes.length ? `Cargando reportes ${hechos} de ${pendientes.length}…` : '');
        }
      };
      setCargandoReportes(pendientes.length > 1 ? `Cargando reportes 0 de ${pendientes.length}…` : 'Cargando reportes…');
      await Promise.all([trabajar(), trabajar(), trabajar(), trabajar()]);
      if (vivo) setCargandoReportes('');
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordenados]);

  // Teléfonos al ir a enviar.
  React.useEffect(() => {
    if (vista.tipo !== 'enviar' || telefonos) return;
    cargarTelefonosAlumnos(alumnos.map((a) => a.alumno_id))
      .then(setTelefonos)
      .catch(() => {
        setTelefonos({});
        setError('No he podido cargar los teléfonos de las fichas.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, telefonos, claveAlumnos]);

  const edicionDe = (id: string) => guardados?.[id]?.edicion || EDICION_VACIA;
  const reportesDe = (id: string) => reportes[id] || [];
  const informeDe = (a: AlumnoInforme, e: EdicionFamilia = edicionDe(a.alumno_id)) =>
    informeFamiliaTemporada({ alumno: a.alumno, modalidad, tipo, temporada, reportes: reportesDe(a.alumno_id), edicion: e });
  const sesionesDe = (a: AlumnoInforme) => reportesDeTemporada(reportesDe(a.alumno_id), modalidad, temporada).length;

  // Al abrir el editor de un niño (o con uno solo), carga su borrador.
  React.useEffect(() => {
    if (vista.tipo !== 'editar' || !guardados) return;
    if (borradorDe.current === vista.id) return;
    borradorDe.current = vista.id;
    setBorrador(edicionDe(vista.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, guardados]);

  async function guardar(a: AlumnoInforme, e: EdicionFamilia) {
    if (!temporada) throw new Error('Sin temporada activa.');
    const id = await guardarInformeTemporada({ alumnoId: a.alumno_id, temporadaId: temporada.id, modalidad, tipo, edicion: e });
    setGuardados((prev) => ({ ...(prev || {}), [a.alumno_id]: { id, edicion: e } }));
    return id;
  }

  async function redactar(a: AlumnoInforme, base: EdicionFamilia): Promise<EdicionFamilia> {
    if (!temporada) throw new Error('Sin temporada activa.');
    const inf = informeDe(a, base);
    const datos = datosParaIATemporada({ alumno: a.alumno, modalidad, tipo, temporada, reportes: reportesDe(a.alumno_id), informe: inf, grupo: { dia: a.dia } });
    const ia = await redactarInformeTemporadaIA(datos, { alumnoId: a.alumno_id, temporadaId: temporada.id, tipo });
    return {
      ...base,
      valoracion: ia.valoracion,
      faseTecnica: ia.faseTecnica || base.faseTecnica,
      reto: ia.reto,
      preguntale: ia.preguntale || base.preguntale,
      lista: ia.lista.length ? ia.lista : base.lista,
      aprobado: false,
    };
  }

  async function redactarNoAprobados(rehacer = false) {
    // 03/12 (Jose: «que redacte solo los que faltan, si no gasto tokens innecesarios»): solo los
    // que no tienen texto. Para rehacer uno ya redactado está «Rehacer con IA» en su ficha.
    // 03/12 (2): «que los vuelva a regenerar cuando yo lo pida» (p. ej. con más días hasta
    // Navidad): con rehacer, también los borradores por revisar (nunca los aprobados).
    const faltan = ordenados.filter((a) => {
      const e = edicionDe(a.alumno_id);
      return !e.aprobado && (rehacer || !e.valoracion) && sesionesDe(a) > 0;
    });
    setConfirmarRehacer(false);
    setError('');
    let hechos = 0;
    for (const a of faltan) {
      setOcupado(`Redactando ${hechos + 1} de ${faltan.length}…`);
      try {
        await guardar(a, await redactar(a, edicionDe(a.alumno_id)));
        hechos++;
      } catch (e) {
        setError(`No he podido redactar el de ${nombrePila(a.alumno)}: ${e instanceof Error ? e.message : 'error'}. Vuelve a pulsar para seguir.`);
        break;
      }
    }
    setOcupado('');
  }

  function abrirEditor(id: string) {
    borradorDe.current = '';
    setError('');
    setVista({ tipo: 'editar', id });
  }

  async function pdfDe(a: AlumnoInforme, e?: EdicionFamilia) {
    const inf = informeDe(a, e);
    return { inf, bytes: generarPdfInformeFamilia(inf, await cargarLogoInforme()) };
  }

  async function descargarPdf(a: AlumnoInforme, e?: EdicionFamilia) {
    try {
      const { inf, bytes } = await pdfDe(a, e);
      descargar(bytes, nombreArchivoFamilia(inf.nombre, inf.modalidad));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido crear el PDF.');
    }
  }

  const aprobados = ordenados.filter((a) => edicionDe(a.alumno_id).aprobado);
  const conTexto = ordenados.filter((a) => edicionDe(a.alumno_id).valoracion).length;
  const sinTexto = ordenados.length - conTexto;
  const curso = modalidad === 'OCIO' ? 'Mítico Ocio' : 'Mítico Baby';
  const detalleTipo = tipo === 'NAVIDAD' ? 'de Navidad' : tipo === 'FINAL' ? 'de final de temporada' : '';
  const titulo = tipo === 'PUNTUAL' ? `Informe · ${curso}` : `Informes ${detalleTipo} · ${curso}`;

  let contenido: React.ReactNode;
  if (!guardados || !temporada) {
    contenido = <p className="ifa-nota">{error ? '' : 'Cargando…'}</p>;
  } else if (vista.tipo === 'editar') {
    const a = ordenados.find((x) => x.alumno_id === vista.id);
    if (!a) {
      contenido = <p className="ifa-nota">No encuentro a este niño.</p>;
    } else {
      const inf = informeDe(a, borrador);
      const sesiones = sesionesDe(a);
      const indice = ordenados.indexOf(a);
      const cambiado = JSON.stringify(guardarEdicion(borrador)) !== JSON.stringify(guardarEdicion(edicionDe(a.alumno_id)));
      const set = (p: Partial<EdicionFamilia>) => setBorrador((b) => ({ ...b, ...p, aprobado: p.aprobado ?? false }));
      const uno = unico;
      const siguiente = () => {
        if (uno) return;
        const sig = ordenados.slice(indice + 1).find((x) => !edicionDe(x.alumno_id).aprobado && sesionesDe(x) > 0);
        if (sig) abrirEditor(sig.alumno_id);
        else setVista({ tipo: 'lista' });
      };
      const cargandoEste = !reportes[a.alumno_id];
      contenido = (
        <div className="ifa-editor">
          {!uno && (
            <div className="ifa-nav">
              <button type="button" className="ifa-link" onClick={() => setVista({ tipo: 'lista' })}>
                ‹ Lista
              </button>
              <span>
                {indice + 1} de {ordenados.length}
              </span>
            </div>
          )}
          <h3 className="ifa-nombre">{inf.nombre}</h3>
          <div className="ifa-datos">
            {inf.kpis.map((k) => (
              <span key={k.etiqueta}>
                {k.etiqueta} <b>{k.valor}{k.sufijo || ''}</b>
              </span>
            ))}
          </div>
          <p className="ifa-nota">
            {cargandoEste ? 'Cargando sus reportes…' : `${inf.periodo}. Estos datos salen de los reportes de la temporada.`}
          </p>
          {!cargandoEste &&
            avisosTemporada(inf, sesiones).map((x) => (
              <p key={x} className="ifa-aviso">
                ⚠️ {x}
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
                  </li>
                ))}
              </ul>
            ) : (
              <span className="ifa-nota">Sin habilidades valoradas todavía. «Redactar con IA» propondrá los objetivos.</span>
            )}
          </div>

          <label className="ifa-campo">
            Valoración del equipo técnico
            <textarea rows={7} value={borrador.valoracion} onChange={(e) => set({ valoracion: e.target.value })} placeholder="Pulsa «Redactar con IA» o escríbela tú." />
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
            Pregúntale a {nombrePila(a.alumno)} · va dentro del recuadro del reto
            <input
              value={borrador.preguntale}
              onChange={(e) => set({ preguntale: e.target.value })}
              placeholder="p. ej. que te explique qué es cargar el esquí de fuera"
            />
          </label>

          <div className="ifa-botones">
            <button
              type="button"
              className={borrador.valoracion ? 'ifa-sec' : 'ifa-principal'}
              disabled={Boolean(ocupado) || cargandoEste || !sesiones}
              onClick={async () => {
                setOcupado('Redactando…');
                setError('');
                try {
                  setBorrador(await redactar(a, borrador));
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'No se ha podido redactar.');
                }
                setOcupado('');
              }}
            >
              {ocupado === 'Redactando…' ? 'Redactando…' : borrador.valoracion ? 'Rehacer con IA' : '✨ Redactar con IA'}
            </button>
            <button type="button" className="ifa-sec" disabled={!borrador.valoracion} onClick={() => void descargarPdf(a, borrador)}>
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
                    await guardar(a, borrador);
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
                const aprobado = { ...borrador, aprobado: true };
                await guardar(a, aprobado);
                setBorrador(aprobado);
                if (uno) setVista({ tipo: 'enviar' });
                else siguiente();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'No se ha podido guardar.');
              }
              setOcupado('');
            }}
          >
            {uno ? 'Aprobar y enviar →' : edicionDe(a.alumno_id).aprobado && !cambiado ? '✓ Aprobado · siguiente' : 'Aprobar y siguiente'}
          </button>
        </div>
      );
    }
  } else if (vista.tipo === 'enviar') {
    const ninos: NinoEnvio[] = aprobados.map((a) => ({
      intensivoAlumnoId: a.alumno_id,
      alumnoId: a.alumno_id,
      nombre: a.alumno,
      telefono: telefonos?.[a.alumno_id] || '',
    }));
    const { familias, sinTelefono } = agruparFamilias(ninos);
    const firmas = Object.fromEntries(aprobados.map((a) => [a.alumno_id, firma(informeDe(a))]));
    const urlVigente = (id: string) => (enlaces[id] && enlaces[id].firma === firmas[id] ? enlaces[id].url : '');
    const faltanEnlace = aprobados.filter((a) => !urlVigente(a.alumno_id));
    const k = clave(temporada.id, tipo, modalidad);

    const prepararEnlaces = async () => {
      setError('');
      const nuevos = { ...enlaces };
      let i = 0;
      for (const a of faltanEnlace) {
        setOcupado(`Creando y subiendo PDF ${++i} de ${faltanEnlace.length}…`);
        try {
          const informeId = guardados[a.alumno_id]?.id || (await guardar(a, edicionDe(a.alumno_id)));
          const { inf, bytes } = await pdfDe(a);
          const url = await subirPdfTemporada(informeId, nombreArchivoFamilia(inf.nombre, inf.modalidad), bytes, inf);
          nuevos[a.alumno_id] = { url, firma: firmas[a.alumno_id] };
          setEnlaces({ ...nuevos });
          guardarLocal(`${k}_enlaces`, nuevos);
        } catch (e) {
          setError(`No he podido subir el de ${nombrePila(a.alumno)}: ${e instanceof Error ? e.message : 'error'}. Vuelve a pulsar para seguir.`);
          break;
        }
      }
      setOcupado('');
    };
    const marcarEnviado = (tel: string) => {
      const lista = [...new Set([...enviados, tel])];
      setEnviados(lista);
      guardarLocal(`${k}_enviados`, lista);
    };

    contenido = (
      <div className="ifa-enviar">
        <div className="ifa-nav">
          <button type="button" className="ifa-link" onClick={() => setVista(unico ? { tipo: 'editar', id: ordenados[0].alumno_id } : { tipo: 'lista' })}>
            ‹ {unico ? 'Informe' : 'Lista'}
          </button>
        </div>
        <h3 className="ifa-nombre">Enviar a {unico ? 'la familia' : 'las familias'}</h3>
        <p className="ifa-nota">
          Solo van los informes aprobados ({aprobados.length} de {ordenados.length}). Cada botón abre WhatsApp con el mensaje y un enlace corto al PDF.
          No se envía nada solo. Estos PDF se guardan hasta que acaba la temporada.
        </p>
        <p className="ifa-aviso">⚠️ {AVISO_WHATSAPP_ORDENADOR}</p>
        {faltanEnlace.length > 0 && (
          <button type="button" className="ifa-principal" disabled={Boolean(ocupado)} onClick={() => void prepararEnlaces()}>
            {ocupado || `Preparar ${faltanEnlace.length === 1 ? 'el PDF y el enlace' : `los PDF y enlaces (${faltanEnlace.length})`}`}
          </button>
        )}
        {!telefonos ? (
          <p className="ifa-nota">Cargando teléfonos…</p>
        ) : (
          <ul className="ifa-familias">
            {familias.map((fam) => {
              const informes = fam.ninos.map((n) => ({ nombre: n.nombre, url: urlVigente(n.alumnoId) }));
              return (
                <FilaEnvioFamilia
                  key={fam.telefono}
                  telefono={fam.telefono}
                  ninos={informes}
                  mensaje={mensajeFamiliaCurso(detalleTipo, curso, informes)}
                  enviado={enviados.includes(fam.telefono)}
                  onEnviado={() => marcarEnviado(fam.telefono)}
                />
              );
            })}
          </ul>
        )}
        {telefonos && sinTelefono.length > 0 && (
          <div className="ifa-aviso">
            Sin teléfono en la ficha:
            {sinTelefono.map((n) => {
              const url = urlVigente(n.alumnoId);
              return (
                <div key={n.alumnoId} className="ifa-sintel">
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
    const porRevisar = ordenados.filter((a) => {
      const e = edicionDe(a.alumno_id);
      return !e.aprobado && e.valoracion;
    });
    // Los niños sin reportes no se pueden redactar: no cuentan para el botón.
    const noAprobados = ordenados.filter((a) => !edicionDe(a.alumno_id).aprobado && (!reportes[a.alumno_id] || sesionesDe(a) > 0)).length;
    const sinRedactar = ordenados.filter((a) => !edicionDe(a.alumno_id).valoracion && (!reportes[a.alumno_id] || sesionesDe(a) > 0)).length;
    const revisarPrimero = porRevisar.length > 0 && sinRedactar === 0;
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
        {cargandoReportes && <p className="ifa-nota">{cargandoReportes}</p>}
        {noAprobados > 0 && (
          <>
            {revisarPrimero && !ocupado && (
              <button type="button" className="ifa-principal" onClick={() => abrirEditor(porRevisar[0].alumno_id)}>
                Revisar y aprobar ({porRevisar.length}) →
              </button>
            )}
            {(sinRedactar > 0 || ocupado) && (
              <button
                type="button"
                className="ifa-principal"
                disabled={Boolean(ocupado) || Boolean(cargandoReportes)}
                onClick={() => void redactarNoAprobados()}
              >
                {ocupado || `✨ Redactar con IA los que faltan (${sinRedactar})`}
              </button>
            )}
            {revisarPrimero && !ocupado && (
              <p className="ifa-nota">
                Ya están redactados. Ábrelos uno a uno, léelos, retoca si quieres y pulsa «Aprobar y siguiente». Solo los aprobados se pueden enviar. Si uno no te convence, dentro tienes «Rehacer con IA».
              </p>
            )}
            {/* 21/12 (Jose: «no sé qué botones salen, más raros»): el mismo botón cambiaba de
                texto para pedir una segunda pulsación. Ahora la confirmación es un aviso claro
                con «Sí» y «Cancelar». Hace lo mismo: rehace solo los por revisar. */}
            {porRevisar.length > 0 && !ocupado && !confirmarRehacer && (
              <button
                type="button"
                className="ifa-sec"
                disabled={Boolean(cargandoReportes)}
                onClick={() => setConfirmarRehacer(true)}
              >
                ↻ Volver a redactar los {porRevisar.length} por revisar
              </button>
            )}
            {porRevisar.length > 0 && !ocupado && confirmarRehacer && (
              <>
                <p className="ifa-aviso">
                  Se van a escribir de nuevo los {porRevisar.length} borradores por revisar, con los reportes de hoy. Lo que hayas retocado en ellos se pierde. Los aprobados no se tocan.
                </p>
                <div className="ifa-botones">
                  <button
                    type="button"
                    className="ifa-principal"
                    disabled={Boolean(cargandoReportes)}
                    onClick={() => void redactarNoAprobados(true)}
                  >
                    Sí, volver a redactar los {porRevisar.length}
                  </button>
                  <button type="button" className="ifa-sec" onClick={() => setConfirmarRehacer(false)}>
                    Cancelar
                  </button>
                </div>
              </>
            )}
          </>
        )}
        <p className="ifa-nota">
          La IA (Claude Opus, de pago) lee la evolución de toda la temporada (cómo empezó, cómo siguió y cómo está ahora: nivel, técnica, lo que más ha mejorado, habilidades y notas positivas) y escribe en positivo. No cuenta sesiones ni asistencia.
          {tipo === 'FINAL' ? ' Recuerda lo que se puso en el de Navidad para no repetirlo.' : ''} Nunca pone entrenadores ni nada que pueda preocupar a los padres.
        </p>
        <ul className="ifa-ninos">
          {ordenados.map((a) => {
            const e = edicionDe(a.alumno_id);
            const inf = informeDe(a);
            const sesiones = sesionesDe(a);
            const avisos = reportes[a.alumno_id] ? avisosTemporada(inf, sesiones) : [];
            const estado = e.aprobado ? 'Aprobado' : e.valoracion ? 'Por revisar' : 'Sin redactar';
            return (
              <li key={a.alumno_id}>
                <button type="button" className="ifa-nino" onClick={() => abrirEditor(a.alumno_id)}>
                  <span className={`ifa-estado ${e.aprobado ? 'is-ok' : e.valoracion ? 'is-rev' : ''}`}>{e.aprobado ? '✓' : e.valoracion ? '✎' : '·'}</span>
                  <span className="ifa-nino-txt">
                    <b>{inf.nombre}</b>
                    <small>
                      {a.detalle ? `${a.detalle} · ` : ''}
                      {reportes[a.alumno_id] && sesiones ? `Nivel ${inf.kpis[0].valor} · ` : ''}
                      {estado}
                      {avisos.length ? ` · ⚠️ ${avisos[0]}` : ''}
                    </small>
                  </span>
                </button>
                <button type="button" className="ifa-pdf" onClick={() => void descargarPdf(a)} disabled={!e.valoracion} title="Descargar PDF">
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
    <div className="ifa-fondo" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="ifa-panel">
        <div className="ifa-cab">
          <div>
            <small>{subtitulo || (tipo === 'PUNTUAL' ? 'Informe para la familia' : ETIQUETA_TIPO[tipo])}</small>
            <strong>{titulo}</strong>
          </div>
          <button type="button" className="ifa-cerrar" onClick={onClose}>
            Cerrar
          </button>
        </div>
        {error && <p className="ifa-error">⚠️ {error}</p>}
        <div className="ifa-cuerpo">{contenido}</div>
      </div>
    </div>
  );
}
