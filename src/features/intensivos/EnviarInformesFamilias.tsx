// 02/12/2026 (Jose): «esto es un lío». Enviar los informes PDF del Intensivo a las
// familias desde la propia app:
//   1. se eligen los PDF (uno por niño, p. ej. los del ZIP descomprimido);
//   2. la app empareja cada PDF con su niño por el nombre del archivo;
//   3. «Preparar enlaces» sube cada PDF al almacén privado (función
//      mitico-evaluacion-familia · subir_pdf, enlace de 180 días);
//   4. un botón de WhatsApp por familia (hermanos juntos) abre su chat con el
//      mensaje y los enlaces ya escritos. Solo hay que pulsar enviar.
// No envía nada por sí misma.
import React from 'react';
import { esMovil, whatsappDirecto } from '../agenda/GruposTableroAgenda';
import { cargarTelefonosAlumnos, subirPdfFamilia } from '../../services/intensivos/evaluacionFamiliaService';
import './EnviarInformesFamilias.css';
import { agruparFamilias, mensajeFamilia, ninoDeArchivo, nombrePila, type NinoEnvio } from './envioInformesLogic';

type Props = {
  intensivoId: string;
  intensivo: string;
  ninos: { intensivoAlumnoId: string; alumnoId: string; nombre: string }[];
  estiloBoton: React.CSSProperties;
};

const CLAVE_ENVIADOS = (id: string) => `mitico_informes_enviados_${id}`;

function leerEnviados(id: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_ENVIADOS(id)) || '[]');
  } catch {
    return [];
  }
}

