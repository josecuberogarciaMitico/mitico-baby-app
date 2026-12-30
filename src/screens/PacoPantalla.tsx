import { useEffect, useState, type ReactNode } from 'react';
import { CanceladosAimHarderAviso } from '../features/agenda/CanceladosAimHarderAviso';
import { PreparadosGrandeAviso } from '../features/agenda/PreparadosGrandeAviso';
import { RepetidosSemanaAviso } from '../features/agenda/RepetidosSemanaAviso';
import { minutosLectura, textoDesde, textoMinutos, trasElCierre, turnosAtrasados, type ListaAutomatica } from '../features/agenda/listaAutomaticaLogic';
import { etiquetaTurno } from '../features/agenda/canceladosAimHarderLogic';
import { SessionPlanButton } from '../features/dashboard/SessionPlanTable';
import { sesionDeClaveAviso } from '../features/dashboard/sessionPlanLogic';
import { IntensivosNuevosAviso } from '../features/intensivos/IntensivosNuevosAviso';
import { PacoAjustesAvisos } from '../features/paco/PacoAjustesAvisos';
import { pedirEncaje } from '../features/paco/encajeEspera';
import { abrirChatPaco } from '../features/paco/pacoEventos';
import { quitarAvisosDeLaVista, refrescarPaco, resumenPaco, usePacoPendientes, type PacoPendientes } from '../features/paco/pacoPendientes';
import { tituloPaco, tituloTurno, type SeccionPaco, type TurnoEspera } from '../features/paco/pacoPantallaLogic';
import { botonesDeAvisoPaco } from '../features/pacoAcciones/pacoAvisosAutomaticosLogic';
import { marcarAvisosLeidos, type AvisoPaco } from '../lib/avisosPacoClient';
import type { PacoChoice } from '../lib/pacoClient';
import { nombreChat } from './WhatsAppBandeja';
import { WhatsAppParaAprobar } from './WhatsAppParaAprobar';
import '../features/paco/PacoPantalla.css';

// 30/12/2026 (Jose): Paco tiene su propia pantalla. Una línea por asunto; se abre al
// tocarla. Los avisos no se dan por leídos hasta que Jose pulsa «Visto».

type Destino = 'agenda' | 'administracion' | 'bandejaWhatsapp' | 'disponibilidad';
type Props = {
  jefe: boolean;
  soloLectura: boolean;
  /** Lunes de la semana de trabajo, para «Preparados para pista grande». */
  semanaInicio: string;
  onIr: (destino: Destino) => void;
  onAnadirIntensivo: (intensivoId: string, alumnoId: string) => Promise<void>;
  /** Se ha movido o quitado a un niño: Entrenamientos tiene que volver a leer la semana. */
  onAgendaCambia: () => Promise<unknown> | void;
};
/** Lo que está abierto: un asunto, un turno en espera (`t:`) o un aviso (`a:`). */
type Abierto = SeccionPaco | 'grande' | 'cambios' | 'ajustes' | `t:${string}` | `a:${string}` | null;

const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const cuando = (iso: string) =>
  new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Si la lista de AimHarder no está al día, se dice aquí: es lo que hace fiable todo lo demás. */
function estadoLista(lista: ListaAutomatica | null): { texto: string; ojo: boolean } {
  if (!lista) return { texto: 'La lectura automática de AimHarder no está encendida: todavía no puedo decirte quién está en lista de espera.', ojo: true };
  const ahora = Date.now();
  const atrasados = turnosAtrasados(lista.turnos, ahora);
  if (lista.modo === 'off') return { texto: 'La lectura automática de AimHarder está apagada.', ojo: true };
  if (atrasados.length) return { texto: `AimHarder sin leer en ${atrasados.length === 1 ? '1 turno' : `${atrasados.length} turnos`}: la lista puede no estar completa.`, ojo: true };
  const min = minutosLectura(lista.turnos, ahora);
  const leida = min === null ? 'AimHarder al día' : `AimHarder leído ${textoMinutos(min)}`;
  return lista.modo === 'on' ? { texto: leida, ojo: false } : { texto: `${leida}. En prueba: todavía no mete a nadie en los turnos.`, ojo: false };
}

