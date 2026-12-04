import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ajustarChat,
  cargarChats,
  cargarHilo,
  enviarWhatsapp,
  mensajesSinContestar,
  telefonoBonito,
  type WaAjustesChat,
  type WaChat,
  type WaHilo,
  type WaMensaje,
  type WaNino,
  type WaTipoChat,
} from '../lib/whatsappBandejaClient';
import {
  elegirOpcion,
  guardarVersionFinal,
  pedirCambio,
  redactarMensaje,
  type RespBorrador,
  type RespOpcion,
  type RespRedaccion,
} from '../lib/respuestasClient';
import { WhatsAppPaco, type WaPacoVista } from './WhatsAppPaco';
import { WhatsAppAuto } from './WhatsAppAuto';
import { nombreBonito } from '../features/pacoAcciones/pacoAccionesLogic';
import './WhatsAppBandeja.css';

// 04/12/2026 (Jose): bandeja de WhatsApp del club, con aspecto de WhatsApp.
// Los mensajes entran solos (YCloud → mitico-whatsapp-webhook). Jose abre un chat,
// pulsa ✨ Paco, Paco redacta con los datos del niño (mitico-paco-padres, igual que
// en «Respuestas»), Jose revisa y pulsa enviar. Nada se envía solo.

type Filtro = 'todos' | WaTipoChat | 'pendientes' | 'archivados';

const FILTROS: { id: Filtro; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'familia', label: 'Familias' },
  { id: 'entrenador', label: 'Entrenadores' },
  { id: 'otro', label: 'Otros' },
  { id: 'pendientes', label: 'Sin contestar' },
  { id: 'archivados', label: 'Archivados' },
];

const TIPO_LABEL: Record<WaTipoChat, string> = { familia: 'Familia', entrenador: 'Entrenador', otro: 'Otro' };

const CAMBIOS_RAPIDOS = ['Más corto', 'Más cercano', 'Más formal', 'Dile que sí', 'Dile que no'];

