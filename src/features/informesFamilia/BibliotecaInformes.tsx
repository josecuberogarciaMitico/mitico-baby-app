import { useEffect, useState } from 'react';
import {
  cargarBibliotecaInformes,
  urlPdfEnviado,
  type InformeBiblioteca,
} from '../../services/intensivos/informesTemporadaService';
import { nombreHabilidad } from '../../core/reports/skillNotes';

/**
 * 26/12 (Jose): «una biblioteca de los informes que se han mandado», en la ficha del alumno.
 * Solo lectura. Cada envío con el texto exacto que recibió la familia y su PDF original (el mismo
 * archivo, idéntico). Los informes anteriores al archivo salen aparte, avisando de que solo queda
 * el texto guardado. La IA lee estos mismos informes al redactar el siguiente.
 */
const tituloBonito = (t: string) => (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t);

function retoDe(f: InformeBiblioteca): { titulo: string; texto: string } | null {
  const r = (f.informe as { reto?: { titulo?: unknown; texto?: unknown } } | null)?.reto;
  const titulo = String(r?.titulo || '').trim();
  const texto = String(r?.texto || '').trim();
  return titulo || texto ? { titulo, texto } : null;
}

function retoResumen(f: InformeBiblioteca): { titulo: string; texto: string } | null {
  return retoDe({ ...f, informe: { reto: (f.informe as { ultimo_reto?: unknown } | null)?.ultimo_reto } });
}

/** Resumen de una temporada cerrada, en frases (26/12: se guarda al cerrar la temporada). */
function lineasResumen(r: Record<string, unknown> | null): string[] {
  const x = (r || {}) as {
    nivel_inicio?: string;
    nivel_final?: string;
    conseguidas?: string[];
    en_progreso?: { habilidad?: string }[];
  };
  const conseguidas = (Array.isArray(x.conseguidas) ? x.conseguidas : []).map(nombreHabilidad);
  const enProgreso = (Array.isArray(x.en_progreso) ? x.en_progreso : []).map((h) => nombreHabilidad(String(h?.habilidad || ''))).filter(Boolean);
  return [
    x.nivel_inicio || x.nivel_final ? `Nivel: empezó en ${x.nivel_inicio || '?'} y terminó en ${x.nivel_final || '?'}.` : '',
    conseguidas.length ? `Consiguió: ${conseguidas.join(', ')}.` : '',
    enProgreso.length ? `Quedó en progreso: ${enProgreso.join(', ')}.` : '',
  ].filter(Boolean);
}

export function BibliotecaInformes(props: { alumnoId: string; formatDate: (fecha: string) => string }) {
  const [abierta, setAbierta] = useState(false);
  const [filas, setFilas] = useState<InformeBiblioteca[] | null>(null);
  const [error, setError] = useState('');
  const [abriendo, setAbriendo] = useState('');

  useEffect(() => {
    setFilas(null);
    setError('');
    setAbierta(false);
  }, [props.alumnoId]);

  useEffect(() => {
    if (!abierta || filas) return;
    let vivo = true;
    cargarBibliotecaInformes(props.alumnoId)
      .then((r) => vivo && setFilas(r))
      .catch(() => vivo && setError('No se han podido cargar los informes enviados.'));
    return () => {
      vivo = false;
    };
  }, [abierta, filas, props.alumnoId]);

  const abrirPdf = async (id: string) => {
    // La ventana se abre al pulsar (si no, el móvil la bloquea) y luego se carga el PDF.
    const ventana = window.open('', '_blank');
    setAbriendo(id);
    setError('');
    try {
      const url = await urlPdfEnviado(id);
      if (ventana) ventana.location.href = url;
      else window.location.href = url;
    } catch (e) {
      ventana?.close();
      setError(e instanceof Error ? e.message : 'No se ha podido abrir el PDF.');
    } finally {
      setAbriendo('');
    }
  };

  return (
    <section className="ficha-biblioteca" aria-label="Informes enviados a la familia">
      <button type="button" className="ficha-biblioteca__toggle" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
        📚 Informes enviados a la familia{filas ? ` (${filas.length})` : ''}
        <span aria-hidden="true">{abierta ? '▲' : '▼'}</span>
      </button>
      {abierta && (
        <>
          <p className="ficha-hint">La IA los tiene en cuenta al escribir el siguiente informe: sigue su evolución y no repite lo ya dicho.</p>
          {error && <p className="ficha-warn">{error}</p>}
          {!error && !filas && <p className="ficha-hint">Cargando…</p>}
          {filas && filas.length === 0 && <p className="ficha-hint">Todavía no se le ha enviado ningún informe.</p>}
          {filas?.map((f) => {
            const reto = f.estado === 'RESUMEN' ? retoResumen(f) : retoDe(f);
            const enviado = f.estado === 'ENVIADO';
            if (f.estado === 'RESUMEN')
              return (
                <article key={`${f.estado}-${f.id}`} className="ficha-biblioteca__item">
                  <header>
                    <strong>{f.titulo}</strong>
                    {f.fecha && <span className="ficha-hint">Guardado al cerrar la temporada, el {props.formatDate(f.fecha.slice(0, 10))}</span>}
                  </header>
                  {lineasResumen(f.informe).map((l, i) => (
                    <p key={i}>{l}</p>
                  ))}
                  {reto && (
                    <p className="ficha-biblioteca__reto">
                      <b>Último reto: {reto.titulo}</b> {reto.texto}
                    </p>
                  )}
                </article>
              );
            return (
              <article key={`${f.estado}-${f.id}`} className={`ficha-biblioteca__item${enviado ? '' : ' is-sin-copia'}`}>
                <header>
                  <strong>{tituloBonito(f.titulo)}</strong>
                  {f.fecha && (
                    <span className="ficha-hint">
                      {enviado ? 'Enviado el ' : 'Guardado el '}
                      {props.formatDate(f.fecha.slice(0, 10))}
                    </span>
                  )}
                </header>
                {!enviado && (
                  <span className="ficha-biblioteca__aviso">Sin copia del envío: es el texto guardado, puede no ser idéntico al que recibió la familia.</span>
                )}
                {enviado && !f.texto_exacto && (
                  <span className="ficha-biblioteca__aviso">El texto se cambió después de este envío: lo que recibió la familia es el PDF.</span>
                )}
                {(!enviado || f.texto_exacto) &&
                  String(f.texto || '')
                    .split(/\n+/)
                    .filter((p) => p.trim())
                    .map((p, i) => <p key={i}>{p}</p>)}
                {reto && (
                  <p className="ficha-biblioteca__reto">
                    <b>Reto: {reto.titulo}</b> {reto.texto}
                  </p>
                )}
                {f.tiene_pdf && (
                  <button type="button" className="ficha-biblioteca__pdf" disabled={abriendo === f.id} onClick={() => abrirPdf(f.id)}>
                    {abriendo === f.id ? 'Abriendo…' : '📄 Ver el PDF enviado (idéntico)'}
                  </button>
                )}
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
