import { useEffect, useState } from 'react';
import { guardarAuto, leerAuto, type WaAutoConfig } from '../lib/whatsappBandejaClient';

// 04/12/2026 (Jose): respuestas automáticas de la bandeja WhatsApp.
// Solo para familias con ficha y solo para lo repetitivo: avisos de que el niño
// no viene y «gracias/ok». La IA solo decide si el mensaje es de ese tipo; el
// texto que sale es siempre el de Jose. Si hay pregunta o duda, no contesta.

const CAMPOS: { clave: keyof Omit<WaAutoConfig, 'activo'>; titulo: string; ejemplo: string }[] = [
  { clave: 'texto_enfermo', titulo: 'Avisan de que no viene porque está malo', ejemplo: '«Lucas tiene fiebre, hoy no va»' },
  { clave: 'texto_ausencia', titulo: 'Avisan de que no viene por otro motivo', ejemplo: '«Este finde estamos fuera, no vamos»' },
  { clave: 'texto_tarde', titulo: 'Avisan de que llegan tarde', ejemplo: '«Hay atasco, llegamos a las 18:10»' },
  { clave: 'texto_gracias', titulo: 'Solo dan las gracias o dicen ok', ejemplo: '«Perfecto, gracias!»' },
];

export function WhatsAppAuto({ onCerrar }: { onCerrar: () => void }) {
  const [cfg, setCfg] = useState<WaAutoConfig | null>(null);
  const [borrador, setBorrador] = useState<WaAutoConfig | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    leerAuto()
      .then((c) => {
        setCfg(c);
        setBorrador(c);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No he podido cargar las respuestas automáticas.'));
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const guardar = async (cambios: Partial<WaAutoConfig>) => {
    setGuardando(true);
    setError('');
    setGuardado(false);
    try {
      const c = await guardarAuto(cambios);
      setCfg(c);
      setBorrador((b) => (b && c ? { ...b, activo: c.activo } : c));
      setGuardado(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const textosCambiados = Boolean(cfg && borrador && CAMPOS.some((c) => cfg[c.clave] !== borrador[c.clave]));

  return (
    <div className="wa-modal" role="dialog" aria-modal="true" aria-label="Respuestas automáticas" onClick={onCerrar}>
      <div className="wa-modal__caja wa-paco-panel" onClick={(e) => e.stopPropagation()}>
        <header className="wa-paco-panel__cabecera">
          <h3>⚡ Respuestas automáticas</h3>
          <button type="button" className="wa-icono" onClick={onCerrar} aria-label="Cerrar">
            ×
          </button>
        </header>
        <div className="wa-paco-panel__cuerpo">
          {error && <p className="wa-paco__error">{error}</p>}
          {!cfg && !error && <p className="wa-vacio">Cargando…</p>}
          {cfg && borrador && (
            <>
              <div className={`wa-auto-interruptor${cfg.activo ? ' activo' : ''}`}>
                <span>
                  <strong>{cfg.activo ? 'Encendidas' : 'Apagadas'}</strong>
                  <small>{cfg.activo ? 'Los mensajes de abajo salen solos.' : 'No sale nada solo. Paco solo te deja borradores.'}</small>
                </span>
                <button type="button" className={`wa-redondo wa-redondo--ancho${cfg.activo ? ' wa-redondo--sec' : ''}`} disabled={guardando} onClick={() => void guardar({ activo: !cfg.activo })}>
                  {cfg.activo ? 'Apagar' : 'Encender'}
                </button>
              </div>

              <div className="wa-paco-panel__info">
                Solo con <strong>familias que tienen ficha</strong>. Espera 4 minutos desde su último mensaje por si escriben algo más o contestas tú. La despedida cambia cada vez, a tu estilo («Un abrazo familia», «Nos vemos en pista familia»…), para que no suene a robot. Si el mensaje trae una pregunta, pide algo
                o hay cualquier duda, <strong>no contesta</strong> y te lo deja a ti. Como mucho una respuesta automática por chat cada 6 horas. En el chat se ve marcada como
                «automático». Escribe <code>{'{nino}'}</code> donde quieras el nombre del niño.
              </div>

              {CAMPOS.map((c) => (
                <div key={c.clave} className="wa-auto-campo">
                  <label className="wa-paco-panel__etiqueta" htmlFor={`wa-auto-${c.clave}`}>
                    {c.titulo} <small>{c.ejemplo}</small>
                  </label>
                  <textarea
                    id={`wa-auto-${c.clave}`}
                    className="wa-paco-panel__area"
                    rows={2}
                    maxLength={600}
                    value={borrador[c.clave] ?? ''}
                    onChange={(e) => {
                      setGuardado(false);
                      setBorrador({ ...borrador, [c.clave]: e.target.value });
                    }}
                  />
                </div>
              ))}
              <div className="wa-modal__botones">
                {guardado && !textosCambiados && <span className="wa-auto-ok">Guardado ✓</span>}
                <button
                  type="button"
                  className="wa-redondo wa-redondo--ancho"
                  disabled={guardando || !textosCambiados || CAMPOS.some((c) => !(borrador[c.clave] ?? '').trim())}
                  onClick={() => void guardar({ texto_enfermo: borrador.texto_enfermo, texto_ausencia: borrador.texto_ausencia, texto_tarde: borrador.texto_tarde, texto_gracias: borrador.texto_gracias })}
                >
                  Guardar textos
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
