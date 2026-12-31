import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildMasterStudentProfile } from '../../core/students/masterStudent';
import type { AlumnoResumen } from '../../core/students/studentTypes';
import type { AgendaAlumnoSesionApp, RecomendacionFueraPlazoAgendaApp as Opcion } from './agendaTypes';
import { NinosGrupoPropuesto } from './NinosGrupoPropuesto';
import { nombreTablero } from './GruposTableroAgenda';
import { fichasQueCoinciden, hoyMadrid, repartirOpciones, turnosDistintos } from './buscarSitioLogic';
import { etiquetaCorta, textoCambioTurno, urlWhatsappFamilia, type TurnoFamilia } from './sinColocarMensajes';

// 31/12 (Jose): buscarle sitio a un niño (fuera de plazo, en lista de espera o que no
// encaja en su turno). Se elige al niño y la búsqueda sale sola: primero este turno y,
// si no cabe, los otros de la semana con el WhatsApp para la familia ya escrito.
// Aquí no se decide nada del encaje: lo calcula App (evaluarGrupoFueraPlazoAgenda).

const NIVELES = ['INICIACION', 'A', 'A+', 'B', 'B+', 'C', 'C+', 'D', 'D+'];
export const nombreNivel = (n: string) => (n === 'INICIACION' ? 'Iniciación' : n);
const FLECHA = 'M5 12h14M13 6l6 6-6 6';

type Props = {
  fichas: AlumnoResumen[];
  nombre: string;
  nivel: string;
  alumnoId: string;
  onNombre: (x: string) => void;
  onNivel: (x: string) => void;
  onAlumnoId: (x: string) => void;
  /** Sin sesión no hay mensaje para la familia. */
  turno: TurnoFamilia | null;
  esBaby: boolean;
  soloLectura: boolean;
  opciones: Opcion[];
  onLimpiarOpciones: () => void;
  buscando: boolean;
  /** La búsqueda ha fallado: no se puede decir que no hay sitio. */
  errorBuscar: string;
  onBuscar: (nino: { nombre: string; nivel: string; alumnoId: string }) => void;
  metiendo: boolean;
  onMeter: (opcion: Opcion) => Promise<void>;
  errorMeter: string;
  hecho: string;
  anadiendo: boolean;
  onSinGrupo: () => void;
  aviso: { ok: boolean; texto: string } | null;
  onAviso: (aviso: { ok: boolean; texto: string } | null) => void;
  /** Los niños que ya están en el listado de este turno. */
  enTurno: AgendaAlumnoSesionApp[];
  onQuitarDeTurno: (nino: AgendaAlumnoSesionApp) => void;
  onIrAltas: () => void;
  onCerrar: () => void;
  normalizar: (x: string) => string;
  consultarSupabase: (tabla: string, query: string) => Promise<any[]>;
};

