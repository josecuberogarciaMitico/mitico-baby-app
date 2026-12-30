import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cargarHilo,
  enviarWhatsapp,
  leerAuto,
  mensajesSinContestar,
  type WaAutoConfig,
  type WaChat,
  type WaHilo,
} from '../lib/whatsappBandejaClient';
import { elegirOpcion, guardarVersionFinal, type RespBorrador } from '../lib/respuestasClient';
import type { TurnoBaby } from '../features/pacoAcciones/pacoAccionesLogic';
import {
  LECTURA_VACIA,
  TODOS,
  chatsParaAprobar,
  mismosCambios,
  prepararPlan,
  type DatosOcio,
  type DiaIntensivoNino,
  type EntradaPlan,
  type LecturaWa,
  type PlanAprobar,
} from '../features/pacoAcciones/paraAprobarLogic';
import {
  MODO_PRUEBA,
  ahoraMadrid,
  apuntarDecision,
  aplicarCambios,
  cargarDecisiones,
  cargarDiasIntensivo,
  cargarNiveles,
  cargarOcio,
  cargarTurnosProximos,
  hacerExamen,
  leerMensajeFamilia,
  type HechoHoy,
  type NotaExamen,
} from '../features/pacoAcciones/paraAprobarService';
import './WhatsAppParaAprobar.css';

// 28/12/2026 (Jose): «Para aprobar». Paco lee los WhatsApp de familias sin contestar,
// busca el hueco y deja preparados el cambio y la respuesta. No se cambia ni se envía
// nada hasta que Jose pulsa «Aprobar y contestar».

type Tarjeta = {
  telefono: string;
  nombre: string;
  mensajeId: string;
  mensaje: string;
  enviadoAt: string;
  estado: 'preparando' | 'lista' | 'trabajando';
  hilo: WaHilo | null;
  lectura: LecturaWa | null;
  plan: PlanAprobar | null;
  elegido: NonNullable<EntradaPlan['elegido']>;
  texto: string;
  borrador: RespBorrador | null;
  escribiendo: boolean;
  aviso: string;
  /** El cambio ya está hecho en la app; solo falta contestar. */
  cambioHecho: boolean;
};

type Datos = { ocio: DatosOcio; intensivos: DiaIntensivoNino[]; turnos: TurnoBaby[]; niveles: Record<string, string>; auto: WaAutoConfig | null };

const MAX_CHATS = 15;
// Lo que la IA ya ha leído y redactado, para no volver a pedirlo al entrar y salir.
const lecturas = new Map<string, LecturaWa>();
const borradores = new Map<string, { texto: string; borrador: RespBorrador | null }>();

// Aprobaciones en marcha: un segundo toque (aunque se salga y se vuelva a entrar) no hace nada.
const ocupados = new Set<string>();

// Solo en modo prueba: mensajes que Jose escribe como si fuera una familia.
const ENSAYO = 'ensayo-';

const claveChat = (c: WaChat) => `${c.telefono}|${c.ultimo.id}`;
const mensajeDe = (e: unknown, defecto: string) => (e instanceof Error ? e.message : defecto);

function hace(iso: string) {
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
}

const horaDe = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

const tarjetaNueva = (c: WaChat, nombre: string, mensajeId: string, mensaje: string, enviadoAt: string): Tarjeta => ({
  telefono: c.telefono,
  nombre,
  mensajeId,
  mensaje,
  enviadoAt,
  estado: 'preparando',
  hilo: null,
  lectura: null,
  plan: null,
  elegido: {},
  texto: '',
  borrador: null,
  escribiendo: false,
  aviso: '',
  cambioHecho: false,
});

function conversacionAnterior(h: WaHilo) {
  const ultima = h.mensajes.map((m) => m.direccion).lastIndexOf('saliente');
  return h.mensajes
    .slice(Math.max(0, ultima - 3), ultima + 1)
    .filter((m) => m.texto)
    .map((m) => `${m.direccion === 'saliente' ? 'Mítico' : 'Familia'}: ${m.texto}`)
    .join('\n');
}

