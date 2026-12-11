import { useCallback, useEffect, useMemo, useState } from 'react';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { obtenerAccessTokenSupabaseApp } from '../../services/auth/authService';
import { createSupabaseRestClient } from '../../services/supabase/restClient';
import { evaluarSalud, type SaludBloque, type SaludColor, type SaludResumen } from './saludLogic';
import { CopiasSeguridad } from './CopiasSeguridad';
import './SaludApp.css';

// 05/12/2026 · Panel «Salud de la app» (solo coordinador jefe).
// Una sola lectura: obtener_salud_app() (migración 20261205_salud_app).
// No escribe nada. Se refresca al abrir, cada 60 s y con «Actualizar».

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

const TEXTO_COLOR: Record<SaludColor, string> = {
  verde: 'Bien',
  ambar: 'Revisar',
  rojo: 'Atención',
  gris: 'Sin datos',
};

const TITULAR: Record<SaludColor, string> = {
  verde: 'Todo funciona con normalidad',
  ambar: 'Hay algo que conviene mirar',
  rojo: 'Hay algo que necesita atención',
  gris: 'Todavía no hay datos suficientes',
};

function mensajeError(e: unknown) {
  const texto = e instanceof Error ? e.message : '';
  if (/obtener_salud_app|PGRST202|Could not find the function/i.test(texto)) {
    return 'El panel aún no está activado en el servidor (falta aplicar la migración 20261205_salud_app).';
  }
  if (/restringido|42501|permission/i.test(texto)) return 'Este panel es solo para el coordinador jefe.';
  return texto || 'No se pudo cargar el estado de la app.';
}

function Bloque({ b }: { b: SaludBloque; key?: string }) {
  return (
    <details className={`salud-bloque salud-bloque--${b.color}`} open={b.color === 'rojo' || b.color === 'ambar'}>
      <summary>
        <span className={`salud-punto salud-punto--${b.color}`} aria-hidden="true" />
        <span className="salud-bloque__titulo">{b.titulo}</span>
        <span className={`salud-etiqueta salud-etiqueta--${b.color}`}>{TEXTO_COLOR[b.color]}</span>
        <span className="salud-bloque__resumen">{b.resumen}</span>
      </summary>
      <ul className="salud-lineas">
        {b.lineas.map((l, i) => (
          <li key={i} className={`salud-linea salud-linea--${l.color}`}>
            <span className={`salud-punto salud-punto--${l.color}`} aria-hidden="true" />
            <span>{l.texto}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function SaludAppScreen() {
  const [datos, setDatos] = useState<SaludResumen | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setDatos(await api.rpcJson<SaludResumen>('obtener_salud_app', {}));
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void cargar();
    }, 60000);
    return () => window.clearInterval(t);
  }, [cargar]);

  const salud = useMemo(() => (datos ? evaluarSalud(datos, new Date()) : null), [datos]);
  const hora = datos
    ? new Date(datos.generado_at).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <section className="salud-app">
      <header className={`salud-cabecera salud-cabecera--${salud?.color || 'gris'}`}>
        <p className="salud-cabecera__antetitulo">COORDINACIÓN</p>
        <h2>Salud de la app</h2>
        <p className="salud-cabecera__titular">
          {salud ? TITULAR[salud.color] : cargando ? 'Comprobando…' : error ? 'No se pudo comprobar' : ''}
        </p>
        <div className="salud-cabecera__pie">
          {hora && <span>Comprobado a las {hora}</span>}
          <button type="button" onClick={() => void cargar()} disabled={cargando}>
            {cargando ? 'Comprobando…' : 'Actualizar'}
          </button>
        </div>
      </header>

      {error && <p className="salud-error">{error}</p>}

      {salud && (
        <div className="salud-bloques">
          {salud.bloques.map((b) => (
            <Bloque key={b.id} b={b} />
          ))}
        </div>
      )}

      <CopiasSeguridad />

      <p className="salud-nota">
        Solo lectura: este panel no cambia nada. Las tareas automáticas guardan 7 días de historial; las llamadas al servidor, unas horas.
      </p>
    </section>
  );
}
