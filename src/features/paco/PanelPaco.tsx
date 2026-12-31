import { preguntarApp } from '../../components/dialogos';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { dejarCanceladoAimHarder, dejarRepetidoSemana, quitarCanceladoAimHarder, quitarRepetidoSemana } from '../../services/aimharder/canceladosAimHarderService';
import type { CanceladoAimHarder } from '../agenda/canceladosAimHarderLogic';
import { cargaBabyAMano, fueraDelTurno, minutosLectura, pausaDeNoche, textoCuando, textoLeido, textoMinutos, trasElCierre, turnosAtrasados, type TurnoLista } from '../agenda/listaAutomaticaLogic';
import { consejoRepetido, type NinoRepetido, type TurnoRepetido } from '../agenda/repetidosSemanaLogic';
import {
  altasDeLaSemana,
  canceladosDelPanel,
  claveTurno,
  cuantos,
  esperaDelPanel,
  invitadosDelPanel,
  mensajesDelPanel,
  preparadosDelPanel,
  repetidosDelPanel,
  tituloTurno,
  turnosDelPanel,
  type BloqueTurno,
  type FilaCancelado,
  type FilaEspera,
  type SinTest,
  type TurnoAbierto,
} from './panelPacoLogic';
import type { DatosPanelPaco } from './usePanelPaco';
import './PanelPaco.css';

// 30/12 (Jose): un solo panel para la semana. Arriba, el camino de cada semana (grupos,
// colocar, entrenador, publicar, confirmar) y lo siguiente que toca; debajo, los niños
// (cancelados, espera, invitados, altas…). Al tocar cualquier cosa se abre su hoja, y
// desde ahí se resuelve. Dentro de un turno enseña solo los niños de ese turno.

export type PasoSemana = {
  clave: string;
  nombre: string;
  cuantos: number;
  /** «8 turnos», «5 grupos». */
  unidad: string;
  /** Turnos donde falta este paso. */
  turnos: { id: string; titulo: string; detalle: string; abrir: () => void }[];
  /** Si el paso ya tiene su propia tabla, se abre esa. */
  abrir?: () => void;
};
export type TrabajoSemana = {
  total: number;
  listos: number;
  pasos: PasoSemana[];
  siguiente: { titulo: string; detalle: string; abrir: () => void } | null;
};

type Props = {
  /** Sin datos (quien no es coordinación) solo sale el trabajo de la semana. */
  datos: DatosPanelPaco | null;
  /** Solo en la semana. */
  trabajo?: TrabajoSemana;
  /** Niños de la semana sin el test de nivel. */
  sinTest?: SinTest[];
  /** Turno abierto: el panel enseña solo lo suyo. */
  abierto?: TurnoAbierto | null;
  /** «Cerrar semana y avisar»: ya pregunta antes de publicar y avisar. */
  cierre?: { ocupado: boolean; hacer: () => void };
  /** Reserva: traer los Baby a mano cuando no entran solos. */
  cargaBaby?: { ocupado: boolean; hacer: () => void };
  soloLectura: boolean;
  onCambios: () => Promise<void> | void;
  onEncajar: (nino: { sesionId: string; fecha: string; nombre: string }) => void;
  onIrAltas: () => void;
};

type Asunto = 'cancelados' | 'espera' | 'invitados' | 'altas' | 'repetidos' | 'grande';
const NOMBRE: Record<Asunto, string> = {
  cancelados: 'Cancelados',
  espera: 'En espera',
  invitados: 'Invitados',
  altas: 'Altas test',
  repetidos: 'Repetidos',
  grande: 'Pista grande',
};

/** Para decirlo en una línea con el desplegable cerrado: [uno, varios]. */
const EN_LINEA: Record<Asunto, [string, string]> = {
  cancelados: ['cancelado', 'cancelados'],
  espera: ['en espera', 'en espera'],
  invitados: ['invitado', 'invitados'],
  altas: ['alta test', 'altas test'],
  repetidos: ['repetido', 'repetidos'],
  grande: ['para pista grande', 'para pista grande'],
};

