import { useState, type ReactNode } from 'react';
import { totalPorHacerAltas } from '../../core/enrolment/altasEnvio';
import { dejarCanceladoAimHarder, dejarRepetidoSemana, quitarCanceladoAimHarder, quitarRepetidoSemana } from '../../services/aimharder/canceladosAimHarderService';
import type { CanceladoAimHarder } from '../agenda/canceladosAimHarderLogic';
import { minutosLectura, textoCuando, textoMinutos, trasElCierre, turnosAtrasados, type TurnoLista } from '../agenda/listaAutomaticaLogic';
import { consejoRepetido, type NinoRepetido, type TurnoRepetido } from '../agenda/repetidosSemanaLogic';
import { usePacoPendientes } from './pacoPendientes';
import { tituloTurno } from './pacoPantallaLogic';
import {
  canceladosDelPanel,
  cuantos,
  esperaDelPanel,
  invitadosDelPanel,
  mensajesDelPanel,
  preparadosDelPanel,
  repetidosDelPanel,
  turnosDelPanel,
  type BloqueTurno,
  type TurnoAbierto,
} from './panelPacoLogic';
import type { DatosPanelPaco } from './usePanelPaco';
import './PanelPaco.css';

// 30/12 (Jose): un solo panel con todo lo de Paco en Entrenamientos, en lugar de
// los avisos sueltos. Se ve con la semana y también dentro del turno abierto.

type Props = {
  datos: DatosPanelPaco;
  /** Turno abierto: el panel enseña solo lo suyo. */
  abierto?: TurnoAbierto | null;
  soloLectura: boolean;
  onCambios: () => Promise<void> | void;
  onEncajar: (nino: { sesionId: string; fecha: string; nombre: string }) => void;
  onIrAltas: () => void;
};

const TRAZOS = {
  cancelados: 'M15 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M16 10h6',
  espera: 'M8 4h8M8 20h8M9 4v3l3 5 3-5V4M9 20v-3l3-5 3 5v3',
  invitados: 'M4 8h16v4a2 2 0 0 0 0 4v2H4v-2a2 2 0 0 0 0-4zM14 8v10',
  repetidos: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5',
  grande: 'm3 19 6.5-11 3.2 5L15 9.5 21 19z',
  altas: 'M15 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M19 7v6M16 10h6',
};
type Pestana = keyof typeof TRAZOS;

const NOMBRE: Record<Pestana, string> = {
  cancelados: 'Cancelados',
  espera: 'En espera',
  invitados: 'Invitados',
  repetidos: 'Repetidos',
  grande: 'Pista grande',
  altas: 'Altas test',
};
const VACIO: Record<Pestana, string> = {
  cancelados: 'Nadie ha cancelado.',
  espera: 'Nadie en lista de espera.',
  invitados: 'No hay invitados.',
  repetidos: 'Nadie repetido.',
  grande: 'No hay niños de A+ preparados.',
  altas: 'No hay altas por hacer.',
};

/** El motivo se deduce de sus reservas: AimHarder no da la nota. */
function Motivo({ motivo }: { motivo?: string | null }) {
  if (motivo === undefined) return null;
  return <small>{motivo ? `Motivo probable: ${motivo}` : 'Motivo no encontrado. La nota solo se ve en AimHarder.'}</small>;
}

function Turnos<F>({ bloques, clave, fila }: { bloques: BloqueTurno<F>[]; clave: (f: F) => string; fila: (f: F, b: BloqueTurno<F>) => ReactNode }) {
  return (
    <>
      {bloques.map((b) => (
        <section key={b.clave}>
          <h5>{b.titulo}<span>{b.filas.length}</span></h5>
          <ul>{b.filas.map((f, i) => <li key={`${clave(f)}|${i}`}>{fila(f, b)}</li>)}</ul>
        </section>
      ))}
    </>
  );
}

