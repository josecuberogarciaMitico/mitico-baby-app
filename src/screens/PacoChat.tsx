import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  comprobarAccesoPaco,
  continuarPaco,
  preguntarPaco,
  tokenSesionPacoActual,
  urlWhatsappTestNivel,
  type PacoAccion,
  type PacoChoice,
  type PacoContinuation,
} from '../lib/pacoClient';
import { ABRIR_CHAT_PACO, abrirPantallaPaco } from '../features/paco/pacoEventos';
import { PacoVoz } from './PacoVoz';
import './PacoChat.css';

type MensajePaco = {
  id: string;
  autor: 'paco' | 'usuario';
  texto: string;
  choices?: PacoChoice[];
  acciones?: PacoAccion[];
  // Respuesta redactada para una familia (se muestra aparte, con boton Copiar).
  borrador?: string;
  escribir?: boolean;
};

const ETAPAS_PENSANDO = [
  'Analizando la petici\u00f3n',
  'Consultando M\u00edtico',
  'Cruzando datos',
  'Preparando la respuesta',
];

// Efecto de escritura: el texto aparece de golpe en el servidor, pero se
// muestra letra a letra para que se sienta inmediato y m\u00e1s vivo.
function TextoEscrito({
  texto,
  animar,
  alAvanzar,
}: {
  texto: string;
  animar: boolean;
  alAvanzar?: () => void;
}) {
  const [largo, setLargo] = useState(animar ? 0 : texto.length);

  useEffect(() => {
    const reducido =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!animar || reducido) {
      setLargo(texto.length);
      return;
    }
    let actual = 0;
    const paso = Math.max(2, Math.ceil(texto.length / 70));
    const id = window.setInterval(() => {
      actual = Math.min(texto.length, actual + paso);
      setLargo(actual);
      alAvanzar?.();
      if (actual >= texto.length) window.clearInterval(id);
    }, 18);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, animar]);

  return <>{texto.slice(0, largo)}</>;
}

const ATAJOS_PACO = [
  'Dame un resumen operativo de hoy',
  '¿Qué reportes están pendientes esta semana?',
  '¿Qué grupos tengo mañana?',
  '¿Hay cambios de nivel que tenga que revisar?',
  '¿Es viable la semana que viene?',
];