function fecha(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function horaMensaje(iso: string) {
  const d = fecha(iso);
  return d ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
}

function horaLista(iso: string) {
  const d = fecha(iso);
  if (!d) return '';
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return horaMensaje(iso);
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  if (hoy.getTime() - d.getTime() < 6 * 24 * 3600 * 1000) return d.toLocaleDateString('es-ES', { weekday: 'long' });
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function etiquetaDia(iso: string) {
  const d = fecha(iso);
  if (!d) return '';
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return 'Hoy';
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Las fichas guardan los nombres en mayúsculas («JIMENA CUBERO»): aquí se ven «Jimena Cubero».
function nombresNinos(ninos: WaNino[]) {
  return ninos.map((n) => nombreBonito(n.nombre).split(' ')[0]).join(' y ');
}

// «BABY_INTENSIVOS» → «Baby intensivos».
function seccionBonita(seccion: string) {
  const t = seccion.replace(/_/g, ' ').trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Nombre del chat: el que Jose le ha puesto («Mamá de Lucas»); si no, el entrenador;
// si es familia, «Familia de Lucas». Las fichas no dicen si escribe la madre o el
// padre, así que eso se elige con un toque en el menú ⋮ y queda guardado.
function nombreChat(c: { tipo?: WaTipoChat; entrenador?: string | null; telefono: string; nombre_perfil?: string | null; nombre_guardado?: string | null; ninos: WaNino[] }) {
  if (c.nombre_guardado) return c.nombre_guardado;
  if (c.tipo === 'entrenador' && c.entrenador) return nombreBonito(c.entrenador);
  if (c.ninos.length) return `Familia de ${nombresNinos(c.ninos)}`;
  return c.nombre_perfil || telefonoBonito(c.telefono);
}

function iniciales(nombre: string) {
  const limpio = nombre.replace(/^Familia de /, '').replace(/[^\p{L}\s]/gu, ' ').trim();
  if (!limpio) return '#';
  const partes = limpio.split(/\s+/).filter((p) => p.length > 1 && p.toLowerCase() !== 'y');
  return ((partes[0]?.[0] || '') + (partes[1]?.[0] || '')).toUpperCase() || limpio[0].toUpperCase();
}

// ---- Numerito del menú lateral («Bandeja WhatsApp 3») ----
const EVENTO_SIN_LEER = 'mitico-whatsapp-sin-leer';

function contarSinLeer(lista: WaChat[]) {
  return lista.filter((c) => !c.archivado && (c.sin_leer > 0 || c.no_leido)).length;
}

function avisarSinLeer(lista: WaChat[]) {
  window.dispatchEvent(new CustomEvent(EVENTO_SIN_LEER, { detail: contarSinLeer(lista) }));
}

/** Chats con mensajes sin leer, para el menú lateral. Se actualiza cada minuto y al leer en la bandeja. */
export function WhatsAppSinLeerBadge() {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let vivo = true;
    const cargar = async () => {
      try {
        const r = await cargarChats();
        if (vivo) setTotal(contarSinLeer(r.chats));
      } catch {
        // Sin conexión o sin permiso: no se muestra número.
      }
    };
    const alAvisar = (e: Event) => setTotal(Number((e as CustomEvent).detail) || 0);
    void cargar();
    const t = window.setInterval(() => void cargar(), 60000);
    window.addEventListener(EVENTO_SIN_LEER, alAvisar);
    return () => {
      vivo = false;
      window.clearInterval(t);
      window.removeEventListener(EVENTO_SIN_LEER, alAvisar);
    };
  }, []);
  if (total <= 0) return null;
  return (
    <span className="wa-nav-badge" aria-label={`${total} chat${total === 1 ? '' : 's'} sin leer`}>
      {total}
    </span>
  );
}

function enlaceWhatsapp(telefono: string, texto: string) {
  return `https://wa.me/${telefono}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}

function Ticks({ m }: { m: WaMensaje }) {
  if (m.direccion !== 'saliente') return null;
  if (m.estado === 'failed') return <span className="wa-tick wa-tick--error" title="No enviado">!</span>;
  if (m.estado === 'read') return <span className="wa-tick wa-tick--leido" title="Leído">✓✓</span>;
  if (m.estado === 'delivered') return <span className="wa-tick" title="Entregado">✓✓</span>;
  return <span className="wa-tick" title="Enviado">✓</span>;
}

function Avatar({ nombre, tipo, grande }: { nombre: string; tipo: WaTipoChat; grande?: boolean }) {
  return <span className={`wa-avatar wa-avatar--${tipo}${grande ? ' wa-avatar--grande' : ''}`} aria-hidden="true">{iniciales(nombre)}</span>;
}

function IconoEnviar() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12.5 2-12.5 2z" />
    </svg>
  );
}

function IconoMenu() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="5" r="1.9" fill="currentColor" />
      <circle cx="12" cy="12" r="1.9" fill="currentColor" />
      <circle cx="12" cy="19" r="1.9" fill="currentColor" />
    </svg>
  );
}

function IconoBuscar() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  );
}

function IconoTelefono() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  );
}

/** Menú desplegable sencillo (⋮) que se cierra al pulsar fuera. */
function Menu({ items, etiqueta, claro }: { items: { label: string; onClick: () => void; peligro?: boolean }[]; etiqueta: string; claro?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('pointerdown', fuera, true);
    return () => document.removeEventListener('pointerdown', fuera, true);
  }, [abierto]);
  if (!items.length) return null;
  return (
    <div className="wa-menu" ref={ref}>
      <button type="button" className={`wa-icono${claro ? ' wa-icono--claro' : ''}`} aria-label={etiqueta} aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <IconoMenu />
      </button>
      {abierto && (
        <div className="wa-menu__lista" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={it.peligro ? 'wa-menu__peligro' : ''}
              onClick={() => {
                setAbierto(false);
                it.onClick();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Las capas que ocupan toda la pantalla (chat en el móvil, ventanas) se pintan
// directamente en <body>: la app anima las <section> con transform y eso hacía
// que un position:fixed quedara encerrado (y sin altura) dentro de la pantalla.
function enCapa(activa: boolean, contenido: ReactNode) {
  if (!activa || typeof document === 'undefined') return contenido;
  return createPortal(<div className="wa-capa">{contenido}</div>, document.body);
}

// Lo último que han escrito sin contestar (o, si ya se contestó, su último mensaje).
function preguntaDe(h: WaHilo) {
  return mensajesSinContestar(h.mensajes) || h.mensajes.filter((m) => m.direccion === 'entrante').slice(-1)[0]?.texto || '';
}

/** Id del último mensaje recibido: si cambia, el borrador preparado ya no vale. */
function claveBorrador(h: Pick<WaHilo, 'mensajes'>) {
  return h.mensajes.filter((m) => m.direccion === 'entrante').slice(-1)[0]?.id || '';
}

/** Pide a Paco la respuesta para un chat. null si no hay nada a lo que responder. */
async function redactarPara(h: WaHilo, nino?: WaNino | null): Promise<RespRedaccion | null> {
  const mensaje = preguntaDe(h);
  if (!mensaje) return null;
  // Si el teléfono es de un solo niño, Paco usa sus datos sin preguntar.
  const elegido = nino !== undefined ? nino : h.ninos.length === 1 ? h.ninos[0] : null;
  if (elegido) {
    return elegirOpcion({ label: elegido.nombre, continuation: { kind: 'padre_pick', alumno_id: elegido.id, mensaje, instruccion: null } });
  }
  if (nino === null || h.ninos.length === 0) {
    return redactarMensaje({ texto: mensaje, modo: 'respuesta', destino: h.tipo === 'entrenador' && !h.ninos.length ? 'entrenadores' : 'familias' });
  }
  // Hermanos con el mismo teléfono: que Jose elija.
  return { texto: null, mensajePaco: '¿De qué niño habla la familia?', borrador: null, opciones: [], aprender: [] };
}

export function WhatsAppBandeja() {
  const [chats, setChats] = useState<WaChat[]>([]);
  const [configurado, setConfigurado] = useState(true);
  const [conAjustes, setConAjustes] = useState(false);
  const [cargandoChats, setCargandoChats] = useState(true);
  const [errorChats, setErrorChats] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [ayuda, setAyuda] = useState(false);
  const [verAuto, setVerAuto] = useState(false);
  const [renombrar, setRenombrar] = useState<{ telefono: string; nombre: string } | null>(null);
  // Herramientas que antes estaban en Paco → Respuestas (avisos desde notas, pegar mensaje, lo aprendido).
  const [panelPaco, setPanelPaco] = useState<WaPacoVista | null>(null);
  const [hilo, setHilo] = useState<WaHilo | null>(null);
  const [cargandoHilo, setCargandoHilo] = useState(false);
  const [errorHilo, setErrorHilo] = useState('');
  const [esMovil, setEsMovil] = useState(() => typeof window !== 'undefined' && window.innerWidth < 900);

  // Borrador
  const [redaccion, setRedaccion] = useState<RespRedaccion | null>(null);
  const [borrador, setBorrador] = useState<RespBorrador | null>(null);
  const [texto, setTexto] = useState('');
  const [peticion, setPeticion] = useState('');
  const [redactando, setRedactando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');
  const finRef = useRef<HTMLDivElement | null>(null);
  // Chat abierto ahora mismo (para no poner un borrador en el chat equivocado).
  const chatAbiertoRef = useRef<string | null>(null);
  // Borradores que Paco deja preparados por detrás: teléfono → último mensaje recibido + propuesta.
  const borradoresRef = useRef(new Map<string, { clave: string; r: RespRedaccion }>());
  const preparandoRef = useRef(false);
  const [listos, setListos] = useState<Set<string>>(new Set());
  const textoRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const f = () => setEsMovil(window.innerWidth < 900);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  const refrescarChats = useCallback(async () => {
    try {
      const r = await cargarChats();
      setChats(r.chats);
      avisarSinLeer(r.chats);
      setConfigurado(r.configurado);
      setConAjustes(r.ajustes);
      setErrorChats('');
    } catch (e) {
      setErrorChats(e instanceof Error ? e.message : 'No he podido cargar los chats.');
    } finally {
      setCargandoChats(false);
    }
  }, []);

  const refrescarHilo = useCallback(async (telefono: string) => {
    try {
      const h = await cargarHilo(telefono);
      setHilo((prev) => (prev && prev.telefono !== telefono ? prev : h));
      setErrorHilo('');
    } catch (e) {
      setErrorHilo(e instanceof Error ? e.message : 'No he podido cargar el chat.');
    }
  }, []);

  useEffect(() => {
    void refrescarChats();
    const t = window.setInterval(() => void refrescarChats(), 30000);
    return () => window.clearInterval(t);
  }, [refrescarChats]);

  useEffect(() => {
    if (!seleccionado) return;
    const t = window.setInterval(() => void refrescarHilo(seleccionado), 20000);
    return () => window.clearInterval(t);
  }, [seleccionado, refrescarHilo]);

  useEffect(() => {
    finRef.current?.scrollIntoView({ block: 'end' });
  }, [hilo?.mensajes.length, seleccionado]);

  // La caja de texto crece con el contenido, como en WhatsApp.
  useEffect(() => {
    const el = textoRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [texto]);

  // En el móvil, con un chat abierto, que la página de detrás no se desplace.
  useEffect(() => {
    if (!esMovil || !seleccionado) return;
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previo;
    };
  }, [esMovil, seleccionado]);

  // En cuanto entra un mensaje sin contestar, Paco prepara la respuesta por detrás
  // (de uno en uno). Nada se envía: al abrir el chat, el borrador ya está escrito.
  useEffect(() => {
    if (preparandoRef.current) return;
    const pendientes = chats.filter(
      (c) => c.pendiente && !c.archivado && c.ultimo.direccion === 'entrante' && borradoresRef.current.get(c.telefono)?.clave !== c.ultimo.id,
    );
    if (!pendientes.length) return;
    preparandoRef.current = true;
    void (async () => {
      for (const c of pendientes.slice(0, 5)) {
        try {
          const h = await cargarHilo(c.telefono, { marcar: false });
          const clave = claveBorrador(h);
          if (!clave || borradoresRef.current.get(c.telefono)?.clave === clave) continue;
          const r = await redactarPara(h);
          if (!r) continue;
          borradoresRef.current.set(c.telefono, { clave, r });
          setListos((prev) => new Set(prev).add(c.telefono));
          // Si Jose tiene ese chat abierto y aún no ha empezado a escribir, se lo pone.
          if (chatAbiertoRef.current === c.telefono) setRedaccion((actual) => actual ?? (aplicar(r), r));
        } catch {
          // Sin cuota de Gemini o sin red: lo intentará en la siguiente vuelta.
          borradoresRef.current.set(c.telefono, { clave: c.ultimo.id, r: { texto: null, mensajePaco: '', borrador: null, opciones: [], aprender: [] } });
        }
      }
      preparandoRef.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats]);

  const limpiarBorrador = () => {
    setRedaccion(null);
    setBorrador(null);
    setTexto('');
    setPeticion('');
    setAviso('');
  };

  const abrir = async (telefono: string) => {
    setSeleccionado(telefono);
    chatAbiertoRef.current = telefono;
    setHilo(null);
    limpiarBorrador();
    setErrorHilo('');
    setCargandoHilo(true);
    try {
      const h = await cargarHilo(telefono);
      setHilo(h);
      // Si quedó algo sin contestar, el borrador de Paco aparece ya escrito.
      const pendiente = h.mensajes[h.mensajes.length - 1]?.direccion === 'entrante';
      const guardado = borradoresRef.current.get(telefono);
      if (pendiente && guardado && guardado.clave === claveBorrador(h) && (guardado.r.texto || guardado.r.opciones.length || guardado.r.mensajePaco)) {
        aplicar(guardado.r);
      } else if (pendiente) {
        setRedactando(true);
        void redactarPara(h)
          .then((r) => {
            if (!r) return;
            borradoresRef.current.set(telefono, { clave: claveBorrador(h), r });
            if (chatAbiertoRef.current === telefono) aplicar(r);
          })
          .catch((e) => {
            if (chatAbiertoRef.current === telefono) setAviso(e instanceof Error ? e.message : 'Paco no ha podido redactar ahora mismo.');
          })
          .finally(() => setRedactando(false));
      }
      // Al abrirlo queda leído.
      setChats((cs) => {
        const nuevos = cs.map((c) => (c.telefono === telefono ? { ...c, sin_leer: 0, no_leido: false } : c));
        avisarSinLeer(nuevos);
        return nuevos;
      });
    } catch (e) {
      setErrorHilo(e instanceof Error ? e.message : 'No he podido cargar el chat.');
    } finally {
      setCargandoHilo(false);
    }
  };

  const cerrarChat = () => {
    setSeleccionado(null);
    chatAbiertoRef.current = null;
    setHilo(null);
    limpiarBorrador();
  };

  const ajustar = async (telefono: string, cambios: WaAjustesChat, cerrar = false) => {
    // Se ve el cambio al momento; si el servidor falla, se recarga la lista.
    setChats((cs) =>
      cs.map((c) =>
        c.telefono === telefono
          ? {
              ...c,
              ...(cambios.tipo !== undefined ? { tipo: cambios.tipo ?? c.tipo_auto ?? c.tipo, tipo_manual: cambios.tipo } : {}),
              ...(cambios.fijado !== undefined ? { fijado: cambios.fijado } : {}),
              ...(cambios.archivado !== undefined ? { archivado: cambios.archivado } : {}),
              ...(cambios.no_leido !== undefined ? { no_leido: cambios.no_leido } : {}),
              ...(cambios.nombre !== undefined ? { nombre_guardado: cambios.nombre?.trim() || null } : {}),
            }
          : c,
      ),
    );
    if (cambios.tipo !== undefined && hilo?.telefono === telefono) {
      setHilo((h) => (h ? { ...h, tipo: cambios.tipo ?? h.tipo } : h));
    }
    if (cambios.nombre !== undefined && hilo?.telefono === telefono) {
      setHilo((h) => (h ? { ...h, nombre_guardado: cambios.nombre?.trim() || null } : h));
    }
    if (cerrar && seleccionado === telefono) cerrarChat();
    try {
      await ajustarChat(telefono, cambios);
    } catch (e) {
      setErrorChats(e instanceof Error ? e.message : 'No se ha podido guardar el cambio.');
    } finally {
      void refrescarChats();
      if (!cerrar && seleccionado === telefono) void refrescarHilo(telefono);
    }
  };

  const aplicar = (r: RespRedaccion) => {
    setRedaccion(r);
    if (r.borrador) setBorrador(r.borrador);
    if (r.texto) setTexto(r.texto);
  };

  const sinContestar = useMemo(() => (hilo ? mensajesSinContestar(hilo.mensajes) : ''), [hilo]);

  const responder = async (nino?: WaNino | null) => {
    if (!hilo) return;
    const telefono = hilo.telefono;
    setRedactando(true);
    setAviso('');
    try {
      const r = await redactarPara(hilo, nino);
      if (!r) {
        setAviso('No hay ningún mensaje suyo al que responder.');
        return;
      }
      // Si Jose ya ha cambiado de chat, no se le pone este borrador al otro.
      if (chatAbiertoRef.current === telefono) aplicar(r);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Paco no ha podido redactar ahora mismo.');
    } finally {
      setRedactando(false);
    }
  };

  const elegir = async (opcion: RespOpcion) => {
    setRedactando(true);
    try {
      aplicar(await elegirOpcion(opcion));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Paco no ha podido redactar.');
    } finally {
      setRedactando(false);
    }
  };

  const cambiar = async (pedido?: string) => {
    const que = (pedido ?? peticion).trim();
    if (!borrador || !que) return;
    setRedactando(true);
    setAviso('');
    try {
      aplicar(await pedirCambio({ ...borrador, respuesta: texto || borrador.respuesta }, que));
      setPeticion('');
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Paco no ha podido cambiarlo ahora mismo.');
    } finally {
      setRedactando(false);
    }
  };

  const enviar = async () => {
    if (!hilo || !texto.trim() || enviando) return;
    setEnviando(true);
    setAviso('');
    try {
      const enviado = await enviarWhatsapp(hilo.telefono, texto.trim());
      // Paco aprende de lo que Jose ha enviado (igual que «Está bien» en Respuestas).
      if (borrador) void guardarVersionFinal({ borrador, textoFinal: texto.trim() }).catch(() => undefined);
      setHilo((h) => (h ? { ...h, mensajes: [...h.mensajes, enviado] } : h));
      borradoresRef.current.delete(hilo.telefono);
      setListos((prev) => {
        const n = new Set(prev);
        n.delete(hilo.telefono);
        return n;
      });
      limpiarBorrador();
      void refrescarChats();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se ha enviado.');
    } finally {
      setEnviando(false);
    }
  };

  const chatActual = chats.find((c) => c.telefono === seleccionado) || null;

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const qDigitos = q.replace(/\D/g, '');
    return chats
      .filter((c) => {
        if (filtro === 'archivados') return Boolean(c.archivado);
        if (c.archivado) return false;
        if (filtro === 'pendientes') return c.pendiente;
        if (filtro !== 'todos') return c.tipo === filtro;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        const campos = [nombreChat(c), c.nombre_perfil || '', c.entrenador || '', c.ultimo.texto || '', ...c.ninos.map((n) => n.nombre)].join(' ').toLowerCase();
        return campos.includes(q) || (qDigitos.length >= 3 && c.telefono.includes(qDigitos));
      })
      .sort((a, b) => Number(Boolean(b.fijado)) - Number(Boolean(a.fijado)));
  }, [chats, filtro, busqueda]);

  const contador = (f: Filtro) => {
    const activos = chats.filter((c) => !c.archivado);
    if (f === 'archivados') return 0;
    if (f === 'pendientes') return activos.filter((c) => c.pendiente).length;
    return activos.filter((c) => (f === 'todos' || c.tipo === f) && (c.sin_leer > 0 || c.no_leido)).length;
  };

  const filtrosVisibles = FILTROS.filter((f) => f.id !== 'archivados' || chats.some((c) => c.archivado));

  // Paco redacta en cualquier chat: con los datos del niño si el teléfono está en
  // alguna ficha (aunque también sea de un entrenador) y, si no, sin datos de niño.
  const tipoActual: WaTipoChat = hilo?.tipo || chatActual?.tipo || 'otro';
  const conPaco = true;
  const nombreActual = chatActual ? nombreChat(chatActual) : hilo ? nombreChat(hilo) : telefonoBonito(seleccionado || '');
  const ventanaAbierta = Boolean(hilo?.ventana.abierta);
  const puedeEnviar = ventanaAbierta && configurado;

  const opcionesNino: { label: string; accion: () => void }[] =
    redaccion && !redaccion.texto && !texto && hilo
      ? redaccion.opciones.length
        ? redaccion.opciones.map((o) => ({ label: o.label, accion: () => void elegir(o) }))
        : [
            ...hilo.ninos.map((n) => ({ label: nombreBonito(n.nombre), accion: () => void responder(n) })),
            { label: 'Sin datos del niño', accion: () => void responder(null) },
          ]
      : [];

  const menuChat = (c: WaChat | null): { label: string; onClick: () => void; peligro?: boolean }[] => {
    if (!c || !conAjustes) return [];
    const items: { label: string; onClick: () => void; peligro?: boolean }[] = [];
    (['familia', 'entrenador', 'otro'] as WaTipoChat[])
      .filter((t) => t !== c.tipo)
      .forEach((t) => items.push({ label: `Mover a ${t === 'familia' ? 'Familias' : t === 'entrenador' ? 'Entrenadores' : 'Otros'}`, onClick: () => void ajustar(c.telefono, { tipo: t }) }));
    if (c.ninos.length) {
      const peques = nombresNinos(c.ninos);
      for (const quien of ['Mamá', 'Papá']) {
        const nombre = `${quien} de ${peques}`;
        if (c.nombre_guardado !== nombre) items.push({ label: `Es ${quien.toLowerCase()} de ${peques}`, onClick: () => void ajustar(c.telefono, { nombre }) });
      }
    }
    items.push({ label: c.nombre_guardado ? 'Cambiar nombre' : 'Otro nombre…', onClick: () => setRenombrar({ telefono: c.telefono, nombre: c.nombre_guardado || nombreChat(c) }) });
    if (c.tipo_manual) items.push({ label: 'Devolver a su pestaña automática', onClick: () => void ajustar(c.telefono, { tipo: null }) });
    items.push({ label: c.fijado ? 'Desfijar' : 'Fijar arriba', onClick: () => void ajustar(c.telefono, { fijado: !c.fijado }) });
    items.push({ label: 'Marcar como no leído', onClick: () => void ajustar(c.telefono, { no_leido: true }, true) });
    items.push({ label: c.archivado ? 'Sacar de archivados' : 'Archivar', onClick: () => void ajustar(c.telefono, { archivado: !c.archivado }, !c.archivado) });
    return items;
  };

  const menuGeneral = [
    { label: '✨ Lo que sabe Paco', onClick: () => setPanelPaco('aprendido') },
    { label: 'Aviso a un grupo desde notas', onClick: () => setPanelPaco('notas') },
    { label: '⚡ Respuestas automáticas', onClick: () => setVerAuto(true) },
    { label: 'Actualizar', onClick: () => void refrescarChats() },
    { label: 'Cómo funciona', onClick: () => setAyuda(true) },
  ];

  // Mensajes con separadores de día.
  const bloques = useMemo(() => {
    const out: ({ dia: string } | { m: WaMensaje })[] = [];
    let ultimoDia = '';
    for (const m of hilo?.mensajes || []) {
      const dia = fecha(m.enviado_at)?.toDateString() || '';
      if (dia !== ultimoDia) {
        out.push({ dia: etiquetaDia(m.enviado_at) });
        ultimoDia = dia;
      }
      out.push({ m });
    }
    return out;
  }, [hilo?.mensajes]);

  const verLista = !esMovil || !seleccionado;
  const verHilo = !esMovil || Boolean(seleccionado);

  return (
    <section className={`wa-app${esMovil ? ' wa-app--movil' : ''}`}>
      {verLista && (
        <aside className="wa-lista">
          <header className="wa-lista__cabecera">
            <div>
              <h2>WhatsApp</h2>
              <span>647 02 76 92 · nada se envía solo</span>
            </div>
            <Menu items={menuGeneral} etiqueta="Más opciones" claro />
          </header>
          <div className="wa-buscar">
            <IconoBuscar />
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar nombre, niño, teléfono o mensaje" aria-label="Buscar chats" />
            {busqueda && (
              <button type="button" onClick={() => setBusqueda('')} aria-label="Borrar búsqueda">
                ×
              </button>
            )}
          </div>
          <nav className="wa-filtros" aria-label="Filtrar chats">
            {filtrosVisibles.map((f) => {
              const n = contador(f.id);
              return (
                <button key={f.id} type="button" className={filtro === f.id ? 'activo' : ''} onClick={() => setFiltro(f.id)}>
                  {f.label}
                  {n > 0 && <em>{n}</em>}
                </button>
              );
            })}
          </nav>
          {!configurado && <p className="wa-aviso">Falta terminar de conectar el envío en el servidor. Puedes leer, pero aún no enviar desde aquí.</p>}
          <div className="wa-lista__chats">
            {cargandoChats && <p className="wa-vacio">Cargando chats…</p>}
            {errorChats && <p className="wa-vacio wa-vacio--error">{errorChats}</p>}
            {!cargandoChats && !errorChats && visibles.length === 0 && (
              <p className="wa-vacio">{busqueda ? 'Ningún chat coincide con la búsqueda.' : 'No hay chats aquí.'}</p>
            )}
            {visibles.map((c) => {
              const nombre = nombreChat(c);
              const noLeidos = c.sin_leer > 0 || c.no_leido;
              return (
                <button key={c.telefono} type="button" className={`wa-item${c.telefono === seleccionado ? ' activo' : ''}`} onClick={() => void abrir(c.telefono)}>
                  <Avatar nombre={nombre} tipo={c.tipo} />
                  <span className="wa-item__cuerpo">
                    <span className="wa-item__fila">
                      <strong>{nombre}</strong>
                      <small className={noLeidos ? 'verde' : ''}>{horaLista(c.ultimo.enviado_at)}</small>
                    </span>
                    <span className="wa-item__fila">
                      <span className="wa-item__previa">
                        {c.ultimo.direccion === 'saliente' && <Ticks m={c.ultimo} />}
                        {c.ultimo.texto || (c.ultimo.tipo !== 'text' ? `[${c.ultimo.tipo}]` : '')}
                      </span>
                      <span className="wa-item__marcas">
                        {c.fijado && <span title="Fijado">📌</span>}
                        {c.pendiente && listos.has(c.telefono) && <span className="wa-listo" title="Paco ya tiene la respuesta preparada">✨</span>}
                        {noLeidos ? (
                          <span className="wa-badge">{c.sin_leer || ''}</span>
                        ) : c.pendiente ? (
                          <span className="wa-pendiente">sin contestar</span>
                        ) : null}
                      </span>
                    </span>
                    {filtro === 'todos' || filtro === 'pendientes' || filtro === 'archivados' ? (
                      <span className={`wa-etiqueta wa-etiqueta--${c.tipo}`}>{TIPO_LABEL[c.tipo]}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {verHilo && enCapa(esMovil,
        <div className={`wa-hilo${esMovil ? ' wa-hilo--movil' : ''}`}>
          {!seleccionado && (
            <div className="wa-hilo__vacio">
              <span className="wa-hilo__logo" aria-hidden="true">💬</span>
              <h3>Bandeja WhatsApp de Mítico</h3>
              <p>Elige un chat. Con las familias, pulsa ✨ y Paco te propone la respuesta con los datos del niño. Tú revisas y envías.</p>
            </div>
          )}
          {seleccionado && (
            <>
              <header className="wa-hilo__cabecera">
                {esMovil && (
                  <button type="button" className="wa-icono wa-icono--claro" onClick={cerrarChat} aria-label="Volver a los chats">
                    ←
                  </button>
                )}
                <Avatar nombre={nombreActual} tipo={tipoActual} />
                <div className="wa-hilo__titulo">
                  <strong>{nombreActual}</strong>
                  <span>
                    {telefonoBonito(seleccionado)}
                    {tipoActual === 'entrenador' ? ' · entrenador' : ''}
                    {hilo?.nombre_perfil && !nombreActual.includes(hilo.nombre_perfil) ? ` · en WhatsApp: ${hilo.nombre_perfil}` : ''}
                    {tipoActual !== 'entrenador' && hilo && !hilo.ninos.length ? ' · sin ficha con este teléfono' : ''}
                  </span>
                </div>
                <a className="wa-icono wa-icono--claro" href={`tel:+${seleccionado}`} aria-label="Llamar">
                  <IconoTelefono />
                </a>
                <a className="wa-icono wa-icono--claro wa-icono--texto" href={enlaceWhatsapp(seleccionado, '')} target="_blank" rel="noreferrer" aria-label="Abrir en WhatsApp">
                  WA
                </a>
                <Menu items={menuChat(chatActual)} etiqueta="Opciones del chat" claro />
              </header>
              {hilo && hilo.ninos.length > 0 && (
                <div className="wa-ninos">
                  {hilo.ninos.map((n) => (
                    <span key={n.id}>
                      {nombreBonito(n.nombre)}
                      {n.seccion ? <small>{seccionBonita(n.seccion)}</small> : null}
                    </span>
                  ))}
                </div>
              )}

              <div className="wa-mensajes">
                {cargandoHilo && <p className="wa-sistema">Cargando…</p>}
                {errorHilo && <p className="wa-sistema wa-sistema--error">{errorHilo}</p>}
                {bloques.map((b, i) =>
                  'dia' in b ? (
                    <p key={`d${i}`} className="wa-sistema">
                      {b.dia}
                    </p>
                  ) : (
                    <div key={b.m.id} className={`wa-burbuja wa-burbuja--${b.m.direccion}${b.m.estado === 'failed' ? ' wa-burbuja--error' : ''}`}>
                      <span className="wa-burbuja__texto">{b.m.texto || (b.m.tipo !== 'text' ? `[${b.m.tipo}]` : '')}</span>
                      <span className="wa-burbuja__meta">
                        {b.m.direccion === 'saliente' && b.m.origen === 'movil' ? 'móvil · ' : ''}
                        {b.m.origen === 'auto' ? '⚡ automático · ' : ''}
                        {horaMensaje(b.m.enviado_at)}
                        <Ticks m={b.m} />
                      </span>
                    </div>
                  ),
                )}
                {hilo && !ventanaAbierta && (
                  <p className="wa-sistema wa-sistema--aviso">
                    Pasaron más de 24 h desde su último mensaje: WhatsApp no deja contestar desde aquí. Prepara el texto y pulsa «Abrir en WhatsApp».
                  </p>
                )}
                <div ref={finRef} />
              </div>

              {hilo && (
                <footer className="wa-pie">
                  {(redactando || redaccion || aviso) && (
                    <div className="wa-paco">
                      <div className="wa-paco__cabecera">
                        <span>✨ Paco</span>
                        {redaccion && (
                          <button type="button" onClick={limpiarBorrador} aria-label="Descartar propuesta de Paco">
                            Descartar
                          </button>
                        )}
                      </div>
                      {redactando && <p className="wa-paco__escribiendo">Paco está escribiendo…</p>}
                      {!redactando && redaccion?.mensajePaco && <p>{redaccion.mensajePaco}</p>}
                      {!redactando && opcionesNino.length > 0 && (
                        <div className="wa-chips">
                          {opcionesNino.map((o) => (
                            <button key={o.label} type="button" onClick={o.accion}>
                              {o.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {!redactando && borrador && texto && (
                        <>
                          <div className="wa-chips">
                            {CAMBIOS_RAPIDOS.map((c) => (
                              <button key={c} type="button" onClick={() => void cambiar(c)}>
                                {c}
                              </button>
                            ))}
                          </div>
                          <div className="wa-paco__pedir">
                            <input
                              value={peticion}
                              onChange={(e) => setPeticion(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void cambiar();
                              }}
                              placeholder="Pídele otro cambio a Paco…"
                            />
                            <button type="button" disabled={!peticion.trim()} onClick={() => void cambiar()}>
                              Cambiar
                            </button>
                          </div>
                        </>
                      )}
                      {aviso && <p className="wa-paco__error">{aviso}</p>}
                    </div>
                  )}
                  <div className="wa-escribir">
                    {conPaco && (
                      <button type="button" className="wa-redondo wa-redondo--paco" disabled={redactando || enviando} onClick={() => void responder()} title="Que Paco proponga la respuesta" aria-label="Responder con Paco">
                        ✨
                      </button>
                    )}
                    <textarea
                      ref={textoRef}
                      rows={1}
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                      placeholder={conPaco ? 'Escribe o pulsa ✨ para que Paco proponga' : 'Escribe un mensaje'}
                    />
                    {puedeEnviar ? (
                      <button type="button" className="wa-redondo" disabled={enviando || !texto.trim()} onClick={() => void enviar()} aria-label="Enviar">
                        {enviando ? '…' : <IconoEnviar />}
                      </button>
                    ) : (
                      <a className="wa-boton-wa" href={enlaceWhatsapp(hilo.telefono, texto)} target="_blank" rel="noreferrer">
                        Abrir en WhatsApp
                      </a>
                    )}
                  </div>
                </footer>
              )}
            </>
          )}
        </div>
      )}

      {ayuda && enCapa(true,
        <div className="wa-modal" role="dialog" aria-modal="true" aria-label="Cómo funciona" onClick={() => setAyuda(false)}>
          <div className="wa-modal__caja" onClick={(e) => e.stopPropagation()}>
            <h3>Cómo funciona</h3>
            <ol>
              <li>Todo lo que llega al WhatsApp del club (647 02 76 92) entra aquí solo y te sigue llegando al móvil.</li>
              <li>Las familias salen como «Familia de Lucas». Con ⋮ → «Es mamá de…» o «Es papá de…» queda guardado como «Mamá de Lucas»; con «Otro nombre…» pones el que quieras.</li>
              <li>Los chats se colocan solos: si el teléfono es de un entrenador va a «Entrenadores», si es de la ficha de un niño a «Familias», y si no a «Otros». Con ⋮ puedes moverlo a mano.</li>
              <li>
                <strong>Familias:</strong> pulsa ✨ y Paco propone la respuesta con tu estilo y los datos del niño. Corrígela a mano o con los botones («Más corto», «Dile que sí»…).
              </li>
              <li>Pulsa enviar: sale por WhatsApp desde el número del club. Paco aprende solo de lo que contestas, aquí o desde el móvil (lo ves en el menú ⋮ → «Lo que sabe Paco»).</li>
              <li>
                <strong>Entrenadores y otros:</strong> también puedes pulsar ✨ (Paco escribe con tu estilo, sin datos de niño) o escribir tú directamente.
              </li>
              <li><strong>Automático (⋮ → «Respuestas automáticas»):</strong> si lo enciendes, a los avisos de que el niño no viene y a los «gracias/ok» de familias con ficha les contesta solo con tu texto fijo. Si hay una pregunta o duda, no contesta.</li>
              <li>Si te escribieron hace más de 24 horas, WhatsApp no deja contestar desde aquí: usa «Abrir en WhatsApp».</li>
              <li>Para avisos a grupos desde tus notas: menú ⋮ → «Aviso a un grupo desde notas».</li>
              <li>Coste: Gemini y YCloud van en plan gratis y WhatsApp regala 1.000 respuestas al mes. Lo que contestes desde el móvil es gratis.</li>
            </ol>
            <button type="button" className="wa-redondo wa-redondo--ancho" onClick={() => setAyuda(false)}>
              Entendido
            </button>
          </div>
        </div>
      )}

      {renombrar && enCapa(true,
        <div className="wa-modal" role="dialog" aria-modal="true" aria-label="Guardar con nombre" onClick={() => setRenombrar(null)}>
          <form
            className="wa-modal__caja"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void ajustar(renombrar.telefono, { nombre: renombrar.nombre });
              setRenombrar(null);
            }}
          >
            <h3>Guardar con nombre</h3>
            <p className="wa-modal__nota">{telefonoBonito(renombrar.telefono)}. Déjalo vacío para volver al nombre automático.</p>
            <input
              className="wa-modal__campo"
              autoFocus
              maxLength={80}
              value={renombrar.nombre}
              onChange={(e) => setRenombrar({ ...renombrar, nombre: e.target.value })}
              placeholder="Ej.: Abuela de Lucas"
            />
            <div className="wa-modal__botones">
              <button type="button" className="wa-redondo wa-redondo--ancho wa-redondo--sec" onClick={() => setRenombrar(null)}>
                Cancelar
              </button>
              <button type="submit" className="wa-redondo wa-redondo--ancho">
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}

      {verAuto && enCapa(true, <WhatsAppAuto onCerrar={() => setVerAuto(false)} />)}
      {panelPaco && enCapa(true, <WhatsAppPaco vista={panelPaco} onVista={setPanelPaco} onCerrar={() => setPanelPaco(null)} />)}
    </section>
  );
}
