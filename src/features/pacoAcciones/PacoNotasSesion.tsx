import { useCallback, useEffect, useRef, useState } from 'react';
import { nombreTablero } from '../agenda/GruposTableroAgenda';
import { NotaAntiguaSinQuitar, cambiarNotaPaco, cerrarNotaPaco, crearNotaPaco, notasPacoDeAlumno, notasPacoDeSesion, type NotaPacoSesion } from './pacoNotasService';
import { ninosParaNota, notasSinRepetir, resumenNotas } from './pacoNotasLogic';
import './PacoNotasSesion.css';

type Nino = { alumno_id: string; alumno: string };
type Props = {
  /** Las notas de los niños de un turno… */
  sesionId?: string;
  /** …o las de un solo niño (su ficha). */
  alumnoId?: string;
  /** Niños a los que se les puede poner una nota desde aquí. */
  ninos: Nino[];
  // Cambia cuando cambian los grupos o los niños del turno: se vuelve a mirar.
  firma?: string;
  soloLectura?: boolean;
  onCambio?: () => void;
};

type Edicion = { nota: NotaPacoSesion | null; alumnoId: string; texto: string };

// Memoria de Paco: lo que hay apuntado de cada niño. Paco lo usa para recordarlo;
// desde el 31/12 (Jose) también se escribe, se cambia y se borra aquí a mano.
// Avisa si el niño está con un entrenador con el que la familia tiene un problema.
export function PacoNotasSesion({ sesionId = '', alumnoId = '', ninos, firma = '', soloLectura = false, onCambio }: Props) {
  const [notas, setNotas] = useState<NotaPacoSesion[] | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [borrar, setBorrar] = useState('');
  const [sinLeer, setSinLeer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    const mio = ++pedido.current;
    try {
      const filas = sesionId ? await notasPacoDeSesion(sesionId) : alumnoId ? await notasPacoDeAlumno(alumnoId) : [];
      if (mio !== pedido.current) return;
      setNotas(filas);
      setSinLeer(false);
    } catch {
      // Se queda lo que hubiera: nunca se dice «ninguna» sin haberlas leído.
      if (mio === pedido.current) setSinLeer(true);
    }
  }, [sesionId, alumnoId]);

  useEffect(() => {
    void cargar();
    return () => {
      pedido.current += 1;
    };
  }, [cargar, firma]);

  const lista = notasSinRepetir(notas || []);
  if (soloLectura && !lista.length) return null;

  const elegibles = ninosParaNota(ninos);
  const { texto: resumen, ojo } = resumenNotas(notas, nombreTablero);

  const hacer = async (accion: () => Promise<void>, fallo: string) => {
    if (ocupado) return;
    setOcupado(true);
    setError('');
    try {
      await accion();
      setEdicion(null);
      setBorrar('');
      onCambio?.();
    } catch (e) {
      if (e instanceof NotaAntiguaSinQuitar) setEdicion(null);
      setError(e instanceof NotaAntiguaSinQuitar ? e.message : fallo);
    } finally {
      await cargar();
      setOcupado(false);
    }
  };

  const guardar = () => {
    if (!edicion) return;
    const { nota, texto } = edicion;
    void hacer(
      () => (nota ? cambiarNotaPaco(nota, texto) : crearNotaPaco(edicion.alumnoId, texto)),
      'No se ha podido guardar. Lo que has escrito sigue aquí: prueba otra vez.'
    );
  };

  const formulario = edicion && (
    <form
      className="paco-notas__form"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
    >
      {!edicion.nota && !alumnoId && (
        <label>
          Niño
          <select value={edicion.alumnoId} onChange={(e) => setEdicion({ ...edicion, alumnoId: e.target.value })}>
            <option value="">Elige un niño</option>
            {elegibles.map((n) => (
              <option key={n.alumno_id} value={n.alumno_id}>{nombreTablero(n.alumno)}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Nota
        <textarea
          rows={3}
          maxLength={500}
          value={edicion.texto}
          placeholder="Por ejemplo: prefiere ir con su hermano"
          onChange={(e) => setEdicion({ ...edicion, texto: e.target.value })}
        />
      </label>
      <div className="paco-notas__botones">
        <button type="button" disabled={ocupado} onClick={() => { setEdicion(null); setError(''); }}>Cancelar</button>
        <button type="submit" className="is-principal" disabled={ocupado || !edicion.alumnoId || edicion.texto.trim().length < 3}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );

  return (
    <section className={`paco-notas${ojo ? ' paco-notas--ojo' : ''}`} aria-label="Notas de los niños">
      <button type="button" className="paco-notas__cabecera" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <i aria-hidden="true"><Icono d="M5 4h14v11l-5 5H5zM14 20v-5h5M9 9h6M9 13h3" /></i>
        <span>
          <b>{alumnoId ? 'Notas' : 'Notas de los niños'}</b>
          <small>{sinLeer && !notas ? 'No se han podido leer' : resumen}</small>
        </span>
        <Icono d={abierto ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
      </button>

      {abierto && (
        <div className="paco-notas__cuerpo">
          {lista.length > 0 && (
            <ul>
              {lista.map((n) => (
                <li key={n.id} className={n.conflicto ? 'is-conflicto' : undefined}>
                  {edicion?.nota?.id === n.id ? (
                    <>
                      {!alumnoId && <strong>{nombreTablero(n.alumno)}</strong>}
                      {formulario}
                    </>
                  ) : (
                    <>
                      {!alumnoId && <strong>{nombreTablero(n.alumno)}</strong>}
                      {n.conflicto && <p className="paco-notas__aviso">Está en «{n.grupo}» con {nombreTablero(n.entrenador || '')}</p>}
                      <p>{n.texto}{n.una_vez ? ' (solo esta vez)' : ''}</p>
                      {!soloLectura && (
                        <div className="paco-notas__botones">
                          {borrar === n.id ? (
                            <>
                              <button type="button" disabled={ocupado} onClick={() => setBorrar('')}>No borrar</button>
                              <button
                                type="button"
                                className="is-borrar"
                                disabled={ocupado}
                                onClick={() => void hacer(() => cerrarNotaPaco(n.id), 'No se ha podido borrar. Prueba otra vez.')}
                              >
                                {ocupado ? 'Borrando…' : 'Sí, borrar'}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={ocupado}
                                onClick={() => { setError(''); setBorrar(''); setEdicion({ nota: n, alumnoId: n.alumno_id, texto: n.texto }); }}
                              >
                                Cambiar
                              </button>
                              <button type="button" className="is-peligro" disabled={ocupado} onClick={() => { setError(''); setBorrar(n.id); }}>Borrar</button>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error && <p className="paco-notas__error" role="alert">{error}</p>}
          {!soloLectura && (edicion && !edicion.nota ? (
            <div className="paco-notas__nueva">{formulario}</div>
          ) : (
            <button
              type="button"
              className="paco-notas__anadir"
              disabled={ocupado || !elegibles.length}
              onClick={() => { setError(''); setBorrar(''); setEdicion({ nota: null, alumnoId, texto: '' }); }}
            >
              + Nueva nota
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Icono({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