export function WhatsAppParaAprobar({
  chats,
  nombreDe,
  onVerChat,
  onCerrar,
  onContestado,
}: {
  chats: WaChat[];
  nombreDe: (c: WaChat) => string;
  onVerChat: (telefono: string) => void;
  onCerrar: () => void;
  onContestado: () => void;
}) {
  const [tarjetas, setTarjetas] = useState<Tarjeta[]>([]);
  const [hoy, setHoy] = useState<HechoHoy[]>([]);
  const [enlaces, setEnlaces] = useState<{ telefono: string; nombre: string; texto: string }[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const datosRef = useRef<Datos | null>(null);
  const vistosRef = useRef(new Set<string>());
  const vivoRef = useRef(true);

  useEffect(() => {
    vivoRef.current = true;
    return () => {
      vivoRef.current = false;
    };
  }, []);

  const cambiar = useCallback((mensajeId: string, cambios: Partial<Tarjeta>) => {
    if (vivoRef.current) setTarjetas((ts) => ts.map((t) => (t.mensajeId === mensajeId ? { ...t, ...cambios } : t)));
  }, []);

  const quitarTarjeta = (mensajeId: string) => setTarjetas((ts) => ts.filter((t) => t.mensajeId !== mensajeId));

  const cargarDatos = useCallback(async (alumnoIds: string[]): Promise<Datos> => {
    const [turnos, niveles, ocio, intensivos, auto] = await Promise.all([
      cargarTurnosProximos(),
      cargarNiveles(alumnoIds),
      cargarOcio(),
      cargarDiasIntensivo(alumnoIds),
      datosRef.current ? datosRef.current.auto : leerAuto().catch(() => null),
    ]);
    // Se conservan los de las tarjetas que ya había.
    const otros = (datosRef.current?.intensivos || []).filter((x) => !alumnoIds.includes(x.alumno_id));
    const d = { turnos, ocio, intensivos: [...otros, ...intensivos], niveles: { ...datosRef.current?.niveles, ...niveles }, auto };
    datosRef.current = d;
    return d;
  }, []);

  const planDe = (hilo: WaHilo, lectura: LecturaWa, datos: Datos, elegido: Tarjeta['elegido']) =>
    prepararPlan({
      lectura,
      ninos: hilo.ninos,
      turnos: datos.turnos,
      ocio: datos.ocio,
      intensivos: datos.intensivos,
      niveles: datos.niveles,
      ahora: ahoraMadrid(),
      textos: { enfermo: datos.auto?.texto_enfermo, ausencia: datos.auto?.texto_ausencia },
      elegido,
    });

  /** Pone el plan en la tarjeta y, si hace falta, pide a Paco que redacte la respuesta. */
  const mostrarPlan = useCallback(
    async (mensajeId: string, mensaje: string, hilo: WaHilo, plan: PlanAprobar, extra: Partial<Tarjeta>) => {
      const pedir = plan.respuesta === null && mensaje.trim() !== '';
      cambiar(mensajeId, { ...extra, hilo, plan, estado: 'lista', texto: plan.respuesta ?? '', borrador: null, escribiendo: pedir });
      if (!pedir) return;
      const alumno = plan.cambios[0]?.alumno_id || (hilo.ninos.length === 1 ? hilo.ninos[0].id : null);
      const clave = `${mensajeId}|${alumno}|${plan.instruccion || ''}`;
      try {
        let r = borradores.get(clave);
        if (!r) {
          const d = await elegirOpcion({
            label: '',
            continuation: alumno
              ? { kind: 'padre_pick', alumno_id: alumno, mensaje, instruccion: plan.instruccion }
              : { kind: 'padre_sin_datos', mensaje, instruccion: plan.instruccion },
          });
          if (!d.texto) throw new Error('Paco no ha podido escribir la respuesta. Escríbela tú o abre el chat.');
          r = { texto: d.texto, borrador: d.borrador };
          borradores.set(clave, r);
        }
        const listo = r;
        // Si mientras tanto Jose ha escrito o ha elegido otro turno, no se le pisa.
        if (vivoRef.current) {
          setTarjetas((ts) =>
            ts.map((t) =>
              t.mensajeId === mensajeId && t.plan === plan
                ? { ...t, escribiendo: false, ...(t.texto.trim() ? {} : { texto: listo.texto, borrador: listo.borrador }) }
                : t
            )
          );
        }
      } catch (e) {
        if (vivoRef.current) {
          setTarjetas((ts) =>
            ts.map((t) => (t.mensajeId === mensajeId && t.plan === plan ? { ...t, escribiendo: false, aviso: mensajeDe(e, 'Paco no ha podido escribir la respuesta.') } : t))
          );
        }
      }
    },
    [cambiar]
  );

  const prepararChat = useCallback(
    async (chat: WaChat, datos: Datos) => {
      const id = chat.ultimo.id;
      try {
        const hilo = await cargarHilo(chat.telefono, { marcar: false });
        const ultimo = hilo.mensajes[hilo.mensajes.length - 1];
        if (!ultimo || ultimo.direccion === 'saliente' || ultimo.id !== id) {
          // Alguien ha contestado o la familia ha escrito más: se volverá a preparar.
          vistosRef.current.delete(claveChat(chat));
          if (vivoRef.current) quitarTarjeta(id);
          return;
        }
        const mensaje = mensajesSinContestar(hilo.mensajes);
        const conAdjunto = hilo.mensajes.slice(hilo.mensajes.map((m) => m.direccion).lastIndexOf('saliente') + 1).some((m) => m.tipo !== 'text' && !m.texto);
        let lectura = lecturas.get(id) || null;
        let aviso = conAdjunto ? 'Ha mandado un audio, una foto u otro archivo que Paco no puede leer: abre el chat.' : '';
        if (!lectura && mensaje.trim()) {
          try {
            lectura = await leerMensajeFamilia({ mensaje, enviado_at: ultimo.enviado_at, anteriores: conversacionAnterior(hilo) });
            if (lectura) lecturas.set(id, lectura);
            else aviso = 'Paco todavía no sabe leer cambios en el servidor: solo te deja escrita la respuesta.';
          } catch (e) {
            aviso = `${mensajeDe(e, 'No he podido leer el mensaje.')} Solo te dejo la respuesta.`;
          }
        }
        // «Gracias», «ok»: no hay nada que aprobar.
        if (lectura?.tipo === 'nada' && !conAdjunto) {
          if (vivoRef.current) quitarTarjeta(id);
          return;
        }
        // Con un audio o una foto por medio no se propone ningún cambio: podría decir otra cosa.
        const leida = lectura && !conAdjunto ? lectura : LECTURA_VACIA;
        await mostrarPlan(id, mensaje, hilo, planDe(hilo, leida, datos, {}), { mensaje, lectura: leida, aviso });
      } catch (e) {
        cambiar(id, { estado: 'lista', aviso: mensajeDe(e, 'No he podido preparar este mensaje.') });
      }
    },
    [cambiar, mostrarPlan]
  );

  // Prepara los chats nuevos (la bandeja refresca `chats` cada 30 segundos).
  useEffect(() => {
    // Mensaje contestado o sustituido por otro más nuevo: su tarjeta ya no vale.
    const vigentes = new Set(chatsParaAprobar(chats).map((c) => c.ultimo.id));
    setTarjetas((ts) => {
      const quedan = ts.filter((t) => vigentes.has(t.mensajeId) || ocupados.has(t.mensajeId) || t.mensajeId.startsWith(ENSAYO));
      return quedan.length === ts.length ? ts : quedan;
    });
    const nuevos = chatsParaAprobar(chats).filter((c) => !vistosRef.current.has(claveChat(c))).slice(0, MAX_CHATS);
    if (!nuevos.length) {
      if (!vistosRef.current.size) setCargando(false);
      return;
    }
    nuevos.forEach((c) => vistosRef.current.add(claveChat(c)));
    void (async () => {
      try {
        const [decisiones, datos] = await Promise.all([cargarDecisiones(), cargarDatos(nuevos.flatMap((c) => c.ninos.map((n) => n.id)))]);
        if (!vivoRef.current) return;
        setHoy(decisiones.hoy);
        const cola = nuevos.filter((c) => !decisiones.decididos.has(c.ultimo.id));
        setTarjetas((ts) => [
          ...ts,
          ...cola.map((c) => tarjetaNueva(c, nombreDe(c), c.ultimo.id, c.ultimo.texto || '', c.ultimo.enviado_at)),
        ]);
        setCargando(false);
        // De tres en tres, para no saturar a la IA.
        const pendientes = [...cola];
        await Promise.all(
          [0, 1, 2].map(async () => {
            for (let c = pendientes.shift(); c && vivoRef.current; c = pendientes.shift()) await prepararChat(c, datos);
          })
        );
      } catch (e) {
        nuevos.forEach((c) => vistosRef.current.delete(claveChat(c)));
        if (!vivoRef.current) return;
        setError(mensajeDe(e, 'No he podido preparar los mensajes.'));
        setCargando(false);
      }
    })();
  }, [chats, nombreDe, cargarDatos, prepararChat]);

  const ensayar = async (chat: WaChat, mensaje: string) => {
    const id = `${ENSAYO}${Date.now()}`;
    const ahora = new Date().toISOString();
    setTarjetas((ts) => [tarjetaNueva(chat, nombreDe(chat), id, mensaje, ahora), ...ts]);
    try {
      const [hilo, datos] = await Promise.all([cargarHilo(chat.telefono, { marcar: false }), cargarDatos(chat.ninos.map((n) => n.id))]);
      const lectura = (await leerMensajeFamilia({ mensaje, enviado_at: ahora, anteriores: '' })) || LECTURA_VACIA;
      await mostrarPlan(id, mensaje, hilo, planDe(hilo, lectura, datos, {}), { lectura });
    } catch (e) {
      cambiar(id, { estado: 'lista', aviso: mensajeDe(e, 'No he podido preparar este mensaje.') });
    }
  };

  const elegir = (t: Tarjeta, elegido: Tarjeta['elegido']) => {
    if (!t.hilo || !t.lectura || !datosRef.current) return;
    const nuevo = { ...t.elegido, ...elegido };
    void mostrarPlan(t.mensajeId, t.mensaje, t.hilo, planDe(t.hilo, t.lectura, datosRef.current, nuevo), { elegido: nuevo, aviso: '' });
  };

  const aprobar = async (t: Tarjeta, conCambio: boolean) => {
    const texto = t.texto.trim();
    if (!t.hilo || !t.lectura || !t.plan || !texto || ocupados.has(t.mensajeId)) return;
    ocupados.add(t.mensajeId);
    cambiar(t.mensajeId, { estado: 'trabajando', aviso: '' });
    const cambios = conCambio && !t.cambioHecho ? t.plan.cambios : [];
    let hecho = t.cambioHecho;
    try {
      // Si la familia ha escrito más o ya se le ha contestado, no se envía a ciegas.
      const hilo = await cargarHilo(t.telefono, { marcar: false });
      if (!t.mensajeId.startsWith(ENSAYO) && hilo.mensajes[hilo.mensajes.length - 1]?.id !== t.mensajeId) {
        throw new Error('Este chat tiene mensajes nuevos. No he hecho nada: ábrelo antes de contestar.');
      }
      if (cambios.length) {
        const datos = await cargarDatos(t.hilo.ninos.map((n) => n.id));
        const plan = planDe(t.hilo, t.lectura, datos, t.elegido);
        if (!mismosCambios(plan.cambios, cambios)) {
          await mostrarPlan(t.mensajeId, t.mensaje, hilo, plan, { aviso: 'Los grupos han cambiado mientras tanto. No he hecho nada: mira la propuesta nueva.' });
          return;
        }
        await aplicarCambios(cambios);
        hecho = true;
      }
      if (MODO_PRUEBA) {
        setHoy((hs) => [{ id: `${t.mensajeId}-${Date.now()}`, created_at: new Date().toISOString(), resumen: `PRUEBA · ${t.plan?.titulo} · no se ha cambiado ni enviado nada` }, ...hs]);
        quitarTarjeta(t.mensajeId);
        return;
      }
      const resumen = `${t.plan.titulo}${hecho ? ' · cambio hecho' : ''}`;
      if (hilo.ventana.abierta && hilo.configurado) {
        await enviarWhatsapp(t.telefono, texto);
        if (t.borrador) void guardarVersionFinal({ borrador: t.borrador, textoFinal: texto }).catch(() => undefined);
      } else {
        setEnlaces((es) => [...es, { telefono: t.telefono, nombre: t.nombre, texto }]);
      }
      await apuntarDecision({
        mensajeId: t.mensajeId,
        estado: 'ok',
        resumen: hilo.ventana.abierta && hilo.configurado ? `${resumen} · familia contestada` : `${resumen} · respuesta preparada para WhatsApp`,
        cambios: hecho ? t.plan.cambios : [],
      });
      quitarTarjeta(t.mensajeId);
      onContestado();
      setHoy((await cargarDecisiones().catch(() => null))?.hoy || []);
    } catch (e) {
      const detalle = mensajeDe(e, 'No se ha podido hacer.');
      const aviso = hecho ? `El cambio está hecho, pero la respuesta no ha salido: ${detalle}` : detalle;
      if (cambios.length) void apuntarDecision({ mensajeId: t.mensajeId, estado: 'error', resumen: t.plan.titulo, cambios, error: aviso });
      cambiar(t.mensajeId, { estado: 'lista', aviso, cambioHecho: hecho });
    } finally {
      ocupados.delete(t.mensajeId);
    }
  };

  const descartar = (t: Tarjeta) => {
    quitarTarjeta(t.mensajeId);
    void apuntarDecision({ mensajeId: t.mensajeId, estado: 'cancelada', resumen: `${t.plan?.titulo || 'Contestar a la familia'} · Jose dijo que no` });
  };

  return (
    <div className="wpa">
      <header className="wpa__cabecera">
        <button type="button" className="wpa__volver" onClick={onCerrar} aria-label="Volver a los chats">
          ←
        </button>
        <div>
          <h3>Para aprobar</h3>
          <span>Paco no cambia ni envía nada sin tu sí</span>
        </div>
      </header>
      <div className="wpa__cuerpo">
        {MODO_PRUEBA && <Ensayo chats={chats} nombreDe={nombreDe} onProbar={(c, m) => void ensayar(c, m)} />}
        {error && <p className="wpa__error" role="alert">{error}</p>}
        <h4>Esperan tu sí{tarjetas.length ? ` (${tarjetas.length})` : ''}</h4>
        {cargando && <p className="wpa__vacio">Paco está leyendo los mensajes…</p>}
        {!cargando && !error && !tarjetas.length && <p className="wpa__vacio">Nada pendiente de los últimos 3 días.</p>}
        {tarjetas.map((t) => {
          const { plan } = t;
          const conCambio = Boolean(plan?.cambios.length) && !t.cambioHecho;
          const ventana = Boolean(t.hilo?.ventana.abierta && t.hilo.configurado);
          const parado = t.estado === 'trabajando' || !t.texto.trim();
          return (
            <article key={t.mensajeId} className="wpa__tarjeta" aria-busy={t.estado !== 'lista'}>
              <p className="wpa__origen">
                {t.nombre} · {hace(t.enviadoAt)}
              </p>
              <h5>{plan?.titulo || 'Leyendo el mensaje…'}</h5>
              {t.mensaje && <blockquote>{t.mensaje}</blockquote>}
              {plan && plan.lineas.length > 0 && (
                <div className="wpa__hara">
                  <strong>{t.cambioHecho ? 'Ya hecho' : 'Qué hará'}</strong>
                  <ul>
                    {plan.lineas.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              )}
              {plan?.avisos.map((a) => (
                <p key={a} className="wpa__aviso">{a}</p>
              ))}
              {plan && !t.cambioHecho && plan.elegirNino.length > 0 && (
                <div className="wpa__chips">
                  {plan.elegirNino.map((n) => (
                    <button key={n.id} type="button" disabled={t.estado === 'trabajando'} onClick={() => elegir(t, { alumnoId: n.id })}>
                      {n.nombre.split(' ')[0].toLowerCase()}
                    </button>
                  ))}
                  <button type="button" disabled={t.estado === 'trabajando'} onClick={() => elegir(t, { alumnoId: TODOS })}>
                    Todos
                  </button>
                </div>
              )}
              {plan && !t.cambioHecho && plan.alternativas.length > 0 && (
                <div className="wpa__chips">
                  <span>{plan.cambios.length ? 'También cabe:' : 'Hay sitio:'}</span>
                  {plan.alternativas.map((a) => (
                    <button key={a.sesion_id} type="button" disabled={t.estado === 'trabajando'} onClick={() => elegir(t, { sesionId: a.sesion_id })}>
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
              {t.aviso && <p className="wpa__error" role="alert">{t.aviso}</p>}
              {t.estado !== 'preparando' && (
                <>
                  <label htmlFor={`wpa-${t.mensajeId}`}>{ventana ? 'Mensaje que saldrá' : 'Mensaje para WhatsApp'}</label>
                  <textarea
                    id={`wpa-${t.mensajeId}`}
                    rows={4}
                    value={t.texto}
                    disabled={t.estado === 'trabajando'}
                    placeholder={t.escribiendo ? 'Paco está escribiendo…' : 'Escribe la respuesta'}
                    onChange={(e) => cambiar(t.mensajeId, { texto: e.target.value })}
                  />
                  {t.hilo && !ventana && <p className="wpa__nota">Pasaron más de 24 h: al aprobar te dejo el enlace para enviarlo desde WhatsApp.</p>}
                  <button type="button" className="wpa__si" disabled={parado} onClick={() => void aprobar(t, true)}>
                    {t.estado === 'trabajando' ? 'Un momento…' : ventana ? (conCambio ? 'Aprobar y contestar' : 'Enviar esta respuesta') : conCambio ? 'Aprobar y preparar WhatsApp' : 'Preparar WhatsApp'}
                  </button>
                  <div className="wpa__otros">
                    {conCambio && (
                      <button type="button" disabled={parado} onClick={() => void aprobar(t, false)}>
                        Solo contestar
                      </button>
                    )}
                    <button type="button" disabled={t.estado === 'trabajando'} onClick={() => onVerChat(t.telefono)}>
                      Ver chat
                    </button>
                    <button type="button" disabled={t.estado === 'trabajando'} onClick={() => descartar(t)}>
                      No
                    </button>
                  </div>
                </>
              )}
            </article>
          );
        })}
        {enlaces.map((e) => (
          <a
            key={e.telefono}
            className="wpa__enlace"
            href={`https://wa.me/${e.telefono}?text=${encodeURIComponent(e.texto)}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => setEnlaces((es) => es.filter((x) => x !== e))}
          >
            Abrir WhatsApp de {e.nombre} con el texto escrito
          </a>
        ))}
        <h4>Paco ya lo ha hecho hoy</h4>
        {hoy.length === 0 ? (
          <p className="wpa__vacio">Todavía nada.</p>
        ) : (
          <ul className="wpa__hoy">
            {hoy.map((h) => (
              <li key={h.id}>
                <time>{horaDe(h.created_at)}</time> {h.resumen}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Solo en modo prueba: escribir un mensaje como si lo mandara una familia. */
function Ensayo({ chats, nombreDe, onProbar }: { chats: WaChat[]; nombreDe: (c: WaChat) => string; onProbar: (c: WaChat, mensaje: string) => void }) {
  const [telefono, setTelefono] = useState('');
  const [mensaje, setMensaje] = useState('');
  const familias = chats.filter((c) => c.tipo === 'familia' && c.ninos.length > 0);
  const chat = familias.find((c) => c.telefono === telefono);
  return (
    <section className="wpa__ensayo" aria-label="Modo prueba">
      <strong>Modo prueba</strong>
      <p>En esta pantalla, aprobar no cambia ni envía nada. Los demás apartados de la app sí son los de verdad.</p>
      <label htmlFor="wpa-ensayo-familia">Escribe como si fueras una familia</label>
      <select id="wpa-ensayo-familia" value={telefono} onChange={(e) => setTelefono(e.target.value)}>
        <option value="">Elige la familia</option>
        {familias.map((c) => (
          <option key={c.telefono} value={c.telefono}>{nombreDe(c)}</option>
        ))}
      </select>
      <textarea aria-label="Mensaje de prueba" rows={2} value={mensaje} placeholder="¿Podría venir el domingo en vez del sábado?" onChange={(e) => setMensaje(e.target.value)} />
      <button
        type="button"
        className="wpa__si"
        disabled={!chat || !mensaje.trim()}
        onClick={() => {
          if (chat) onProbar(chat, mensaje.trim());
          setMensaje('');
        }}
      >
        Ver qué haría Paco
      </button>
      <Examen />
    </section>
  );
}

const decimal = (n: number | null, d: number) => (n === null ? '–' : n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }));

/** Solo en modo prueba: los mismos mensajes reales leídos por varias IA. */
function Examen() {
  const [notas, setNotas] = useState<NotaExamen[]>([]);
  const [estado, setEstado] = useState<'parado' | 'en marcha' | 'hecho'>('parado');
  const [error, setError] = useState('');
  const empezar = async () => {
    setNotas([]);
    setError('');
    setEstado('en marcha');
    try {
      await hacerExamen((n) => setNotas((ns) => [...ns, n]));
      setEstado('hecho');
    } catch (e) {
      setError(mensajeDe(e, 'No he podido hacer el examen.'));
      setEstado('parado');
    }
  };
  return (
    <div className="wpa__examen">
      <button type="button" className="wpa__si" disabled={estado === 'en marcha'} onClick={() => void empezar()}>
        {estado === 'en marcha' ? 'Examinando…' : 'Comparar las IA con mensajes reales'}
      </button>
      {error && <p className="wpa__error" role="alert">{error}</p>}
      {notas.map((n) => (
        <details key={n.modelo}>
          <summary>
            <strong>{n.modelo}</strong>: {n.bien} de {n.total} bien, {n.corto} se queda corta, {n.mal} mal{n.error ? `, ${n.error} sin respuesta` : ''} · {decimal(n.ms_mediana === null ? null : n.ms_mediana / 1000, 1)} s · {decimal(n.dolares_por_mil, 2)} $ cada 1.000 mensajes
          </summary>
          <ul>
            {n.casos.filter((c) => c.nota !== 'bien').map((c) => (
              <li key={c.caso}>Mensaje {c.caso}: {c.nota}, {c.fallo}</li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