/** Cuándo se leyó AimHarder: es lo que hace fiable todo lo demás. */
function lectura(turnos: TurnoLista[] | null, vistos: TurnoLista[]): { texto: string; ojo: boolean } {
  if (!turnos) return { texto: 'Sin datos de AimHarder todavía', ojo: false };
  if (!vistos.length) return { texto: 'Sin turnos leídos en AimHarder', ojo: false };
  const ahora = Date.now();
  const atrasados = turnosAtrasados(vistos, ahora).length;
  if (atrasados) return { texto: `AimHarder sin leer en ${atrasados === 1 ? '1 turno' : `${atrasados} turnos`}: puede faltar gente`, ojo: true };
  const min = minutosLectura(vistos, ahora);
  return { texto: min === null ? 'AimHarder al día' : `AimHarder leído ${textoMinutos(min)}`, ojo: false };
}

export function PanelPaco({ datos, abierto, soloLectura, onCambios, onEncajar, onIrAltas }: Props) {
  const pendientes = usePacoPendientes();
  const [elegida, setElegida] = useState<Pestana | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; mal: boolean } | null>(null);

  const vistos = turnosDelPanel(datos.turnos, datos.hoyIso, abierto);
  const cancelados = canceladosDelPanel(vistos, datos.siguen || [], abierto);
  const espera = esperaDelPanel(vistos);
  const invitados = invitadosDelPanel(vistos);
  const repetidos = repetidosDelPanel(datos.repetidos || [], abierto);
  const preparados = preparadosDelPanel(datos.preparados || [], abierto);
  const mensajes = mensajesDelPanel(vistos);
  const altas = totalPorHacerAltas(pendientes.altas);
  const quitables = cancelados.flatMap((b) => b.filas).flatMap((f) => (f.fila && !f.fila.protegido ? [f.fila] : []));
  const porDecidir = cancelados.flatMap((b) => b.filas).filter((f) => f.fila).length;

  // null = no se sabe todavía: se enseña un guion y no un cero.
  const leido = datos.turnos !== null;
  const numero: Record<Pestana, number | null> = {
    cancelados: leido && datos.siguen ? cuantos(cancelados) : cuantos(cancelados) || null,
    espera: leido ? cuantos(espera) : null,
    invitados: leido ? cuantos(invitados) : null,
    repetidos: datos.repetidos ? repetidos.length : null,
    grande: datos.preparados ? preparados.length : null,
    altas: pendientes.altas ? altas : null,
  };
  const pestanas = (Object.keys(TRAZOS) as Pestana[]).filter((p) => !abierto || p !== 'altas');
  const estado = lectura(datos.turnos, vistos);

  async function hacer(accion: () => Promise<string>, cambia = true) {
    setOcupado(true);
    setMensaje(null);
    try {
      setMensaje({ texto: await accion(), mal: false });
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : 'No se ha podido guardar.', mal: true });
    }
    await Promise.allSettled([datos.recargar(), cambia ? onCambios() : undefined]);
    setOcupado(false);
  }

  const quitar = (lista: CanceladoAimHarder[]) =>
    hacer(async () => {
      const hechos: string[] = [];
      const fallos: string[] = [];
      for (const f of lista) {
        try {
          await quitarCanceladoAimHarder(f.sesion_alumno_id);
          hechos.push(f.alumno);
        } catch (e) {
          fallos.push(`${f.alumno}: ${e instanceof Error ? e.message : 'no se ha podido quitar'}`);
        }
      }
      const texto = [hechos.length ? `Quitado: ${hechos.join(', ')}.` : '', fallos.length ? `No se ha podido: ${fallos.join(' · ')}` : ''].filter(Boolean).join('\n');
      if (fallos.length) throw new Error(texto);
      return texto;
    });

  function quitarRepetido(n: NinoRepetido, t: TurnoRepetido) {
    const turno = tituloTurno({ fecha: t.fecha, hora: t.hora_inicio, modalidad: t.modalidad });
    if (!window.confirm(`¿Quitar a ${n.alumno} de ${turno}${t.grupo ? ` (y de ${t.grupo})` : ''}?\n\nQuítale también esa reserva en AimHarder: si no, volverá a salir.`)) return;
    void hacer(async () => {
      await quitarRepetidoSemana(t.sesion_alumno_id);
      return `${n.alumno} quitado de ${turno}. Quítale también esa reserva en AimHarder.`;
    });
  }

  function contenido(p: Pestana): ReactNode {
    if (numero[p] === null) return <p className="ppl-vacio">No lo he podido leer todavía. Vuelvo a mirar en unos minutos.</p>;
    if (numero[p] === 0) return <p className="ppl-vacio">{VACIO[p]}</p>;
    if (p === 'cancelados')
      return (
        <>
          {!soloLectura && quitables.length > 1 && (
            <button
              type="button"
              className="ppl-quitar ppl-todos"
              disabled={ocupado}
              onClick={() => window.confirm(`¿Quitar a los ${quitables.length} niños que han cancelado y siguen en su turno?`) && void quitar(quitables)}
            >
              Quitar a los {quitables.length} que siguen en su turno
            </button>
          )}
          <Turnos
            bloques={cancelados}
            clave={(f) => f.nombre}
            fila={(f) => (
              <>
                <b className={f.dentro ? '' : 'ppl-tachado'}>{f.nombre}</b>
                {f.invitado && <em>Invitado</em>}
                <small>
                  {[
                    f.cuando ? `Canceló el ${textoCuando(f.cuando.replace(' ', 'T'))}` : 'Canceló',
                    f.fila ? (f.fila.grupo ? `sigue en ${f.fila.grupo}${f.fila.grupo_publicado ? ', publicado' : ''}` : 'sigue en el turno, sin grupo') : f.dentro === false ? 'ya no está en el turno' : f.dentro ? 'sigue en el turno' : '',
                    f.fila?.protegido ? 'tiene asistencia o reporte y no se puede quitar' : '',
                  ].filter(Boolean).join(' · ')}
                </small>
                {f.fila && !soloLectura && (
                  <div className="ppl-botones">
                    {!f.fila.protegido && <button type="button" className="ppl-quitar" disabled={ocupado} onClick={() => void quitar([f.fila as CanceladoAimHarder])}>Quitar</button>}
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => void hacer(async () => {
                        const fila = f.fila as CanceladoAimHarder;
                        await dejarCanceladoAimHarder(fila.sesion_id, fila.alumno_id);
                        return `${f.nombre} se queda en el turno.`;
                      }, false)}
                    >
                      Viene igualmente
                    </button>
                  </div>
                )}
              </>
            )}
          />
        </>
      );
    if (p === 'espera')
      return (
        <Turnos
          bloques={espera}
          clave={(n) => n.nombre}
          fila={(n, b) => (
            <>
              <b>{n.nombre}</b>
              {n.invitado && <em>Invitado</em>}
              <small>
                {n.sinMeter
                  ? 'Tiene plaza en AimHarder, pero falta en este turno'
                  : [n.desde ? `Desde el ${textoCuando(n.desde)}` : 'En espera', trasElCierre(b.turno.fecha, n.desde) ? 'después del cierre' : ''].filter(Boolean).join(' · ')}
              </small>
              {n.invitado && <Motivo motivo={n.motivo} />}
              {n.puestoEn ? (
                <small className="ppl-hecho">
                  {n.puestoEn.mismo ? 'Ya está en este turno. Falta darle la plaza en AimHarder.' : `Ya está en ${tituloTurno(n.puestoEn)}. Falta cambiarlo en AimHarder.`}
                </small>
              ) : (
                b.sesionId && !soloLectura && (
                  <div className="ppl-botones">
                    <button type="button" className="ppl-si" onClick={() => onEncajar({ sesionId: b.sesionId as string, fecha: b.turno.fecha, nombre: n.nombre })}>Ver dónde encaja</button>
                  </div>
                )
              )}
            </>
          )}
        />
      );
    if (p === 'invitados')
      return (
        <Turnos
          bloques={invitados}
          clave={(n) => n.nombre}
          fila={(n) => (
            <>
              <b>{n.nombre}</b>
              {n.nuevo && <em>Nuevo</em>}
              <Motivo motivo={n.motivo} />
            </>
          )}
        />
      );
    if (p === 'repetidos')
      return repetidos.map((n) => (
        <section key={n.clave}>
          <h5>{n.alumno}</h5>
          <p>{consejoRepetido(n)}</p>
          <ul>
            {n.turnos.map((t) => (
              <li key={t.sesion_alumno_id}>
                <b>{tituloTurno({ fecha: t.fecha, hora: t.hora_inicio, modalidad: t.modalidad })}</b>
                {t.invitado && <em>Invitado</em>}
                <small>{[t.grupo ? `${t.grupo}${t.grupo_publicado ? ', publicado' : ''}` : 'Sin grupo', t.sobraProbable ? 'parece que sobra' : '', t.protegido ? 'tiene asistencia o reporte y no se puede quitar' : ''].filter(Boolean).join(' · ')}</small>
                {!soloLectura && !t.protegido && (
                  <div className="ppl-botones">
                    <button type="button" className={t.sobraProbable ? 'ppl-quitar' : ''} disabled={ocupado} onClick={() => quitarRepetido(n, t)}>Quitar de este turno</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!soloLectura && (
            <button
              type="button"
              className="ppl-todos"
              disabled={ocupado}
              onClick={() => void hacer(async () => {
                await dejarRepetidoSemana(n.alumno_id, n.semana_inicio);
                return `${n.alumno}: anotado que viene varios días.`;
              }, false)}
            >
              Es correcto, viene varios días
            </button>
          )}
        </section>
      ));
    if (p === 'grande')
      return (
        <ul>
          {preparados.map((f) => (
            <li key={f.alumno_id}>
              <b>{f.alumno}</b>
              <em className={f.estado === 'listo' ? 'ppl-listo' : ''}>{f.estado === 'listo' ? 'Listo' : 'Casi'}</em>
              {(f.turnos || []).map((t) => <small key={`${t.fecha}${t.hora}`}>{tituloTurno(t)} · {t.grupo || 'sin grupo todavía'}</small>)}
              <small>{f.motivo}</small>
            </li>
          ))}
        </ul>
      );
    const a = pendientes.altas;
    const grupos: [string, { nombre: string; motivo?: string }[]][] = [
      ['Para enviar', a?.para_enviar || []],
      ['Para recordar', a?.para_recordar || []],
      ['Falta un dato', [...(a?.falta_dato || []), ...(a?.revisar || [])]],
    ];
    return (
      <>
        {grupos.filter(([, n]) => n.length).map(([titulo, ninos]) => (
          <section key={titulo}>
            <h5>{titulo}<span>{ninos.length}</span></h5>
            <ul>{ninos.map((n, i) => <li key={`${n.nombre}|${i}`}><b>{n.nombre}</b>{n.motivo && <small>{n.motivo}</small>}</li>)}</ul>
          </section>
        ))}
        {Boolean(a?.respondidas) && <p>{a?.respondidas} con el test contestado, por revisar.</p>}
        {Boolean(a?.validadas) && <p>{a?.validadas} con el nivel validado, por añadir.</p>}
        <button type="button" className="ppl-si ppl-todos" onClick={onIrAltas}>Abrir Altas / Test</button>
      </>
    );
  }

  // Rojo y naranja piden algo; el resto solo informa.
  const tono = (p: Pestana) =>
    !numero[p] ? '' : p === 'cancelados' ? (porDecidir ? ' is-rojo' : '') : p === 'espera' || p === 'repetidos' || p === 'altas' ? ' is-naranja' : '';

  return (
    <section className={`ppl${abierto ? ' ppl--turno' : ''}`} aria-label={abierto ? 'Paco, este turno' : 'Paco, esta semana'}>
      <header>
        <strong>Paco<span>{abierto ? 'este turno' : 'esta semana'}</span></strong>
        <small className={estado.ojo ? 'ppl-ojo' : ''}>{estado.texto}</small>
      </header>
      <div className="ppl-pestanas">
        {pestanas.map((p) => (
          <button key={p} type="button" className={`ppl-pestana${tono(p)}${numero[p] === 0 ? ' is-cero' : ''}`} aria-expanded={elegida === p} onClick={() => { setMensaje(null); setElegida(elegida === p ? null : p); }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TRAZOS[p]} /></svg>
            <b>{numero[p] ?? '–'}</b>
            <span>{NOMBRE[p]}</span>
          </button>
        ))}
      </div>
      {mensajes.map((m, i) => (
        <p key={`${m.clave}|${i}`} className="ppl-mensaje">
          <strong>Mensaje en AimHarder{abierto ? '' : ` · ${m.titulo}`}</strong>
          {m.texto}
        </p>
      ))}
      {elegida && (
        <div className="ppl-dentro">
          {mensaje && <p className={mensaje.mal ? 'ppl-mal' : 'ppl-bien'} role="status">{mensaje.texto}</p>}
          {contenido(elegida)}
        </div>
      )}
    </section>
  );
}
