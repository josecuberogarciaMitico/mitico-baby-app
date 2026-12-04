import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cargarChats,
  cargarHilo,
  enviarWhatsapp,
  mensajesSinContestar,
  telefonoBonito,
  type WaChat,
  type WaHilo,
  type WaNino,
} from '../lib/whatsappBandejaClient';
import {
  elegirOpcion,
  guardarVersionFinal,
  pedirCambio,
  redactarMensaje,
  type RespBorrador,
  type RespRedaccion,
} from '../lib/respuestasClient';
import './WhatsAppBandeja.css';

// 04/12/2026 (Jose): bandeja de WhatsApp de familias.
// Los mensajes entran solos (YCloud → mitico-whatsapp-webhook). Jose abre un chat,
// pulsa «Responder», Paco redacta con los datos del niño (mitico-paco-padres, igual
// que en «Respuestas»), Jose revisa y pulsa «Enviar». Nada se envía solo.

const VERDE = '#1f7a4d';

function hora(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  return mismoDia
    ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
}

function nombreChat(c: { telefono: string; nombre_perfil: string | null; ninos: WaNino[] }) {
  if (c.ninos.length) return `Familia de ${c.ninos.map((n) => n.nombre.split(' ')[0]).join(' y ')}`;
  return c.nombre_perfil || telefonoBonito(c.telefono);
}

function enlaceWhatsapp(telefono: string, texto: string) {
  return `https://wa.me/${telefono}?text=${encodeURIComponent(texto)}`;
}

