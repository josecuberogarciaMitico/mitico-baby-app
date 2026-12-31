import React, { useEffect, useMemo, useState } from 'react';
import { preguntarApp } from '../../components/dialogos';
import { nombreTablero } from '../agenda/GruposTableroAgenda';
import { leToca, tablaCurso, type DiaCurso, type InscritoCurso } from './cambiosCursoLogic';
import { composicionDesdeFilas, copiarComposicionADia, type FilaGrupoDia } from './copiarComposicionDias';
import { codigoNivel } from './gruposFijosLogic';
import './cambiosIntensivo.css';

// Intensivos › Días y grupos (31/12, Jose): el curso de un vistazo, solo para mirar. Los
// cambios se hacen abriendo el día en Entrenamientos. Un día sin grupos se rellena aquí
// con los de otro día.

type Props = {
  dias: { intensivo_dia_id: string; numero_dia: number; fecha: string }[];
  inscritos: InscritoCurso[];
  leerDias: () => Promise<DiaCurso[]>;
  noViene: (diaId: string, alumnoId: string) => boolean;
  abrirDia: (diaId: string) => void;
  leerFilas: (diaId: string) => Promise<FilaGrupoDia[]>;
  crearGrupo: Parameters<typeof copiarComposicionADia>[2]['crearGrupo'];
  borrarGrupo: (grupoId: string) => Promise<void>;
  recargar: () => Promise<void>;
  volverAlCurso: (alumnoId: string) => Promise<void>;
  soloLectura: boolean;
};

const fechaCorta = (fecha: string) => `${Number(fecha.slice(8, 10))}/${Number(fecha.slice(5, 7))}`;

export function TablaCursoIntensivo(props: Props) {
  const { inscritos, soloLectura } = props;
  const [dias, setDias] = useState<DiaCurso[] | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const clave = props.dias.map((d) => d.intensivo_dia_id).join('|');

  useEffect(() => {
    let vivo = true;
    props.leerDias()
      .then((d) => { if (vivo) { setDias(d); setError(''); } })
      .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : 'No he podido leer los grupos.'); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, vuelta]);

  const { noViene } = props;
  const filas = useMemo(() => (dias ? tablaCurso(dias, inscritos, noViene) : []), [dias, inscritos, noViene]);
  if (error && !dias) return <p className="ci-fallo">{error} <button type="button" onClick={() => setVuelta((n) => n + 1)}>Reintentar</button></p>;
  if (!dias) return <p className="ci-nota">Cargando grupos…</p>;

  const vacios = dias.filter((d) => d.grupos.length === 0);
  const conGrupos = dias.filter((d) => d.grupos.length > 0);
  const hayCambio = filas.some((f) => f.celdas.some((c) => c.cambia));
  const hayFalta = filas.some((f) => f.celdas.some((c) => c.tipo === 'falta_grupo'));

  async function ejecutar(fn: () => Promise<void>) {
    setOcupado(true);
    setError('');
    try {
      await fn();
      await props.recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo hacer el cambio.');
    }
    setVuelta((n) => n + 1);
    setOcupado(false);
  }

  function poner(destino: DiaCurso, origen: DiaCurso) {
    void ejecutar(async () => {
      // Quien ya no viene ese día (dejó el curso) no se copia.
      const fuera = new Set(inscritos.filter((n) => n.baja && !leToca(n, destino.fecha)).map((n) => n.alumno_id));
      const apuntados = new Set(inscritos.map((n) => n.alumno_id));
      const composicion = composicionDesdeFilas(await props.leerFilas(origen.diaId))
        .map((g) => ({ ...g, alumnos_ids: g.alumnos_ids.filter((id) => apuntados.has(id) && !fuera.has(id)) }))
        .filter((g) => g.alumnos_ids.length > 0);
      if (composicion.length === 0) throw new Error(`El Día ${origen.numero} no tiene grupos que copiar.`);
      await copiarComposicionADia(destino.diaId, composicion, { leerDia: props.leerFilas, crearGrupo: props.crearGrupo, borrarGrupo: props.borrarGrupo });
    });
  }

  async function volver(alumnoId: string, nombre: string) {
    if (!await preguntarApp(`¿${nombre} vuelve al curso?\n\nSaldrá como «sin colocar» en los días que quedan, para que le pongas grupo. Si se le debían días y no los ha usado, se quitan.`, { si: 'Sí, vuelve' })) return;
    void ejecutar(() => props.volverAlCurso(alumnoId));
  }

  return (
    <div className="tc">
      <p className="ci-nota">Toca un día para abrirlo en Entrenamientos y cambiar ahí los grupos.</p>
      {error && <p className="ci-fallo" role="alert">{error}</p>}
      <div className="tc-caja">
        <table>
          <thead>
            <tr>
              <th scope="col" aria-label="Niño" />
              {dias.map((d) => (
                <th key={d.diaId} scope="col">
                  <button type="button" onClick={() => props.abrirDia(d.diaId)}>Día {d.numero}<small>{fechaCorta(d.fecha)}</small></button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.alumno_id}>
                <th scope="row">
                  {nombreTablero(f.alumno)}
                  <small>{f.baja ? `Dejó el curso el ${fechaCorta(f.baja)}` : f.recupera ? 'Recupera de otro curso' : codigoNivel(f.nivel) || 'Sin nivel'}</small>
                  {f.baja && !soloLectura && <button type="button" className="tc-vuelve" disabled={ocupado} onClick={() => void volver(f.alumno_id, nombreTablero(f.alumno))}>Vuelve al curso</button>}
                </th>
                {f.celdas.map((c) => (
                  <td key={c.diaId}><span className={`tc-celda is-${c.tipo}${c.cambia ? ' is-cambia' : ''}`}>{c.texto}</span></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ci-nota">
        El número es su grupo.{hayCambio && ' En verde, el día que cambia de grupo.'}{hayFalta && ' «?» es que está sin colocar.'}
      </p>
      {!soloLectura && conGrupos.length > 0 && vacios.map((d) => (
        <div key={d.diaId} className="tc-vacio">
          <strong>El Día {d.numero} no tiene grupos</strong>
          <div>
            {conGrupos.map((o) => (
              <button key={o.diaId} type="button" disabled={ocupado} onClick={() => poner(d, o)}>Poner los grupos del Día {o.numero}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