const DIBUJO: Record<string, string> = {
  sin_grupos: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  sin_colocar: 'M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM12 8.2v4.6M9.7 10.5h4.6',
  sin_entrenador: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M5 20c.6-3.6 3.3-5.5 7-5.5s6.4 1.9 7 5.5',
  sin_publicar: 'M4 12 20 5l-5 15-3.5-6.5zM11.5 13.5 20 5',
  sin_confirmar: 'M5 5h14v11H11l-4 4v-4H5zM9 10.5l2 2 4-4',
  cancelados: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 9l6 6M15 9l-6 6',
  espera: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
  invitados: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M3.5 20c.5-3.6 3-5.5 6.5-5.5 1.4 0 2.7.3 3.7.9M18 14v6M15 17h6',
  altas: 'M7 4h10v16H7zM10 9h4M10 13h4',
  repetidos: 'M4 9h12l-3-3M20 15H8l3 3',
  grande: 'M3 19 10 6l4 7 2-3 5 9z',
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
  if (atrasados) return { texto: `Lectura de AimHarder con retraso en ${atrasados === 1 ? '1 turno' : `${atrasados} turnos`}: puede faltar gente`, ojo: true };
  const min = minutosLectura(vistos, ahora);
  // Más de una hora y sin retraso: es la pausa de la noche o son turnos lejanos.
  const cada = min !== null && min >= 60 ? (pausaDeNoche(ahora) ? '. De noche se lee cada 3 h' : '. Lo que queda a más de 7 días se lee cada 3 h') : '';
  return { texto: min === null ? 'AimHarder al día' : `AimHarder leído ${textoMinutos(min)}${cada}`, ojo: false };
}