export function WhatsAppBandeja() {
  const [chats, setChats] = useState<WaChat[]>([]);
  const [configurado, setConfigurado] = useState(true);
  const [cargandoChats, setCargandoChats] = useState(true);
  const [errorChats, setErrorChats] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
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

  useEffect(() => {
    const f = () => setEsMovil(window.innerWidth < 900);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  const refrescarChats = useCallback(async () => {
    try {
      const r = await cargarChats();
      setChats(r.chats);
      setConfigurado(r.configurado);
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
  }, [hilo?.mensajes.length]);

  const abrir = async (telefono: string) => {
    setSeleccionado(telefono);
    setHilo(null);
    setRedaccion(null);
    setBorrador(null);
    setTexto('');
    setPeticion('');
    setAviso('');
    setErrorHilo('');
    setCargandoHilo(true);
    try {
      setHilo(await cargarHilo(telefono));
      // Al abrirlo queda leído: se quita el número de la lista.
      setChats((cs) => cs.map((c) => (c.telefono === telefono ? { ...c, sin_leer: 0 } : c)));
    } catch (e) {
      setErrorHilo(e instanceof Error ? e.message : 'No he podido cargar el chat.');
    } finally {
      setCargandoHilo(false);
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
    const mensaje = sinContestar || hilo.mensajes.filter((m) => m.direccion === 'entrante').slice(-1)[0]?.texto || '';
    if (!mensaje) {
      setAviso('No hay ningún mensaje de la familia al que responder.');
      return;
    }
    setRedactando(true);
    setAviso('');
    try {
      // Si el teléfono es de un solo niño, Paco usa sus datos sin preguntar.
      const elegido = nino !== undefined ? nino : hilo.ninos.length === 1 ? hilo.ninos[0] : null;
      if (elegido) {
        aplicar(await elegirOpcion({ label: elegido.nombre, continuation: { kind: 'padre_pick', alumno_id: elegido.id, mensaje, instruccion: null } }));
      } else if (nino === null || hilo.ninos.length === 0) {
        aplicar(await redactarMensaje({ texto: mensaje, modo: 'respuesta', destino: 'familias' }));
      } else {
        // Hermanos con el mismo teléfono: que Jose elija.
        setRedaccion({ texto: null, mensajePaco: '¿De qué niño habla la familia?', borrador: null, opciones: [], aprender: [] });
      }
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Paco no ha podido redactar ahora mismo.');
    } finally {
      setRedactando(false);
    }
  };

  const cambiar = async () => {
    if (!borrador || !peticion.trim()) return;
    setRedactando(true);
    setAviso('');
    try {
      aplicar(await pedirCambio({ ...borrador, respuesta: texto || borrador.respuesta }, peticion.trim()));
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
      // Paco aprende de lo que Jose ha enviado (igual que «Esta bien» en Respuestas).
      if (borrador) void guardarVersionFinal({ borrador, textoFinal: texto.trim() }).catch(() => undefined);
      setHilo((h) => (h ? { ...h, mensajes: [...h.mensajes, enviado] } : h));
      setRedaccion(null);
      setBorrador(null);
      setTexto('');
      void refrescarChats();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se ha enviado.');
    } finally {
      setEnviando(false);
    }
  };

  const chatActual = chats.find((c) => c.telefono === seleccionado) || null;
  const verLista = !esMovil || !seleccionado;
  const verHilo = !esMovil || Boolean(seleccionado);

  return (
    <section style={{ padding: esMovil ? 8 : 16 }}>
      <h2 style={{ margin: '4px 0 4px', fontSize: 26 }}>WhatsApp familias</h2>
      <p style={{ margin: '0 0 12px', color: '#5b6470' }}>
        Lo que escriben las familias al WhatsApp del club. Pulsa «Responder», revisa lo que propone Paco y pulsa «Enviar». Nada se envía solo.
      </p>
      {!configurado && (
        <p style={{ background: '#fff4e5', border: '1px solid #f0c27b', borderRadius: 10, padding: 10 }}>
          Falta terminar de conectar el envío en el servidor. Puedes leer los mensajes, pero todavía no enviar desde aquí.
        </p>
      )}
      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', minHeight: 520 }}>
        {verLista && (
          <div style={{ flex: esMovil ? 1 : '0 0 320px', border: '1px solid #e3e7ec', borderRadius: 12, overflow: 'auto', maxHeight: '75vh', background: '#fff' }}>
            {cargandoChats && <p style={{ padding: 12 }}>Cargando…</p>}
            {errorChats && <p style={{ padding: 12, color: '#b42318' }}>{errorChats}</p>}
            {!cargandoChats && !errorChats && chats.length === 0 && (
              <p style={{ padding: 12, color: '#5b6470' }}>Todavía no ha entrado ningún mensaje.</p>
            )}
            {chats.map((c) => (
              <button
                key={c.telefono}
                type="button"
                onClick={() => void abrir(c.telefono)}
                style={{
                  display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', border: 0,
                  borderBottom: '1px solid #f0f2f5', background: c.telefono === seleccionado ? '#eef7f1' : 'transparent', cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombreChat(c)}</strong>
                  <small style={{ color: '#5b6470', flex: '0 0 auto' }}>{hora(c.ultimo.enviado_at)}</small>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                  <span style={{ color: '#5b6470', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.ultimo.direccion === 'saliente' ? 'Tú: ' : ''}{c.ultimo.texto || ''}
                  </span>
                  {c.sin_leer > 0 ? (
                    <span style={{ background: VERDE, color: '#fff', borderRadius: 999, padding: '0 7px', fontSize: 12, flex: '0 0 auto' }}>{c.sin_leer}</span>
                  ) : c.pendiente ? (
                    <small style={{ color: '#b45309', flex: '0 0 auto' }}>sin contestar</small>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        )}

        {verHilo && (
          <div style={{ flex: 1, border: '1px solid #e3e7ec', borderRadius: 12, display: 'flex', flexDirection: 'column', background: '#fff', minWidth: 0 }}>
            {!seleccionado && <p style={{ padding: 16, color: '#5b6470' }}>Elige un chat de la izquierda.</p>}
            {seleccionado && (
              <>
                <div style={{ padding: '10px 12px', borderBottom: '1px solid #e3e7ec', display: 'flex', gap: 8, alignItems: 'center' }}>
                  {esMovil && (
                    <button type="button" onClick={() => setSeleccionado(null)} style={{ border: 0, background: 'transparent', fontSize: 18, cursor: 'pointer' }} aria-label="Volver">
                      ←
                    </button>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <strong>{chatActual ? nombreChat(chatActual) : telefonoBonito(seleccionado)}</strong>
                    <div style={{ fontSize: 13, color: '#5b6470' }}>
                      {telefonoBonito(seleccionado)}
                      {hilo?.ninos.length ? ` · ${hilo.ninos.map((n) => n.nombre).join(', ')}` : ' · sin ficha con este teléfono'}
                    </div>
                  </div>
                </div>

                <div style={{ flex: 1, overflow: 'auto', padding: 12, background: '#f6f7f9', maxHeight: '50vh' }}>
                  {cargandoHilo && <p>Cargando…</p>}
                  {errorHilo && <p style={{ color: '#b42318' }}>{errorHilo}</p>}
                  {hilo?.mensajes.map((m) => (
                    <div key={m.id} style={{ display: 'flex', justifyContent: m.direccion === 'saliente' ? 'flex-end' : 'flex-start', margin: '6px 0' }}>
                      <div
                        style={{
                          maxWidth: '78%', whiteSpace: 'pre-wrap', padding: '7px 10px', borderRadius: 10,
                          background: m.direccion === 'saliente' ? '#d9fdd3' : '#fff', border: '1px solid #e3e7ec',
                        }}
                      >
                        {m.texto}
                        <div style={{ fontSize: 11, color: '#5b6470', textAlign: 'right', marginTop: 2 }}>
                          {m.origen === 'movil' ? 'desde el móvil · ' : m.origen === 'app' ? 'desde la app · ' : ''}
                          {hora(m.enviado_at)}
                          {m.estado === 'failed' ? ' · no enviado' : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div ref={finRef} />
                </div>

                {hilo && (
                  <div style={{ padding: 12, borderTop: '1px solid #e3e7ec' }}>
                    {!hilo.ventana.abierta && (
                      <p style={{ margin: '0 0 8px', color: '#b45309' }}>
                        Han pasado más de 24 horas desde el último mensaje de esta familia: WhatsApp no deja contestar desde aquí. Puedes preparar la respuesta y abrirla en WhatsApp.
                      </p>
                    )}
                    {!redaccion && (
                      <button type="button" className="wa-btn" disabled={redactando} onClick={() => void responder()}>
                        {redactando ? 'Paco está redactando…' : 'Responder'}
                      </button>
                    )}
                    {redaccion && !redaccion.texto && !texto && (
                      <div>
                        <p style={{ margin: '0 0 8px' }}>{redaccion.mensajePaco || '¿De qué niño habla la familia?'}</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {(redaccion.opciones.length
                            ? redaccion.opciones.map((o) => ({ label: o.label, run: () => elegirOpcion(o) }))
                            : [
                                ...hilo.ninos.map((n) => ({ label: n.nombre, run: null as null | (() => Promise<RespRedaccion>), nino: n })),
                                { label: 'Sin datos del niño', run: null, nino: null },
                              ]
                          ).map((o: any) => (
                            <button
                              key={o.label}
                              type="button"
                              className="wa-btn wa-btn--sec"
                              disabled={redactando}
                              onClick={async () => {
                                if (o.run) {
                                  setRedactando(true);
                                  try { aplicar(await o.run()); } catch (e) { setAviso(e instanceof Error ? e.message : 'Paco no ha podido redactar.'); } finally { setRedactando(false); }
                                } else {
                                  void responder(o.nino);
                                }
                              }}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {(texto || redaccion?.texto) && (
                      <div>
                        {redaccion?.mensajePaco && <p style={{ margin: '0 0 6px', fontSize: 13, color: '#5b6470' }}>{redaccion.mensajePaco}</p>}
                        <textarea
                          value={texto}
                          onChange={(e) => setTexto(e.target.value)}
                          rows={6}
                          style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #cfd6de', font: 'inherit' }}
                        />
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                          <input
                            value={peticion}
                            onChange={(e) => setPeticion(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') void cambiar(); }}
                            placeholder="Pedir un cambio a Paco (más corto, dile que sí…)"
                            style={{ flex: 1, padding: 8, borderRadius: 8, border: '1px solid #cfd6de', font: 'inherit', minWidth: 0 }}
                          />
                          <button type="button" className="wa-btn wa-btn--sec" disabled={redactando || !peticion.trim() || !borrador} onClick={() => void cambiar()}>
                            {redactando ? '…' : 'Cambiar'}
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                          {hilo.ventana.abierta && configurado ? (
                            <button type="button" className="wa-btn" disabled={enviando || !texto.trim()} onClick={() => void enviar()}>
                              {enviando ? 'Enviando…' : 'Enviar'}
                            </button>
                          ) : (
                            <a className="wa-btn" href={enlaceWhatsapp(hilo.telefono, texto)} target="_blank" rel="noreferrer">
                              Abrir en WhatsApp
                            </a>
                          )}
                          <button type="button" className="wa-btn wa-btn--sec" disabled={enviando} onClick={() => { setRedaccion(null); setBorrador(null); setTexto(''); }}>
                            Descartar
                          </button>
                        </div>
                      </div>
                    )}
                    {aviso && <p style={{ margin: '8px 0 0', color: '#b42318' }}>{aviso}</p>}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
