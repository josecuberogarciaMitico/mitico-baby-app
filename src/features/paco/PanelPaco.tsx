import { useState, type ReactNode } from 'react';
import { dejarCanceladoAimHarder, dejarRepetidoSemana, quitarCanceladoAimHarder, quitarRepetidoSemana } from '../../services/aimharder/canceladosAimHarderService';
import type { CanceladoAimHarder } from '../agenda/canceladosAimHarderLogic';
import { minutosLectura, textoCuando, textoMinutos, trasElCierre, turnosAtrasados, type TurnoLista } from '../agenda/listaAutomaticaLogic';
import { consejoRepetido, type NinoRepetido, type TurnoRepetido } from '../agenda/repetidosSemanaLogic';
import {
  canceladosDelPanel,
  cuantos,
  esperaDelPanel,
  invitadosDelPanel,
  mensajesDelPanel,
  preparadosDelPanel,
  repetidosDelPanel,
  tituloTurno,
  turnosDelPanel,
  type BloqueTurno,
  type TurnoAbierto,
} from './panelPacoLogic';
import type { DatosPanelPaco } from './usePanelPaco';
import './PanelPaco.css';

// 30/12 (Jose): lo que Paco ha visto, en una sola línea de Entrenamientos: solo lo que
// hay, sin ceros. Al tocarla se abre. Dentro de un turno enseña lo de ese turno.

type Props = {
  datos: DatosPanelPaco;
  /** Turno abierto: el panel enseña solo lo suyo. */
  abierto?: TurnoAbierto | null;
  soloLectura: boolean;
  onCambios: () => Promise<void> | void;
  onEncajar: (nino: { sesionId: string; fecha: string; nombre: string }) => void;
  onIrAltas: () => void;
};

type Asunto = 'cancelados' | 'espera' | 'invitados' | 'repetidos' | 'grande';
/** Uno, varios. En ese orden salen. */
const NOMBRE: Record<Asunto, [string, string]> = {
  cancelados: ['cancelado', 'cancelados'],
  espera: ['en espera', 'en espera'],
  invitados: ['invitado', 'invitados'],
  repetidos: ['repetido', 'repetidos'],
  grande: ['para la pista grande', 'para la pista grande'],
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
  const [desplegado, setDesplegado] = useState(false);
  const [elegida, setElegida] = useState<Asunto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; mal: boolean } | null>(null);

  const vistos = turnosDelPanel(datos.turnos, datos.hoyIso, abierto);
  const cancelados = canceladosDelPanel(vistos, datos.siguen || [], abierto);
  const espera = esperaDelPanel(vistos);
  const invitados = invitadosDelPanel(vistos);
  const repetidos = repetidosDelPanel(datos.repetidos || [], abierto);
  const preparados = preparadosDelPanel(datos.preparados || [], abierto);
  const mensajes = mensajesDelPanel(vistos);
  const altas = abierto ? 0 : datos.altas;
  const quitables = cancelados.flatMap((b) => b.filas).flatMap((f) => (f.fila && !f.fila.protegido ? [f.fila] : []));
  const porDecidir = cancelados.flatMap((b) => b.filas).filter((f) => f.fila).length;

  const numero: Record<Asunto, number> = {
    cancelados: cuantos(cancelados),
    espera: cuantos(espera),
    invitados: cuantos(invitados),
    repetidos: repetidos.length,
    grande: preparados.length,
  };
  const asuntos = (Object.keys(NOMBRE) as Asunto[]).filter((a) => numero[a] > 0);
  const resumen = [
    ...asuntos.map((a) => `${numero[a]} ${NOMBRE[a][numero[a] === 1 ? 0 : 1]}`),
    mensajes.length ? `${mensajes.length} ${mensajes.length === 1 ? 'mensaje' : 'mensajes'} del centro` : '',
    altas ? `${altas} ${altas === 1 ? 'alta' : 'altas'} test` : '',
  ].filter(Boolean);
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

  function contenido(p: Asunto): ReactNode {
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
  }

  // Con todo a cero no ocupa más que una línea.
  if (!resumen.length && !mensaje) {
    // Sin lectura no se puede decir «nada»: sería mentira.
    if (!datos.turnos) return <p className="ppl ppl-nada">Paco: {estado.texto.toLowerCase().replace('aimharder', 'AimHarder')}.</p>;
    return <p className="ppl ppl-nada">Paco: nada que mirar {abierto ? 'en este turno' : 'esta semana'}. <small className={estado.ojo ? 'ppl-ojo' : ''}>{estado.texto}</small></p>;
  }

  return (
    <section className={`ppl${abierto ? ' ppl--turno' : ''}`} aria-label={abierto ? 'Paco, este turno' : 'Paco, esta semana'}>
      <button type="button" className="ppl-linea" aria-expanded={desplegado} onClick={() => setDesplegado((x) => !x)}>
        <span>
          <strong>Paco {abierto ? 'en este turno' : 'esta semana'}</strong>
          <span className="ppl-resumen">{resumen.map((r) => <span key={r}>{r}</span>)}</span>
        </span>
        <Flecha />
      </button>
      {desplegado && (
        <div className="ppl-dentro">
          <p className={estado.ojo ? 'ppl-ojo' : ''}>{estado.texto}</p>
          {mensaje && <p className={mensaje.mal ? 'ppl-mal' : 'ppl-bien'} role="status">{mensaje.texto}</p>}
          {mensajes.map((m, i) => (
            <p key={`${m.clave}|${i}`} className="ppl-mensaje">
              <strong>Mensaje en AimHarder{abierto ? '' : ` · ${m.titulo}`}</strong>
              {m.texto}
            </p>
          ))}
          {asuntos.map((a) => (
            <div key={a} className="ppl-asunto">
              <button type="button" aria-expanded={elegida === a} onClick={() => setElegida(elegida === a ? null : a)}>
                <b>{numero[a]}</b>
                <span>{NOMBRE[a][numero[a] === 1 ? 0 : 1]}{a === 'cancelados' && porDecidir > 0 && <small>{porDecidir === 1 ? '1 sigue en su turno' : `${porDecidir} siguen en su turno`}</small>}</span>
                <Flecha />
              </button>
              {elegida === a && <div className="ppl-lista">{contenido(a)}</div>}
            </div>
          ))}
          {altas > 0 && (
            <div className="ppl-asunto">
              <button type="button" onClick={onIrAltas}>
                <b>{altas}</b>
                <span>{altas === 1 ? 'alta test por hacer' : 'altas test por hacer'}</span>
                <small>Abrir</small>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Flecha() {
  return <svg className="ppl-flecha" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;
}