export function EnviarInformesFamilias({ intensivoId, intensivo, ninos, estiloBoton }: Props) {
  const [abierto, setAbierto] = React.useState(false);
  const [telefonos, setTelefonos] = React.useState<Record<string, string> | null>(null);
  const [archivos, setArchivos] = React.useState<Record<string, File>>({}); // por intensivoAlumnoId
  const [sinEmparejar, setSinEmparejar] = React.useState<string[]>([]);
  const [urls, setUrls] = React.useState<Record<string, string>>({});
  const [subiendo, setSubiendo] = React.useState(false);
  const [error, setError] = React.useState('');
  const [enviados, setEnviados] = React.useState<string[]>(() => leerEnviados(intensivoId));

  React.useEffect(() => {
    if (!abierto || telefonos) return;
    cargarTelefonosAlumnos(ninos.map((n) => n.alumnoId))
      .then(setTelefonos)
      .catch(() => {
        setTelefonos({});
        setError('No he podido cargar los teléfonos de las fichas.');
      });
  }, [abierto, telefonos, ninos]);

  const conTelefono: NinoEnvio[] = ninos.map((n) => ({ ...n, telefono: telefonos?.[n.alumnoId] || '' }));
  const { familias, sinTelefono } = agruparFamilias(conTelefono);

  function elegirArchivos(lista: FileList | null) {
    const nuevos: Record<string, File> = { ...archivos };
    const fuera: string[] = [];
    for (const f of Array.from(lista || [])) {
      if (!/\.pdf$/i.test(f.name)) continue;
      const nino = ninoDeArchivo(f.name, ninos);
      if (nino) nuevos[nino.intensivoAlumnoId] = f;
      else fuera.push(f.name);
    }
    setArchivos(nuevos);
    setSinEmparejar(fuera);
    setUrls({}); // si cambian los PDF, hay que volver a preparar los enlaces
  }

  async function prepararEnlaces() {
    setSubiendo(true);
    setError('');
    const nuevas: Record<string, string> = { ...urls };
    try {
      for (const n of ninos) {
        const f = archivos[n.intensivoAlumnoId];
        if (!f || nuevas[n.intensivoAlumnoId]) continue;
        const bytes = new Uint8Array(await f.arrayBuffer());
        nuevas[n.intensivoAlumnoId] = await subirPdfFamilia(n.intensivoAlumnoId, f.name, bytes);
        setUrls({ ...nuevas });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido subir algún PDF. Vuelve a pulsar para seguir.');
    } finally {
      setSubiendo(false);
    }
  }

  function marcarEnviado(telefono: string) {
    const lista = [...new Set([...enviados, telefono])];
    setEnviados(lista);
    try {
      localStorage.setItem(CLAVE_ENVIADOS(intensivoId), JSON.stringify(lista));
    } catch {
      /* sin almacenamiento: solo se pierde la marca */
    }
  }

  const totalPdf = Object.keys(archivos).length;
  const totalUrls = Object.keys(urls).length;

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} disabled={!ninos.length} style={estiloBoton}>
        📤 Enviar informes a las familias
      </button>
    );
  }

  return (
    <div className="eif" style={{ flexBasis: '100%' }}>
      <div className="eif-cab">
        <strong>📤 Enviar informes a las familias</strong>
        <button type="button" className="eif-cerrar" onClick={() => setAbierto(false)}>
          Cerrar
        </button>
      </div>

      <ol className="eif-pasos">
        <li>
          <label className="eif-elegir">
            Elegir los PDF de los informes
            <input type="file" accept="application/pdf,.pdf" multiple onChange={(e) => elegirArchivos(e.currentTarget.files)} />
          </label>
          <span className="eif-nota">
            {totalPdf}/{ninos.length} niños con su PDF. Si tienes un ZIP, descomprímelo y elige todos los PDF de dentro.
          </span>
        </li>
        <li>
          <button type="button" className="eif-preparar" onClick={() => void prepararEnlaces()} disabled={!totalPdf || subiendo}>
            {subiendo ? `Subiendo… ${totalUrls}/${totalPdf}` : totalUrls && totalUrls >= totalPdf ? `✓ Enlaces listos (${totalUrls})` : `Preparar enlaces (${totalPdf})`}
          </button>
          <span className="eif-nota">Sube los PDF a un almacén privado. Cada enlace dura 180 días.</span>
        </li>
        <li>Pulsa WhatsApp en cada familia y envía.</li>
      </ol>

      {error && <p className="eif-error">⚠️ {error}</p>}
      {sinEmparejar.length > 0 && (
        <p className="eif-error">⚠️ No sé de qué niño son: {sinEmparejar.join(', ')}. El archivo debe llevar el nombre y los apellidos del niño.</p>
      )}

      {!telefonos ? (
        <p className="eif-nota">Cargando teléfonos…</p>
      ) : (
        <ul className="eif-familias">
          {familias.map((fam) => {
            const informes = fam.ninos.map((n) => ({ nombre: n.nombre, url: urls[n.intensivoAlumnoId] || '' }));
            const faltanPdf = fam.ninos.filter((n) => !archivos[n.intensivoAlumnoId]);
            const listo = informes.every((i) => i.url);
            const enviado = enviados.includes(fam.telefono);
            const href = listo
              ? whatsappDirecto(`https://wa.me/${fam.telefono}?text=${encodeURIComponent(mensajeFamilia(intensivo, informes))}`)
              : '';
            return (
              <li key={fam.telefono} className={`eif-fam${enviado ? ' is-enviado' : ''}`}>
                <div className="eif-fam-txt">
                  <b>{fam.ninos.map((n) => nombrePila(n.nombre)).join(', ')}</b>
                  <span>
                    {fam.ninos.length > 1 ? `${fam.ninos.length} hermanos · ` : ''}+{fam.telefono}
                    {faltanPdf.length ? ` · falta el PDF de ${faltanPdf.map((n) => nombrePila(n.nombre)).join(', ')}` : ''}
                  </span>
                </div>
                {listo ? (
                  <a
                    className="eif-wa"
                    href={href}
                    {...(esMovil() ? { target: '_blank', rel: 'noreferrer' } : {})}
                    onClick={() => marcarEnviado(fam.telefono)}
                  >
                    {enviado ? '✓ Abierto' : 'WhatsApp'}
                  </a>
                ) : (
                  <span className="eif-espera">{faltanPdf.length ? 'Falta PDF' : 'Prepara los enlaces'}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {telefonos && sinTelefono.length > 0 && (
        <p className="eif-error">Sin teléfono en la ficha: {sinTelefono.map((n) => n.nombre).join(', ')}. Ponlo en Fichas para poder enviarlo.</p>
      )}
    </div>
  );
}