export function BuscarSitio(p: Props) {
  const [buscado, setBuscado] = useState(false);
  const [verOtros, setVerOtros] = useState(false);
  const [verNoEncajan, setVerNoEncajan] = useState(false);
  /** Se le ha metido en otro turno y sigue apuntado en este. */
  const [sobraAqui, setSobraAqui] = useState<string | null>(null);

  const [hecho, setHecho] = useState('');
  const [errorMeter, setErrorMeter] = useState('');
  /** Al último que se ha intentado meter: si sale bien y era otro turno, puede sobrar en este. */
  const metido = useRef<{ id: string; otroTurno: boolean } | null>(null);

  // App avisa por aquí de si ha entrado o no. Lo de un niño anterior no se arrastra.
  useEffect(() => {
    if (!metido.current) return;
    if (p.errorMeter) setErrorMeter(p.errorMeter);
    else if (p.hecho) {
      const { id, otroTurno } = metido.current;
      metido.current = null;
      cambiarNombre('');
      setHecho(p.hecho);
      setSobraAqui(otroTurno ? id : null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.hecho, p.errorMeter]);

  // La búsqueda también se lanza desde fuera (lista de espera, «sin colocar»).
  const antes = useRef(p.buscando);
  useEffect(() => {
    if (p.buscando) {
      setVerOtros(false);
      setVerNoEncajan(false);
      setSobraAqui(null);
    } else if (antes.current) setBuscado(true);
    antes.current = p.buscando;
  }, [p.buscando]);

  const ficha = p.alumnoId ? p.fichas.find((a) => a.alumno_id === p.alumnoId) : undefined;
  const nivelFicha = ficha ? buildMasterStudentProfile(ficha).level.level || '' : '';
  const escrito = p.nombre.trim();
  const sugerencias = p.alumnoId ? [] : fichasQueCoinciden(p.fichas, escrito, p.normalizar);
  const corto = nombreTablero(escrito).split(/\s+/).slice(0, 2).join(' ');
  const ocupado = p.buscando || p.metiendo || p.anadiendo;

  const buscar = (nino: { nombre: string; nivel: string; alumnoId: string }) => {
    p.onAviso(null);
    p.onLimpiarOpciones();
    setBuscado(false);
    if (nino.nivel) p.onBuscar(nino);
  };
  const elegir = (a: AlumnoResumen) => {
    const nivel = buildMasterStudentProfile(a).level.level || '';
    p.onNombre(a.alumno);
    p.onNivel(nivel);
    p.onAlumnoId(a.alumno_id);
    buscar({ nombre: a.alumno, nivel, alumnoId: a.alumno_id });
  };
  const cambiarNombre = (x: string) => {
    p.onNombre(x);
    p.onNivel('');
    p.onAlumnoId('');
    p.onLimpiarOpciones();
    p.onAviso(null);
    setBuscado(false);
    setSobraAqui(null);
    setHecho('');
    setErrorMeter('');
  };

  const { caben, revisar, noEncajan, otros } = repartirOpciones(p.opciones, hoyMadrid());
  const sinGrupos = !p.opciones.some((o) => o.es_sesion_actual);
  const fallo = buscado && !p.buscando && !p.opciones.length ? p.errorBuscar : '';
  const estado = caben.length ? 'cabe' : revisar.length ? 'revisar' : 'no';
  const mensaje = p.turno && otros.length ? textoCambioTurno(escrito, p.turno, turnosDistintos(otros)) : '';
  const whatsapp = mensaje ? urlWhatsappFamilia(String(ficha?.telefono || ''), mensaje) : '';
  const sobra = sobraAqui ? p.enTurno.find((n) => n.alumno_id === sobraAqui) : undefined;

  const meter = async (o: Opcion) => {
    // Sin ficha no se mete en un grupo con un nivel puesto a ojo.
    if (!p.alumnoId) {
      p.onAviso({ ok: false, texto: `${corto} no tiene ficha: no lo meto en un grupo con un nivel a ojo.` });
      return;
    }
    setErrorMeter('');
    metido.current = { id: p.alumnoId, otroTurno: !o.es_sesion_actual };
    await p.onMeter(o);
  };

  const tarjeta = (o: Opcion) => (
    <li key={`${o.sesion_id}|${o.grupo_id}`} className={`cg-opcion is-${o.estado === 'RECOMENDADO' ? 'cabe' : o.estado === 'REVISAR' ? 'revisar' : 'no'}`}>
      <div className="cg-opcion-top">
        <span>
          <strong>{o.es_sesion_actual ? o.grupo : etiquetaCorta(o.fecha, o.hora_inicio, o.hora_fin)}</strong>
          <small>
            {[o.es_sesion_actual ? '' : o.grupo, /nivel/i.test(o.grupo) ? '' : `Nivel ${o.nivel_grupo}`, o.pista, nombreTablero(o.entrenador || '') || 'Sin entrenador', o.punto && o.punto !== '-' ? `Punto ${o.punto.replace(/^punto\s+/i, '')}` : '']
              .filter(Boolean)
              .join(' · ')}
          </small>
        </span>
        <b>{o.total_final}<small>{o.total_final === 1 ? 'niño' : 'niños'}</small></b>
      </div>
      <p>{o.motivo}</p>
      <VerNinos>
        <NinosGrupoPropuesto
          grupoId={o.grupo_id}
          fecha={o.fecha}
          version={o.total_actual}
          nuevoNombre={p.nombre}
          nuevoNivel={p.nivel}
          fichas={p.fichas}
          consultarSupabase={p.consultarSupabase}
        />
      </VerNinos>
      {!p.soloLectura && (
        <button type="button" className={`cg-boton${o.estado === 'RECOMENDADO' && o.es_sesion_actual ? ' is-principal' : ''}`} disabled={ocupado} onClick={() => void meter(o)}>
          {p.metiendo ? 'Un momento…' : !o.es_sesion_actual ? 'La familia dice que sí: meterlo' : o.estado === 'RECOMENDADO' ? 'Meterlo en este grupo' : 'Meterlo igualmente'}
        </button>
      )}
    </li>
  );

  return (
    <section id="agenda-alumno-fuera-plazo" className="cg-sitio" aria-label="Buscar sitio a un niño">
      <header>
        <h4>Buscar sitio a un niño</h4>
        <button type="button" className="cg-redondo" aria-label="Cerrar" onClick={p.onCerrar}><IconoCg d="M6 6l12 12M18 6 6 18" /></button>
      </header>

      {p.alumnoId ? (
        <div className="cg-nino">
          <span>
            <strong>{nombreTablero(escrito)}</strong>
            <small>{nivelFicha ? `Nivel ${nombreNivel(nivelFicha)} en su ficha` : 'Su ficha no tiene nivel'}</small>
          </span>
          <button type="button" className="cg-boton is-mini" disabled={ocupado} onClick={() => cambiarNombre('')}>Otro niño</button>
        </div>
      ) : (
        <label className="cg-campo">
          Nombre del niño
          <input value={p.nombre} onChange={(e) => cambiarNombre(e.target.value)} placeholder="Nombre o apellido" autoComplete="off" />
        </label>
      )}

      {sugerencias.length > 0 && (
        <ul className="cg-sugerencias" aria-label="Niños con ficha">
          {sugerencias.map((a) => {
            const n = buildMasterStudentProfile(a).level.level;
            return (
              <li key={a.alumno_id}>
                <button type="button" onClick={() => elegir(a)}><span>{nombreTablero(a.alumno)}</span><small>{n ? `Nivel ${nombreNivel(n)}` : 'Sin nivel'}</small></button>
              </li>
            );
          })}
        </ul>
      )}

      {!p.alumnoId && escrito.length >= 3 && !sugerencias.length && !p.buscando && (
        <div className="cg-aviso is-ojo">
          <strong>{nombreTablero(escrito)} no tiene ficha</strong>
          <p>{p.esBaby ? 'Puedes meterlo ya en el turno, sin grupo. Entra pendiente del test de nivel.' : 'Primero necesita su Alta / Test, para saber su nivel.'}</p>
          {!p.soloLectura && (
            <div className="cg-fila">
              {p.esBaby && <button type="button" className="cg-boton is-principal" disabled={ocupado} onClick={p.onSinGrupo}>{p.anadiendo ? 'Añadiendo…' : 'Meterlo sin grupo'}</button>}
              <button type="button" className={`cg-boton${p.esBaby ? '' : ' is-principal'}`} onClick={p.onIrAltas}>Abrir Altas / Test</button>
            </div>
          )}
        </div>
      )}

      {escrito.length >= 3 && !sugerencias.length && (!p.alumnoId || !nivelFicha || p.nivel !== nivelFicha || buscado) && (
        <label className="cg-campo">
          {p.alumnoId ? 'Nivel con el que busco' : 'Si ya sabes su nivel, mira dónde encajaría'}
          <select
            value={p.nivel}
            disabled={ocupado}
            onChange={(e) => {
              p.onNivel(e.target.value);
              buscar({ nombre: escrito, nivel: e.target.value, alumnoId: p.alumnoId });
            }}
          >
            <option value="">Elige el nivel</option>
            {NIVELES.map((n) => <option key={n} value={n}>{nombreNivel(n)}</option>)}
          </select>
        </label>
      )}

      {p.buscando && <p className="cg-buscando" role="status">Mirando este turno y los demás de la semana…</p>}

      {p.aviso && <p className={`cg-aviso ${p.aviso.ok ? 'is-bien' : 'is-mal'}`} role="status">{p.aviso.texto}</p>}
      {errorMeter && <p className="cg-aviso is-mal" role="alert">No se ha podido meter. {errorMeter}</p>}
      {hecho && <p className="cg-aviso is-bien" role="status">{hecho}</p>}
      {sobra && (
        <div className="cg-aviso is-ojo">
          <strong>{nombreTablero(sobra.alumno)} sigue apuntado también en este turno</strong>
          <button type="button" className="cg-boton is-principal" onClick={() => p.onQuitarDeTurno(sobra)}>Quitarlo de este turno</button>
        </div>
      )}

      {fallo && <p className="cg-aviso is-mal" role="alert">No he podido mirar los grupos. {fallo}</p>}

      {buscado && !fallo && !p.buscando && escrito && p.nivel && (
        <>
          <div className={`cg-resultado is-${estado}`}>
            <i aria-hidden="true"><IconoCg d={estado === 'cabe' ? 'M5 12.5l4.5 4.5L19 7.5' : estado === 'revisar' ? 'M12 6v8M12 18h.01' : 'M7 7l10 10M17 7 7 17'} /></i>
            <span>
              <strong>{estado === 'cabe' ? 'Cabe en este turno' : estado === 'revisar' ? 'En este turno, solo si tú lo ves bien' : sinGrupos ? 'Este turno todavía no tiene grupos' : 'En este turno no hay sitio'}</strong>
              <small>
                {estado === 'cabe'
                  ? 'Por nivel y por número de niños.'
                  : otros.length
                    ? `Sí encaja en ${turnosDistintos(otros).length === 1 ? 'otro turno' : 'otros turnos'} de esta semana.`
                    : 'Tampoco hay un grupo que le vaya en el resto de la semana.'}
              </small>
            </span>
          </div>

          {(caben.length > 0 || revisar.length > 0) && <ul className="cg-opciones">{[...caben, ...revisar].map(tarjeta)}</ul>}

          {otros.length > 0 && (
            estado === 'cabe' && !verOtros ? (
              <button type="button" className="cg-boton" onClick={() => setVerOtros(true)}>Ver también otros turnos</button>
            ) : (
              <>
                <h5>Otros turnos donde encaja</h5>
                {estado !== 'cabe' && mensaje && (whatsapp ? (
                  <a className="cg-boton is-whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer">
                    WhatsApp a la familia con {turnosDistintos(otros).length === 1 ? 'este turno' : 'estos turnos'}<IconoCg d={FLECHA} />
                  </a>
                ) : (
                  <p className="cg-nota">{p.alumnoId ? 'Su ficha no tiene un teléfono válido para escribir a la familia.' : 'Sin ficha no hay teléfono de la familia.'}</p>
                ))}
                <ul className="cg-opciones">{otros.map(tarjeta)}</ul>
              </>
            )
          )}

          {noEncajan.length > 0 && (
            verNoEncajan ? (
              <>
                <h5>Grupos de este turno donde no encaja</h5>
                <ul className="cg-opciones">{noEncajan.map(tarjeta)}</ul>
              </>
            ) : (
              <button type="button" className="cg-boton" onClick={() => setVerNoEncajan(true)}>Ver los {noEncajan.length === 1 ? 'grupos' : `${noEncajan.length} grupos`} de este turno donde no encaja</button>
            )
          )}

          {!p.soloLectura && p.alumnoId && !p.enTurno.some((n) => n.alumno_id === p.alumnoId) && (
            <button type="button" className="cg-boton" disabled={ocupado} onClick={p.onSinGrupo}>{p.anadiendo ? 'Añadiendo…' : 'Meterlo en este turno sin grupo'}</button>
          )}
        </>
      )}
    </section>
  );
}

/** La lista de niños de un grupo solo se pide si se quiere ver. */
function VerNinos({ children }: { children: ReactNode }) {
  const [ver, setVer] = useState(false);
  return (
    <>
      <button type="button" className="cg-ver" aria-expanded={ver} onClick={() => setVer(!ver)}>{ver ? 'Ocultar niños' : 'Ver quién va'}</button>
      {ver && children}
    </>
  );
}

export function IconoCg({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
