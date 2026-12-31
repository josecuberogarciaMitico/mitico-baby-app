import { preguntarApp } from '../components/dialogos';
import { useCallback, useEffect, useState } from 'react';
import {
  activarRegla,
  borrarEjemplo,
  borrarRegla,
  guardarReglaManual,
  listarAprendizaje,
  pedirCambio,
  redactarMensaje,
  type RespAprendizaje,
  type RespDestino,
  type RespRedaccion,
} from '../lib/respuestasClient';

// 04/12/2026 (Jose): lo de «Respuestas» de Paco, pero con el aspecto de la bandeja
// WhatsApp (antes se abría el panel oscuro de Paco encima). Dos partes:
//   · «Lo que sabe Paco»: reglas y ejemplos que ha aprendido (y enseñarle reglas).
//   · «Aviso desde notas»: escribir un aviso a familias o entrenadores a partir de
//     tus notas, para copiarlo donde quieras.
// Usa las mismas funciones que Respuestas (mitico-paco-padres); no cambia nada del servidor.

export type WaPacoVista = 'aprendido' | 'notas';

function mensajeError(e: unknown, defecto: string) {
  return e instanceof Error && e.message ? e.message : defecto;
}

function fechaCorta(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

const DESTINO_LABEL: Record<string, string> = { todos: 'Todos', familias: 'Familias', entrenadores: 'Entrenadores' };

export function WhatsAppPaco({ vista, onVista, onCerrar }: { vista: WaPacoVista; onVista: (v: WaPacoVista) => void; onCerrar: () => void }) {
  // --- Lo que sabe ---
  const [datos, setDatos] = useState<RespAprendizaje | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [regla, setRegla] = useState('');
  const [verTodos, setVerTodos] = useState(false);

  // --- Aviso desde notas ---
  const [notas, setNotas] = useState('');
  const [destino, setDestino] = useState<RespDestino>('familias');
  const [redaccion, setRedaccion] = useState<RespRedaccion | null>(null);
  const [texto, setTexto] = useState('');
  const [peticion, setPeticion] = useState('');
  const [redactando, setRedactando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setDatos(await listarAprendizaje());
      setError('');
    } catch (e) {
      setError(mensajeError(e, 'No he podido cargar lo que ha aprendido Paco.'));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (vista === 'aprendido' && !datos) void cargar();
  }, [vista, datos, cargar]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const accion = async (fn: () => Promise<unknown>, fallo: string) => {
    try {
      await fn();
      await cargar();
    } catch (e) {
      setError(mensajeError(e, fallo));
    }
  };

  const anadirRegla = () => {
    const r = regla.trim();
    if (!r) return;
    void accion(async () => {
      await guardarReglaManual(r, 'todos');
      setRegla('');
    }, 'No se ha podido guardar la regla.');
  };

  const redactar = async (fn: () => Promise<RespRedaccion>) => {
    setRedactando(true);
    setError('');
    setCopiado(false);
    try {
      const r = await fn();
      setRedaccion(r);
      if (r.texto) setTexto(r.texto);
      setPeticion('');
    } catch (e) {
      setError(mensajeError(e, 'Paco no ha podido redactar ahora mismo.'));
    } finally {
      setRedactando(false);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto.trim());
      setCopiado(true);
    } catch {
      setError('No se ha podido copiar. Selecciona el texto y cópialo a mano.');
    }
  };

  const ejemplos = datos?.ejemplos || [];
  const ejemplosVisibles = verTodos ? ejemplos : ejemplos.slice(0, 8);

  return (
    <div className="wa-modal" role="dialog" aria-modal="true" aria-label="Paco" onClick={onCerrar}>
      <div className="wa-modal__caja wa-paco-panel" onClick={(e) => e.stopPropagation()}>
        <header className="wa-paco-panel__cabecera">
          <h3>✨ Paco</h3>
          <button type="button" className="wa-icono" onClick={onCerrar} aria-label="Cerrar">
            ×
          </button>
        </header>
        <nav className="wa-filtros wa-paco-panel__tabs" aria-label="Secciones de Paco">
          <button type="button" className={vista === 'aprendido' ? 'activo' : ''} onClick={() => onVista('aprendido')}>
            Lo que sabe Paco
          </button>
          <button type="button" className={vista === 'notas' ? 'activo' : ''} onClick={() => onVista('notas')}>
            Aviso desde notas
          </button>
        </nav>

        {error && <p className="wa-paco__error wa-paco-panel__error">{error}</p>}

        {vista === 'aprendido' && (
          <div className="wa-paco-panel__cuerpo">
            <div className="wa-paco-panel__info">
              <strong>Paco aprende solo.</strong> Cada vez que contestas a una familia o a un entrenador, desde la bandeja o desde el móvil, guarda tu respuesta como ejemplo de cómo escribes. Si
              le corriges la propuesta, saca una regla («no uses “estimada familia”», «firma como Jose»…). Aquí puedes ver todo, apagar lo que no
              te guste y enseñarle reglas tú.
            </div>

            <label className="wa-paco-panel__etiqueta" htmlFor="wa-regla">
              Enséñale una regla
            </label>
            <div className="wa-paco__pedir">
              <input
                id="wa-regla"
                value={regla}
                onChange={(e) => setRegla(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') anadirRegla();
                }}
                placeholder="Ej.: tutea siempre a las familias"
              />
              <button type="button" disabled={!regla.trim()} onClick={anadirRegla}>
                Guardar
              </button>
            </div>

            <h4 className="wa-paco-panel__titulo">Reglas {datos ? `(${datos.reglas.length})` : ''}</h4>
            {cargando && !datos && <p className="wa-vacio">Cargando…</p>}
            {datos && datos.reglas.length === 0 && <p className="wa-vacio">Todavía no hay reglas.</p>}
            <ul className="wa-paco-panel__lista">
              {datos?.reglas.map((r) => (
                <li key={r.id} className={r.activa ? '' : 'apagada'}>
                  <span>
                    {r.regla}
                    <small>
                      {r.origen === 'manual' ? 'La pusiste tú' : 'La sacó Paco'} · {DESTINO_LABEL[r.destino] || r.destino} · {fechaCorta(r.created_at)}
                    </small>
                  </span>
                  <span className="wa-paco-panel__acciones">
                    <button type="button" onClick={() => void accion(() => activarRegla(r.id, !r.activa), 'No se ha podido cambiar.')}>
                      {r.activa ? 'Apagar' : 'Encender'}
                    </button>
                    <button
                      type="button"
                      className="peligro"
                      onClick={async () => {
                        if (await preguntarApp(`¿Borrar esta regla?\n\n«${r.regla}»`)) void accion(() => borrarRegla(r.id), 'No se ha podido borrar.');
                      }}
                    >
                      Borrar
                    </button>
                  </span>
                </li>
              ))}
            </ul>

            <h4 className="wa-paco-panel__titulo">Ejemplos que ha guardado {datos ? `(${ejemplos.length})` : ''}</h4>
            {datos && ejemplos.length === 0 && <p className="wa-vacio">Todavía no hay ejemplos. Se guardan solos al contestar.</p>}
            <ul className="wa-paco-panel__lista">
              {ejemplosVisibles.map((ej) => (
                <li key={ej.id}>
                  <span>
                    <em className="wa-paco-panel__recibido">{ej.mensaje_familia}</em>
                    <span className="wa-paco-panel__enviado">{ej.respuesta_final}</span>
                    <small>
                      {ej.tipo === 'corregida' ? 'Corregiste a Paco' : ej.tipo === 'aprobada' ? 'Enviaste lo de Paco' : 'Lo escribiste tú'} · {fechaCorta(ej.created_at)}
                    </small>
                  </span>
                  <span className="wa-paco-panel__acciones">
                    <button
                      type="button"
                      className="peligro"
                      onClick={async () => {
                        if (await preguntarApp('¿Borrar este ejemplo? Paco dejará de aprender de él.')) void accion(() => borrarEjemplo(ej.id), 'No se ha podido borrar.');
                      }}
                    >
                      Borrar
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            {ejemplos.length > 8 && (
              <button type="button" className="wa-paco-panel__mas" onClick={() => setVerTodos((v) => !v)}>
                {verTodos ? 'Ver menos' : `Ver los ${ejemplos.length}`}
              </button>
            )}
          </div>
        )}

        {vista === 'notas' && (
          <div className="wa-paco-panel__cuerpo">
            <div className="wa-paco-panel__info">
              Escribe tus notas tal cual («sábado no hay clase por la lluvia, se recupera el domingo 10h») y Paco las convierte en un aviso con tu estilo
              para copiarlo al grupo.
            </div>
            <div className="wa-filtros wa-paco-panel__destino">
              {(['familias', 'entrenadores'] as RespDestino[]).map((d) => (
                <button key={d} type="button" className={destino === d ? 'activo' : ''} onClick={() => setDestino(d)}>
                  Para {DESTINO_LABEL[d].toLowerCase()}
                </button>
              ))}
            </div>
            <textarea className="wa-paco-panel__area" rows={4} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Tus notas…" />
            <button
              type="button"
              className="wa-redondo wa-redondo--ancho"
              disabled={redactando || !notas.trim()}
              onClick={() => void redactar(() => redactarMensaje({ texto: notas.trim(), modo: 'notas', destino }))}
            >
              {redactando && !texto ? 'Paco está escribiendo…' : 'Redactar aviso'}
            </button>

            {redaccion?.mensajePaco && <p className="wa-paco-panel__nota">{redaccion.mensajePaco}</p>}
            {texto && (
              <>
                <h4 className="wa-paco-panel__titulo">Aviso</h4>
                <textarea className="wa-paco-panel__area" rows={7} value={texto} onChange={(e) => setTexto(e.target.value)} />
                {redaccion?.borrador && (
                  <div className="wa-paco__pedir">
                    <input
                      value={peticion}
                      onChange={(e) => setPeticion(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && peticion.trim() && redaccion.borrador)
                          void redactar(() => pedirCambio({ ...redaccion.borrador!, respuesta: texto }, peticion.trim()));
                      }}
                      placeholder="Pídele un cambio (más corto, añade que traigan agua…)"
                    />
                    <button
                      type="button"
                      disabled={redactando || !peticion.trim()}
                      onClick={() => redaccion.borrador && void redactar(() => pedirCambio({ ...redaccion.borrador!, respuesta: texto }, peticion.trim()))}
                    >
                      {redactando ? '…' : 'Cambiar'}
                    </button>
                  </div>
                )}
                <div className="wa-modal__botones">
                  <button type="button" className="wa-redondo wa-redondo--ancho" onClick={() => void copiar()}>
                    {copiado ? 'Copiado ✓' : 'Copiar aviso'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