function Fila({ titulo, detalle, total, activa, urgente, onAbrir }: { titulo: string; detalle?: string; total?: number; activa: boolean; urgente?: boolean; onAbrir: () => void }) {
  return (
    <button type="button" className={`pp-fila${activa ? ' is-activa' : ''}`} aria-current={activa || undefined} onClick={onAbrir}>
      <span>
        <strong>{titulo}</strong>
        {detalle && <small>{detalle}</small>}
      </span>
      {urgente && <span className="pp-num pp-num--ojo">Mirar</span>}
      {total ? <span className="pp-num">{total}</span> : <span aria-hidden="true">›</span>}
    </button>
  );
}

function NinosEnEspera({ turno, soloLectura, onEncajar }: { turno: TurnoEspera; soloLectura: boolean; onEncajar: (nombre: string) => void }) {
  const t = turno.turno;
  return (
    <>
      {t.espera.map((n, i) => (
        <div key={`${n.nombre}|${i}`} className="pp-tarjeta">
          <strong>{n.nombre}</strong>
          <p>
            {[n.desde ? `En espera ${textoDesde(n.desde)}` : 'En espera', n.invitado ? 'invitado' : '', trasElCierre(t.fecha, n.desde) ? 'después del cierre' : ''].filter(Boolean).join(' · ')}
          </p>
          {n.puestoEn ? (
            <p className="pp-hecho">
              {n.puestoEn.mismo ? 'Ya lo has añadido a este turno. Falta darle la plaza en AimHarder.' : `Ya lo has puesto en ${tituloTurno(n.puestoEn)}. Falta cambiarlo en AimHarder.`}
            </p>
          ) : !t.sesionId ? (
            <p>Este turno aún no está creado en la app.</p>
          ) : soloLectura ? null : (
            <button type="button" className="pp-si" onClick={() => onEncajar(n.nombre)}>Ver dónde encaja</button>
          )}
        </div>
      ))}
    </>
  );
}

function DetalleAviso({ aviso, onVisto, onIr }: { aviso: AvisoPaco; onVisto: () => void; onIr: Props['onIr'] }) {
  const sesion = sesionDeClaveAviso(aviso.dedupe_key);
  return (
    <div className="pp-tarjeta">
      <p className="pp-cuerpo">{aviso.cuerpo}</p>
      <div className="pp-botones">
        {aviso.tipo === 'DISPONIBILIDAD_MARTES' && <button type="button" className="pp-si" onClick={() => onIr('disponibilidad')}>Abrir Disponibilidad</button>}
        {sesion && <SessionPlanButton fecha={sesion.fecha} hora={sesion.hora} />}
        {(botonesDeAvisoPaco(aviso) as PacoChoice[]).map((c) => (
          <button key={c.label} type="button" onClick={() => abrirChatPaco(c)}>{c.label}</button>
        ))}
        <button type="button" onClick={onVisto}>Visto, quitar de aquí</button>
      </div>
    </div>
  );
}

function DetalleAltas({ p, soloLectura, onIr, onAnadir }: { p: PacoPendientes; soloLectura: boolean; onIr: Props['onIr']; onAnadir: Props['onAnadirIntensivo'] }) {
  const a = p.altas;
  const grupos: [string, { nombre: string; motivo?: string }[]][] = [
    ['Para enviar por WhatsApp', a?.para_enviar || []],
    ['Para recordar: no han contestado', a?.para_recordar || []],
    ['Falta un dato', a?.falta_dato || []],
  ];
  return (
    <>
      {p.respondidas.map((r) => (
        <div key={r.id} className="pp-tarjeta">
          <strong>{r.nombre} ha contestado el test</strong>
          <p className="pp-cuerpo">{r.answer}</p>
          {!soloLectura && r.choices?.length > 0 && (
            <div className="pp-botones">
              {r.choices.map((c) => <button key={c.label} type="button" onClick={() => abrirChatPaco(c)}>{c.label}</button>)}
            </div>
          )}
        </div>
      ))}
      <IntensivosNuevosAviso soloLectura={soloLectura} onAltas={() => void refrescarPaco()} onAnadir={async (i, n) => { await onAnadir(i, n); await refrescarPaco(); }} onIrAltas={() => onIr('administracion')} />
      {grupos.filter(([, x]) => x.length > 0).map(([titulo, ninos]) => (
        <div key={titulo} className="pp-tarjeta">
          <strong>{titulo}</strong>
          <ul>{ninos.map((n, i) => <li key={`${n.nombre}|${i}`}>{n.nombre}{n.motivo ? <small>{n.motivo}</small> : null}</li>)}</ul>
        </div>
      ))}
      {Number(a?.validadas || 0) > 0 && <div className="pp-tarjeta"><strong>{a?.validadas} con nivel validado, por añadir</strong></div>}
      <button type="button" className="pp-si" onClick={() => onIr('administracion')}>Abrir Altas / Test</button>
    </>
  );
}