function crearIdPaco() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// ---------------------------------------------------------------------------
// NOTA DE ESTA REVISIÓN (Claude, 29/09/2026)
// Añadido: voz. Habla con Paco con el micrófono y, si activas el altavoz,
// Paco te contesta hablando. Todo con las funciones de voz que ya trae el
// propio navegador (Web Speech API): no se contrata ningún servicio nuevo,
// así que no añade coste. Si el navegador del usuario no las soporta, los
// botones de voz simplemente no aparecen y todo lo demás sigue igual.
// ---------------------------------------------------------------------------

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function obtenerConstructorReconocimiento(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function soportaVozHablada() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

// Voz masculina de España para leer en alto (el navegador elige una por defecto que a veces es
// femenina o latina). Se prefiere una voz de hombre con acento de España; si el dispositivo no
// tiene ninguna, se deja la que él elija.
const NOMBRES_VOZ_HOMBRE = /\b(jorge|alvaro|álvaro|pablo|enrique|carlos|raul|raúl|diego|juan|miguel|antonio|andres|andrés|pedro)\b/i;
function elegirVozMasculinaEspana(): SpeechSynthesisVoice | null {
  try {
    const todas = window.speechSynthesis.getVoices();
    const espana = todas.filter((v) => /^es[-_]ES$/i.test(v.lang));
    const hombreEspana = espana.find((v) => NOMBRES_VOZ_HOMBRE.test(v.name) && !/mexic|argent|colomb|chile|us\b/i.test(v.name));
    return hombreEspana || espana[0] || null;
  } catch {
    return null;
  }
}

export function PacoChat() {
  const [autorizado, setAutorizado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [vozActiva, setVozActiva] = useState(false);
  const [llamadaActiva, setLlamadaActiva] = useState(false);
  const [etapa, setEtapa] = useState(0);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<MensajePaco[]>([
    {
      id: 'paco-bienvenida',
      autor: 'paco',
      texto: '¿Qué necesita, señor Cubero? Puedo consultar la app, preparar cambios y apuntar tareas. Nada se cambia sin que usted lo confirme.',
    },
  ]);

  const ultimoTokenComprobado = useRef('');
  const finalMensajesRef = useRef<HTMLDivElement | null>(null);
  const reconocimientoRef = useRef<SpeechRecognitionLike | null>(null);

  const ConstructorReconocimiento = obtenerConstructorReconocimiento();
  const soportaEscucha = !!ConstructorReconocimiento;
  const soportaHabla = soportaVozHablada();

  useEffect(() => {
    let cancelado = false;

    const comprobar = async () => {
      const tokenAntes = tokenSesionPacoActual();

      if (!tokenAntes) {
        ultimoTokenComprobado.current = '';
        if (!cancelado) {
          setAutorizado(false);
          setAbierto(false);
        }
        return;
      }

      if (tokenAntes === ultimoTokenComprobado.current) return;

      try {
        const estado = await comprobarAccesoPaco();
        if (cancelado) return;

        const tokenValidado = tokenSesionPacoActual() || tokenAntes;
        const accesoValido =
          estado?.ok === true &&
          estado?.access === 'coordinador_jefe' &&
          estado?.profile?.rol === 'coordinador_jefe';

        // Importante: el token solo se marca como comprobado DESPUÉS de
        // terminar la petición. En React.StrictMode el efecto inicial se
        // monta/limpia dos veces en desarrollo; marcarlo antes podía dejar
        // la segunda comprobación bloqueada y ocultar Paco tras un refresh.
        ultimoTokenComprobado.current = tokenValidado;
        setAutorizado(accesoValido);
        if (!accesoValido) setAbierto(false);
      } catch (error) {
        if (cancelado) return;

        const status = (error as Error & { status?: number })?.status;

        // Un 403 real se puede recordar para ese token. Un 401 o un fallo
        // temporal NO se cachean: la sesión puede renovarse unos instantes
        // después y Paco debe volver a comprobarla automáticamente.
        if (status === 403) {
          ultimoTokenComprobado.current = tokenSesionPacoActual() || tokenAntes;
        } else {
          ultimoTokenComprobado.current = '';
        }

        setAutorizado(false);
        setAbierto(false);
      }
    };

    void comprobar();

    const intervalo = window.setInterval(() => {
      void comprobar();
    }, 2500);

    const alVolver = () => {
      if (document.visibilityState === 'visible') void comprobar();
    };

    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);

    return () => {
      cancelado = true;
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
    };
  }, []);

  useEffect(() => {
    finalMensajesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensajes, cargando]);

  // Mientras Paco trabaja, va cambiando el mensaje de estado.
  useEffect(() => {
    if (!cargando) {
      setEtapa(0);
      return;
    }
    const id = window.setInterval(() => {
      setEtapa((actual) => Math.min(actual + 1, ETAPAS_PENSANDO.length - 1));
    }, 1400);
    return () => window.clearInterval(id);
  }, [cargando]);

  // Al cerrar el panel o desmontar: para el micrófono y calla a Paco.
  useEffect(() => {
    if (!abierto) {
      reconocimientoRef.current?.stop();
      if (soportaHabla) window.speechSynthesis.cancel();
      setLlamadaActiva(false);
    }
  }, [abierto, soportaHabla]);

  useEffect(() => {
    return () => {
      reconocimientoRef.current?.stop();
      if (soportaHabla) window.speechSynthesis.cancel();
    };
  }, [soportaHabla]);

  // La pantalla de Paco abre el chat, a veces con un botón ya pulsado.
  const continuarRef = useRef<(choice: PacoChoice) => void>(() => undefined);
  useEffect(() => {
    const abrir = (e: Event) => {
      setAbierto(true);
      const choice = (e as CustomEvent<PacoChoice | null>).detail;
      if (choice) continuarRef.current(choice);
    };
    window.addEventListener(ABRIR_CHAT_PACO, abrir);
    return () => window.removeEventListener(ABRIR_CHAT_PACO, abrir);
  }, []);

  if (!autorizado) return null;

  const añadirMensaje = (mensaje: MensajePaco) => {
    setMensajes((actuales) => [...actuales, mensaje]);
  };

  const hablar = (texto: string) => {
    if (!vozActiva || !soportaHabla || !texto) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(texto);
      utterance.lang = 'es-ES';
      utterance.rate = 1;
      const voz = elegirVozMasculinaEspana();
      if (voz) utterance.voice = voz;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Si falla la síntesis de voz, Paco simplemente se queda mudo esta vez;
      // el mensaje de texto ya se ha mostrado igualmente.
    }
  };

  const procesarRespuesta = (respuesta: {
    answer?: string;
    error?: string;
    choices?: PacoChoice[];
    secretary_changed?: boolean;
    alta_changed?: boolean;
    actions?: PacoAccion[];
    silent?: boolean;
    respuesta_familia?: { texto: string };
  }) => {
    if (respuesta.silent) {
      if (respuesta.alta_changed) {
        window.dispatchEvent(new CustomEvent('mitico:altas-updated'));
      }
      return;
    }

    if (respuesta.secretary_changed) {
      window.dispatchEvent(new CustomEvent('mitico:secretaria-updated'));
    }
    if (respuesta.alta_changed) {
      window.dispatchEvent(new CustomEvent('mitico:altas-updated'));
    }

    const textoRespuesta =
      respuesta.answer ||
      respuesta.error ||
      'No he podido preparar una respuesta.';

    añadirMensaje({
      id: crearIdPaco(),
      autor: 'paco',
      texto: textoRespuesta,
      choices: respuesta.choices || [],
      acciones: respuesta.actions || [],
      borrador: respuesta.respuesta_familia?.texto,
      escribir: true,
    });

    hablar(
      respuesta.respuesta_familia
        ? 'Ya tiene la respuesta para la familia en pantalla, señor Cubero.'
        : textoRespuesta
    );
  };

  const enviarTexto = async (mensajeForzado?: string) => {
    const mensaje = (mensajeForzado ?? texto).trim();
    if (!mensaje || cargando) return;

    setTexto('');
    añadirMensaje({
      id: crearIdPaco(),
      autor: 'usuario',
      texto: mensaje,
    });
    setCargando(true);

    try {
      procesarRespuesta(await preguntarPaco(mensaje));
    } catch (error) {
      const status = (error as Error & { status?: number })?.status;

      if (status === 401 || status === 403) {
        ultimoTokenComprobado.current = '';
        setAutorizado(false);
        setAbierto(false);
        return;
      }

      añadirMensaje({
        id: crearIdPaco(),
        autor: 'paco',
        texto:
          error instanceof Error && error.message !== 'NO_SESSION'
            ? error.message
            : 'No he podido conectar con Paco.',
      });
    } finally {
      setCargando(false);
    }
  };

  // Al pulsar "Abrir WhatsApp" el navegador abre WhatsApp (el usuario pulsa
  // Enviar alli). Igual que el boton de Altas / Test, el alta se marca como
  // enviada en ese momento.
  const marcarTestEnviado = (accion: PacoAccion) => {
    void continuarPaco({ kind: 'alta_mark_sent', id: accion.alta_id })
      .then((respuesta) => {
        if (respuesta?.answer) procesarRespuesta(respuesta);
        else if (respuesta?.alta_changed) {
          window.dispatchEvent(new CustomEvent('mitico:altas-updated'));
        }
      })
      .catch(() => undefined);
  };

  // Copia la respuesta para pegarla en WhatsApp. Si el navegador no deja usar
  // el portapapeles, se selecciona el texto para copiarlo a mano.
  const copiarBorrador = async (id: string, textoCopia: string) => {
    let copiado = false;
    try {
      await navigator.clipboard.writeText(textoCopia);
      copiado = true;
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = textoCopia;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        copiado = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        copiado = false;
      }
    }
    setCopiadoId(copiado ? id : null);
    if (copiado) window.setTimeout(() => setCopiadoId((x) => (x === id ? null : x)), 2500);
  };

  const enviarContinuacion = async (choice: PacoChoice) => {
    if (cargando) return;

    añadirMensaje({
      id: crearIdPaco(),
      autor: 'usuario',
      texto: choice.label,
    });
    setCargando(true);

    try {
      procesarRespuesta(
        await continuarPaco(choice.continuation as PacoContinuation)
      );
    } catch (error) {
      const status = (error as Error & { status?: number })?.status;

      if (status === 401 || status === 403) {
        ultimoTokenComprobado.current = '';
        setAutorizado(false);
        setAbierto(false);
        return;
      }

      añadirMensaje({
        id: crearIdPaco(),
        autor: 'paco',
        texto:
          error instanceof Error
            ? error.message
            : 'No he podido continuar la consulta.',
      });
    } finally {
      setCargando(false);
    }
  };

  continuarRef.current = (choice) => void enviarContinuacion(choice);

  const alternarEscucha = () => {
    if (!ConstructorReconocimiento) return;

    if (escuchando) {
      reconocimientoRef.current?.stop();
      return;
    }

    if (soportaHabla) window.speechSynthesis.cancel();

    const reconocimiento = new ConstructorReconocimiento();
    reconocimiento.lang = 'es-ES';
    reconocimiento.continuous = false;
    reconocimiento.interimResults = false;

    reconocimiento.onresult = (event: any) => {
      const dicho = String(event?.results?.[0]?.[0]?.transcript || '').trim();
      if (dicho) void enviarTexto(dicho);
    };
    reconocimiento.onerror = () => {
      setEscuchando(false);
    };
    reconocimiento.onend = () => {
      setEscuchando(false);
    };

    reconocimientoRef.current = reconocimiento;
    setEscuchando(true);
    reconocimiento.start();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void enviarTexto();
  };

  return (
    <>
      <button
        type="button"
        className="paco-fab"
        onClick={abrirPantallaPaco}
        aria-label="Abrir la pantalla de Paco"
      >
        <span className="paco-fab__icon" aria-hidden="true">
          P
        </span>
        <span className="paco-fab__label">Paco</span>
      </button>

      {abierto && (
        <section className="paco-panel" aria-label="Paco Mitiquín">
          <header className="paco-panel__header">
            <div className="paco-panel__titulo">
              <div className="paco-panel__textos">
                <strong>Pregunta a Paco</strong>
                <span>Puede consultar toda la app</span>
              </div>
            </div>
            <div className="paco-panel__acciones">
              <button
                type="button"
                className="paco-panel__voz paco-panel__llamar"
                onClick={() => {
                  reconocimientoRef.current?.stop();
                  if (soportaHabla) window.speechSynthesis.cancel();
                  setLlamadaActiva(true);
                }}
                aria-label="Llamar a Paco por voz"
                title="Hablar con Paco en tiempo real"
              >
                📞
              </button>
              {soportaHabla && (
                <button
                  type="button"
                  className={`paco-panel__voz${vozActiva ? ' paco-panel__voz--activa' : ''}`}
                  onClick={() => {
                    if (vozActiva) window.speechSynthesis.cancel();
                    setVozActiva((valor) => !valor);
                  }}
                  aria-pressed={vozActiva}
                  aria-label={
                    vozActiva
                      ? 'Desactivar que Paco hable en voz alta'
                      : 'Activar que Paco hable en voz alta'
                  }
                  title={vozActiva ? 'Paco habla: activado' : 'Paco habla: desactivado'}
                >
                  {vozActiva ? '🔊' : '🔇'}
                </button>
              )}
              <button
                type="button"
                className="paco-panel__close"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>
          </header>

          <div className="paco-atajos" aria-label="Consultas rápidas">
            {ATAJOS_PACO.map((atajo) => (
              <button
                key={atajo}
                type="button"
                disabled={cargando}
                onClick={() => void enviarTexto(atajo)}
              >
                {atajo}
              </button>
            ))}
          </div>

          <div className="paco-mensajes" aria-live="polite">
            {mensajes.map((mensaje) => (
              <article
                key={mensaje.id}
                className={`paco-mensaje paco-mensaje--${mensaje.autor}`}
              >
                <div className="paco-mensaje__burbuja">
                  <TextoEscrito
                    texto={mensaje.texto}
                    animar={mensaje.escribir === true}
                    alAvanzar={() =>
                      finalMensajesRef.current?.scrollIntoView({ block: 'end' })
                    }
                  />
                </div>

                {mensaje.borrador && (
                  <div className="paco-borrador">
                    <p className="paco-borrador__texto">{mensaje.borrador}</p>
                    <button
                      type="button"
                      className="paco-borrador__copiar"
                      onClick={() => void copiarBorrador(mensaje.id, mensaje.borrador || '')}
                    >
                      {copiadoId === mensaje.id ? 'Copiado' : 'Copiar respuesta'}
                    </button>
                  </div>
                )}

                {mensaje.choices && mensaje.choices.length > 0 && (
                  <div className="paco-mensaje__choices">
                    {mensaje.choices.map((choice) => (
                      <button
                        key={`${mensaje.id}-${choice.label}`}
                        type="button"
                        disabled={cargando}
                        onClick={() => void enviarContinuacion(choice)}
                      >
                        {choice.label}
                      </button>
                    ))}
                  </div>
                )}
                {mensaje.acciones && mensaje.acciones.length > 0 && (
                  <div className="paco-mensaje__choices">
                    {mensaje.acciones.map((accion) => (
                      <a
                        key={`${mensaje.id}-wa-${accion.alta_id}`}
                        className="paco-accion-wa"
                        href={urlWhatsappTestNivel(accion)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => marcarTestEnviado(accion)}
                      >
                        Abrir WhatsApp · {accion.nombre}
                      </a>
                    ))}
                  </div>
                )}
              </article>
            ))}

            {cargando && (
              <article className="paco-mensaje paco-mensaje--paco">
                <div className="paco-mensaje__burbuja paco-mensaje__pensando">
                  <span className="paco-escaner" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{ETAPAS_PENSANDO[etapa]}</span>
                </div>
              </article>
            )}

            <div ref={finalMensajesRef} />
          </div>

          <form className="paco-composer" onSubmit={onSubmit}>
            {soportaEscucha && (
              <button
                type="button"
                className={`paco-composer__mic${escuchando ? ' paco-composer__mic--activo' : ''}`}
                onClick={alternarEscucha}
                disabled={cargando}
                aria-pressed={escuchando}
                aria-label={escuchando ? 'Dejar de escuchar' : 'Hablarle a Paco'}
                title={escuchando ? 'Escuchando… toca para parar' : 'Hablarle a Paco'}
              >
                {escuchando ? '⏺️' : '🎤'}
              </button>
            )}
            <textarea
              value={texto}
              onChange={(event) => setTexto(event.target.value)}
              placeholder={escuchando ? 'Escuchando…' : 'Escribe a Paco…'}
              rows={2}
              maxLength={3000}
              disabled={cargando}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void enviarTexto();
                }
              }}
            />
            <button
              type="submit"
              disabled={cargando || !texto.trim()}
              aria-label="Enviar a Paco"
            >
              Enviar
            </button>
          </form>

          {llamadaActiva && (
            <PacoVoz
              onCerrar={() => setLlamadaActiva(false)}
              onTurno={(autor, textoTurno) =>
                añadirMensaje({
                  id: crearIdPaco(),
                  autor,
                  texto: textoTurno,
                })
              }
            />
          )}
        </section>
      )}
    </>
  );
}