export function PanelPaco({ datos, trabajo, sinTest = [], abierto, cierre, cargaBaby, soloLectura, onCambios, onEncajar, onIrAltas }: Props) {
  const [hoja, setHoja] = useState<string | null>(null);
  /** 31/12 (Jose): «Niños de esta semana» se despliega al pulsarlo. */
  const [desplegado, setDesplegado] = useState(false);
  /** Turno elegido en el listado. */
  const [elegido, setElegido] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; mal: boolean } | null>(null);

  const vistos = datos ? turnosDelPanel(datos.turnos, datos.hoyIso, abierto) : [];
  const cancelados = canceladosDelPanel(vistos, datos?.siguen || [], abierto);
  const espera = esperaDelPanel(vistos);
  const invitados = invitadosDelPanel(vistos);
  const repetidos = repetidosDelPanel(datos?.repetidos || [], abierto);
  const preparados = preparadosDelPanel(datos?.preparados || [], abierto);
  const altas = datos ? altasDeLaSemana(sinTest, datos.altasDetalle) : [];
  const mensajes = mensajesDelPanel(vistos);
  const quitables = cancelados.flatMap((b) => b.filas).flatMap((f) => (f.fila && !f.fila.protegido ? [f.fila] : []));

  const numero: Record<Asunto, number> = {
    cancelados: cuantos(cancelados),
    espera: cuantos(espera),
    invitados: cuantos(invitados),
    altas: altas.length,
    repetidos: repetidos.length,
    grande: preparados.length,
  };
  // En la semana salen siempre, aunque estén a cero: si desaparecen, no se sabe dónde mirar.
  const asuntos = (Object.keys(NOMBRE) as Asunto[]).filter((a) => !abierto || numero[a] > 0);
  /** Sin lectura no se puede decir «0»: sería mentira. */
  const sinLeer: Partial<Record<Asunto, boolean>> = { cancelados: !datos?.turnos, espera: !datos?.turnos, invitados: !datos?.turnos, repetidos: !datos?.repetidos, grande: !datos?.preparados };
  const estado = lectura(datos?.turnos || null, vistos);
  const verNinos = Boolean(abierto) || desplegado;
  const porMirar = asuntos.filter((a) => numero[a] > 0).map((a) => `${numero[a]} ${EN_LINEA[a][numero[a] === 1 ? 0 : 1]}`).join(' · ');
  const resumen = porMirar || (vistos.length && !asuntos.some((a) => sinLeer[a]) ? 'Nada por revisar' : '');
  const paso = trabajo?.pasos.find((p) => p.clave === hoja);
  const asunto = asuntos.find((a) => a === hoja);
  const turnoLista = vistos.find((t) => claveTurno(t) === elegido) || vistos[0];
  const listado = hoja === 'listado' && Boolean(turnoLista);

  const abrir = (clave: string) => {
    setMensaje(null);
    setHoja(clave);
  };
  /** Lo que lleva a otro sitio cierra antes la hoja. */
  const salir = (ir: () => void) => {
    setHoja(null);
    ir();
  };

  async function hacer(accion: () => Promise<string>, cambia = true) {
    setOcupado(true);
    setMensaje(null);
    try {
      setMensaje({ texto: await accion(), mal: false });
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : 'No se ha podido guardar.', mal: true });
    }
    await Promise.allSettled([datos?.recargar(), cambia ? onCambios() : undefined]);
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

  async function quitarRepetido(n: NinoRepetido, t: TurnoRepetido) {
    const turno = tituloTurno({ fecha: t.fecha, hora: t.hora_inicio, modalidad: t.modalidad });
    if (!await preguntarApp(`¿Quitar a ${n.alumno} de ${turno}${t.grupo ? ` (y de ${t.grupo})` : ''}?\n\nQuítale también esa reserva en AimHarder: si no, volverá a salir.`)) return;
    void hacer(async () => {
      await quitarRepetidoSemana(t.sesion_alumno_id);
      return `${n.alumno} quitado de ${turno}. Quítale también esa reserva en AimHarder.`;
    });
  }

  // Las mismas filas en las fichas y en el listado del turno.
  const filaCancelado = (f: FilaCancelado) => (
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
  );

  const filaEspera = (n: FilaEspera, b: BloqueTurno<FilaEspera>) => (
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
            <button type="button" className="ppl-si" onClick={() => salir(() => onEncajar({ sesionId: b.sesionId as string, fecha: b.turno.fecha, nombre: n.nombre }))}>Ver dónde encaja</button>
          </div>
        )
      )}
    </>
  );

  /** Todo lo que hay en AimHarder de un turno: apuntados, espera y cancelados. */
  function contenidoListado(t: TurnoLista) {
    const clave = claveTurno(t);
    const enEspera = espera.find((b) => b.clave === clave);
    const esperan = enEspera?.filas.filter((n) => !n.sinMeter) || [];
    const fuera = cancelados.find((b) => b.clave === clave)?.filas || [];
    const ninos = t.ninos || [];
    const faltan = new Set(fueraDelTurno(t));
    return (
      <>
        {!abierto && (
          <div className="ppl-elegir" role="group" aria-label="Turno">
            {vistos.map((x) => {
              const [dia, hora, modalidad] = tituloTurno(x).split(' · ');
              const suya = claveTurno(x);
              return (
                <button key={suya} type="button" aria-pressed={suya === clave} onClick={() => setElegido(suya)}>
                  <small>{dia.replace(/^(\p{L}{3})\p{L}*/u, '$1')}</small>
                  <b>{hora}</b>
                  <small>{modalidad}</small>
                </button>
              );
            })}
          </div>
        )}
        {!t.leidoAt ? (
          <p className="ppl-ojo">Este turno todavía no se ha leído en AimHarder.</p>
        ) : (
          <>
            <dl className="ppl-cuentas">
              <div className="ppl-c-ok"><dt>Apuntados</dt><dd>{t.apuntados}</dd></div>
              <div className="ppl-a-invitados"><dt>Invitados</dt><dd>{ninos.filter((n) => n.invitado).length}</dd></div>
              <div className="ppl-a-espera"><dt>En espera</dt><dd>{esperan.length}</dd></div>
              <div className="ppl-a-cancelados"><dt>Cancelados</dt><dd>{fuera.length}</dd></div>
            </dl>
            <p className="ppl-leido">{textoLeido(t.leidoAt, Date.now())}</p>
            {enEspera && esperan.length > 0 && (
              <section><h5>En espera</h5><ul>{esperan.map((n, i) => <li key={`${n.nombre}|${i}`}>{filaEspera(n, enEspera)}</li>)}</ul></section>
            )}
            {fuera.length > 0 && (
              <section><h5>Cancelados</h5><ul>{fuera.map((f, i) => <li key={`${f.nombre}|${i}`}>{filaCancelado(f)}</li>)}</ul></section>
            )}
            {ninos.length > 0 && (
              <section>
                <h5>Apuntados</h5>
                <ul>
                  {ninos.map((n, i) => (
                    <li key={`${n.nombre}|${i}`}>
                      <b>{n.nombre}</b>
                      {n.nuevo && <em>Nuevo</em>}
                      {n.invitado && <em>Invitado</em>}
                      {n.invitado && <Motivo motivo={n.motivo} />}
                      {faltan.has(n) && <small className="ppl-ojo">Falta en el turno de la app</small>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </>
    );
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
              onClick={async () => await preguntarApp(`¿Quitar a los ${quitables.length} niños que han cancelado y siguen en su turno?`) && void quitar(quitables)}
            >
              Quitar a los {quitables.length} que siguen en su turno
            </button>
          )}
          <Turnos
            bloques={cancelados}
            clave={(f) => f.nombre}
            fila={filaCancelado}
          />
        </>
      );
    if (p === 'espera')
      return (
        <Turnos
          bloques={espera}
          clave={(n) => n.nombre}
          fila={filaEspera}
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
    if (p === 'altas')
      return (
        <>
          {!soloLectura && <button type="button" className="ppl-si ppl-todos" onClick={() => salir(onIrAltas)}>Abrir Altas / Test</button>}
          <ul>
            {altas.map((n) => (
              <li key={n.nombre}>
                <b>{n.nombre}</b>
                <small className={n.hacer ? 'ppl-ojo' : ''}>{n.estado}</small>
                {n.titulos.map((x) => <small key={x}>{x}</small>)}
              </li>
            ))}
          </ul>
        </>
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

  const aMano = cargaBaby && datos?.domingo ? cargaBabyAMano(datos.turnos, datos.domingo, datos.hoyIso, Date.now()) : null;
  const parte = trabajo?.total ? trabajo.listos / trabajo.total : 0;
  const nadaDeNinos = Boolean(abierto) && !asuntos.length && !mensajes.length;

  return (
    <section className={`ppl${abierto ? ' ppl--turno' : ''}`} aria-label={abierto ? 'Niños de este turno' : 'La semana'}>
      {trabajo && !trabajo.total && <p className="ppl-vacia">Esta semana no queda ningún turno por hacer.</p>}
      {trabajo && trabajo.total > 0 && (
        <>
          <button type="button" className="ppl-sigue" disabled={!trabajo.siguiente} onClick={trabajo.siguiente?.abrir}>
            <span className="ppl-aro" role="img" aria-label={`${trabajo.listos} de ${trabajo.total} turnos listos`}>
              <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
                <circle cx="32" cy="32" r="27" />
                {parte > 0 && <circle cx="32" cy="32" r="27" pathLength={100} strokeDasharray={`${parte * 100} 100`} transform="rotate(-90 32 32)" />}
              </svg>
              <span aria-hidden="true"><b>{trabajo.listos}/{trabajo.total}</b>listos</span>
            </span>
            {trabajo.siguiente ? (
              <>
                <span className="ppl-que"><small>Lo siguiente</small><strong>{trabajo.siguiente.detalle}</strong>{trabajo.siguiente.titulo}</span>
                <span className="ppl-ir"><Icono d="M5 12h14M13 6l6 6-6 6" /></span>
              </>
            ) : (
              <span className="ppl-que"><strong>Semana lista</strong>Todo colocado, publicado y confirmado</span>
            )}
          </button>
          <ol className="ppl-camino">
            {trabajo.pasos.map((p) => (
              <li key={p.clave} className={p.cuantos ? 'ppl-falta' : 'ppl-listo'}>
                <button
                  type="button"
                  disabled={!p.cuantos}
                  aria-label={p.cuantos ? `${p.nombre}: faltan ${p.cuantos} ${p.unidad}` : `${p.nombre}: hecho`}
                  onClick={() => (p.abrir ? p.abrir() : p.turnos.length === 1 ? p.turnos[0].abrir() : abrir(p.clave))}
                >
                  <i><Icono d={p.cuantos ? DIBUJO[p.clave] : 'm6 12.5 4 4 8-9'} />{p.cuantos > 0 && <b>{p.cuantos}</b>}</i>
                  <span>{p.nombre}</span>
                </button>
              </li>
            ))}
          </ol>
          {cierre && (
            <button type="button" className="ppl-cerrar" disabled={cierre.ocupado} onClick={cierre.hacer}>
              <Icono d="M18 9a6 6 0 0 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9M10 20h4" />
              <span><b>{cierre.ocupado ? 'Cerrando la semana…' : 'Cerrar semana y avisar'}</b>Publica lo pendiente y avisa a los entrenadores</span>
            </button>
          )}
        </>
      )}

      {datos && (
        <div className="ppl-ninos">
          {abierto ? (
            <h4>
              Niños de este turno
              <small className={estado.ojo ? 'ppl-ojo' : ''}>{estado.texto}</small>
            </h4>
          ) : (
            <h4>
              <button type="button" className="ppl-plegar" aria-expanded={desplegado} aria-controls="ppl-ninos-semana" onClick={() => setDesplegado(!desplegado)}>
                <span>
                  Niños de esta semana
                  {!desplegado && resumen && <strong className={porMirar ? '' : 'ppl-nada-ver'}>{resumen}</strong>}
                  {(desplegado || estado.ojo || !resumen) && <small className={estado.ojo ? 'ppl-ojo' : ''}>{estado.texto}</small>}
                </span>
                <Icono d="m6 9 6 6 6-6" />
              </button>
            </h4>
          )}
          {mensajes.map((m, i) => (
            <p key={`${m.clave}|${i}`} className="ppl-mensaje">
              <strong>{abierto ? 'Mensaje del centro' : m.titulo}</strong>
              {m.texto}
            </p>
          ))}
          {verNinos && asuntos.length > 0 && (
            <div className="ppl-asuntos" id={abierto ? undefined : 'ppl-ninos-semana'}>
              {asuntos.map((a) => (
                <button key={a} type="button" className={`ppl-a-${a}${numero[a] ? '' : ' ppl-cero'}`} disabled={!numero[a]} onClick={() => abrir(a)}>
                  <i><Icono d={DIBUJO[a]} /></i>
                  <b>{!numero[a] && sinLeer[a] ? '–' : numero[a]}</b>
                  <span>{NOMBRE[a]}</span>
                </button>
              ))}
            </div>
          )}
          {nadaDeNinos && vistos.length > 0 && <p className="ppl-nada">Nadie cancelado, en espera ni por revisar.</p>}
          {cargaBaby && aMano && (
            <div className="ppl-amano">
              <p>{aMano === 'lejos' ? 'AimHarder solo se lee hasta 13 días vista. Para esta semana, trae los Baby a mano.' : 'Algún Baby lleva más de 4 horas sin leerse. Puedes traerlos a mano.'}</p>
              <button type="button" disabled={cargaBaby.ocupado} onClick={cargaBaby.hacer}>{cargaBaby.ocupado ? 'Cargando semana…' : 'Cargar semana Baby'}</button>
            </div>
          )}
          {verNinos && vistos.length > 0 && (
            <button type="button" className="ppl-abrir-listado" onClick={() => abrir('listado')}>
              <Icono d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
              <span><b>{abierto ? 'Listado del turno' : 'Listado de cada turno'}</b>Apuntados, espera y cancelados</span>
              <Icono d="m9 6 6 6-6 6" />
            </button>
          )}
        </div>
      )}

      {(paso || asunto || listado || (hoja && mensaje)) && (
        <Hoja titulo={paso ? `${paso.nombre}: ${paso.cuantos} ${paso.unidad}` : asunto ? NOMBRE[asunto] : listado ? (abierto ? tituloTurno(turnoLista) : 'Listado de cada turno') : 'Hecho'} onCerrar={() => setHoja(null)}>
          {mensaje && <p className={mensaje.mal ? 'ppl-mal' : 'ppl-bien'} role="status">{mensaje.texto}</p>}
          {paso && (
            <ul className="ppl-turnos">
              {paso.turnos.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => salir(t.abrir)}>
                    <span><b>{t.titulo}</b><small>{t.detalle}</small></span>
                    <Icono d="m9 6 6 6-6 6" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {asunto && contenido(asunto)}
          {listado && contenidoListado(turnoLista)}
        </Hoja>
      )}
    </section>
  );
}

/** Hoja que sube desde abajo en el móvil; en el ordenador, centrada. */
function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCerrar();
    };
    window.addEventListener('keydown', tecla, true);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla, true);
      document.body.style.overflow = antes;
    };
    // Solo al abrir y al cerrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div className="ppl-fondo" onClick={onCerrar}>
      <section className="ppl-hoja" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>{titulo}</h3>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"><Icono d="M6 6l12 12M18 6 6 18" /></button>
        </header>
        <div className="ppl-lista">{children}</div>
      </section>
    </div>,
    document.body
  );
}

function Icono({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