export function PacoPantalla({ jefe, soloLectura, semanaInicio, onIr, onAnadirIntensivo, onAgendaCambia }: Props) {
  const alCambiar = async () => {
    await Promise.allSettled([refrescarPaco(), onAgendaCambia()]);
  };
  const p = usePacoPendientes();
  const { espera, piden, saber, sobran, filas, total } = resumenPaco(p);
  const [abierto, setAbierto] = useState<Abierto>(null);
  const [error, setError] = useState('');
  const lista = estadoLista(p.lista);
  const cambios = p.lista?.cambios || [];
  const entran = cambios.filter((c) => c.accion === 'ENTRA').length;

  useEffect(() => {
    void refrescarPaco();
  }, []);

  // Los repetidos se archivan solos; el resto se queda hasta que Jose lo quita.
  const idsSobran = sobran.map((a) => a.id).join(',');
  useEffect(() => {
    if (!idsSobran) return;
    marcarAvisosLeidos(idsSobran.split(',')).then(refrescarPaco).catch(() => undefined);
  }, [idsSobran]);

  const abrir = (x: Abierto) => {
    setError('');
    setAbierto(x);
    // En el móvil el detalle sustituye a la lista: se empieza a leer por arriba.
    if (window.innerWidth <= 900) requestAnimationFrame(() => document.querySelector('.pp')?.scrollIntoView({ block: 'start' }));
  };

  const visto = async (a: AvisoPaco) => {
    try {
      await marcarAvisosLeidos([a.id]);
      quitarAvisosDeLaVista([a.id]);
      abrir(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido quitar.');
    }
  };

  const encajar = (t: TurnoEspera, nombre: string) => {
    pedirEncaje({ sesionId: t.turno.sesionId as string, fecha: t.turno.fecha, nombre });
    onIr('agenda');
  };

  const turnos = (elegido?: string) =>
    espera.map((t) => <Fila key={t.clave} titulo={t.titulo} detalle={t.texto} total={t.esperan} activa={elegido === t.clave} onAbrir={() => abrir(`t:${t.clave}`)} />);

  let titulo = '';
  let cuerpo: ReactNode = null;
  const nada = <p className="pp-vacio">Nada pendiente aquí.</p>;
  if (abierto === 'espera') {
    titulo = 'Lista de espera';
    cuerpo = espera.length ? <div className="pp-lista">{turnos()}</div> : nada;
  } else if (abierto?.startsWith('t:')) {
    const t = espera.find((x) => `t:${x.clave}` === abierto);
    titulo = t?.titulo || 'Lista de espera';
    cuerpo = t ? <NinosEnEspera turno={t} soloLectura={soloLectura} onEncajar={(n) => encajar(t, n)} /> : nada;
  } else if (abierto === 'mensajes') {
    titulo = 'Mensajes de familias';
    cuerpo = <WhatsAppParaAprobar chats={p.chats} nombreDe={nombreChat} onVerChat={() => onIr('bandejaWhatsapp')} onCerrar={() => abrir(null)} onContestado={() => void alCambiar()} />;
  } else if (abierto === 'bajas') {
    titulo = 'Bajas y repetidos';
    cuerpo = (
      <>
        {p.cancelados === null && <p className="pp-error">No he podido comprobar las bajas de AimHarder.</p>}
        {p.cancelados === 0 && p.repetidos === 0 && nada}
        <CanceladosAimHarderAviso hoyIso={hoyMadrid()} soloLectura={soloLectura} onCambios={alCambiar} />
        <RepetidosSemanaAviso hoyIso={hoyMadrid()} soloLectura={soloLectura} onCambios={alCambiar} />
      </>
    );
  } else if (abierto === 'altas') {
    titulo = 'Altas test';
    cuerpo = <DetalleAltas p={p} soloLectura={soloLectura} onIr={onIr} onAnadir={onAnadirIntensivo} />;
  } else if (abierto === 'cambios') {
    titulo = 'Cambios en AimHarder';
    cuerpo = (
      <div className="pp-tarjeta">
        <strong>Últimas 24 horas</strong>
        <ul>
          {cambios.map((c) => (
            <li key={c.id}>
              <b>{c.alumno}</b> {c.accion === 'ENTRA' ? 'entra' : 'cancela y sale'}
              <small>{etiquetaTurno(c.fecha, c.hora, c.modalidad)}</small>
            </li>
          ))}
        </ul>
      </div>
    );
  } else if (abierto === 'grande') {
    titulo = 'Preparados para pista grande';
    cuerpo = <PreparadosGrandeAviso semanaInicio={semanaInicio} />;
  } else if (abierto === 'ajustes') {
    titulo = 'Ajustes de Paco';
    cuerpo = <PacoAjustesAvisos />;
  } else if (abierto?.startsWith('a:')) {
    const a = p.avisos.find((x) => `a:${x.id}` === abierto);
    titulo = a?.titulo || 'Aviso';
    cuerpo = a ? <DetalleAviso aviso={a} onVisto={() => void visto(a)} onIr={onIr} /> : nada;
  }

  return (
    <section className={`pp${abierto ? ' is-abierto' : ''}`} aria-label="Paco">
      <div className="pp-inicio">
        <header className="pp-cabecera">
          <div>
            <h2>{p.cargado ? tituloPaco(total) : 'Paco está mirando…'}</h2>
            {p.cargado && <p className={lista.ojo ? 'pp-ojo' : ''}>{lista.texto}</p>}
          </div>
          {jefe && <button type="button" onClick={() => abrir('ajustes')}>Ajustes</button>}
        </header>
        {jefe && (
          <button type="button" className="pp-preguntar" onClick={() => abrirChatPaco()}>
            Pregunta a Paco
          </button>
        )}

        {espera.length > 0 && (
          <>
            <h3>Lista de espera</h3>
            <div className="pp-lista">{turnos(abierto?.startsWith('t:') ? abierto.slice(2) : undefined)}</div>
          </>
        )}
        {(filas.some((f) => f.id !== 'espera') || piden.length > 0) && (
          <>
            <h3>También te espera</h3>
            <div className="pp-lista">
              {filas.filter((f) => f.id !== 'espera').map((f) => (
                <Fila key={f.id} titulo={f.titulo} detalle={f.detalle} total={f.total} activa={abierto === f.id} onAbrir={() => abrir(f.id)} />
              ))}
              {piden.map((a) => (
                <Fila key={a.id} titulo={a.titulo} detalle={cuando(a.created_at)} urgente activa={abierto === `a:${a.id}`} onAbrir={() => abrir(`a:${a.id}`)} />
              ))}
            </div>
          </>
        )}
        <h3>Para saber</h3>
        <div className="pp-lista">
          {saber.map((a) => (
            <Fila key={a.id} titulo={a.titulo} detalle={cuando(a.created_at)} activa={abierto === `a:${a.id}`} onAbrir={() => abrir(`a:${a.id}`)} />
          ))}
          {cambios.length > 0 && (
            <Fila titulo="Cambios en AimHarder" detalle={`Entran ${entran} · salen ${cambios.length - entran}, en 24 horas`} activa={abierto === 'cambios'} onAbrir={() => abrir('cambios')} />
          )}
          <Fila titulo="Preparados para pista grande" activa={abierto === 'grande'} onAbrir={() => abrir('grande')} />
          {!filas.some((f) => f.id === 'bajas') && <Fila titulo="Bajas y repaso de AimHarder" activa={abierto === 'bajas'} onAbrir={() => abrir('bajas')} />}
        </div>
      </div>

      <div className={`pp-detalle${abierto === 'mensajes' ? ' pp-detalle--mensajes' : ''}`}>
        {abierto ? (
          <>
            <header className="pp-cabecera">
              <button type="button" className="pp-volver" onClick={() => abrir(null)}>‹ Paco</button>
              <h2>{titulo}</h2>
            </header>
            {error && <p className="pp-error" role="alert">{error}</p>}
            {cuerpo}
          </>
        ) : (
          <p className="pp-vacio">{total ? 'Elige una línea para ver qué hay y resolverlo aquí.' : 'No hay nada que resolver ahora.'}</p>
        )}
      </div>
    </section>
  );
}
