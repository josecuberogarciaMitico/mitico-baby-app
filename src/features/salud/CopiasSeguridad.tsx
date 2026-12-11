import { useCallback, useEffect, useMemo, useState } from 'react';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { obtenerAccessTokenSupabaseApp } from '../../services/auth/authService';
import { createSupabaseRestClient } from '../../services/supabase/restClient';
import {
  copiaEnMarcha,
  enlaceSeguro,
  fechaCopia,
  resumenCopias,
  tamanoLegible,
  type CopiasResumen,
  type EjecucionCopia,
} from './copiasLogic';

// 11/12/2026 · Copias de seguridad (solo coordinador jefe).
// Lee obtener_copias_app() (migración 20261211_copias_drive_app) y habla con
// la Edge Function mitico-copia-ahora para ver si hay una copia en marcha y
// lanzar una. Restaurar NO está aquí a propósito: se hace con ayuda.

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

const VISIBLES = 10;

function errorLegible(e: unknown, quePaso: string) {
  const texto = e instanceof Error ? e.message : '';
  if (/obtener_copias_app|PGRST202|Could not find the function/i.test(texto)) {
    return 'La lista de copias aún no está activada en el servidor (falta la migración 20261211_copias_drive_app).';
  }
  if (/Failed to fetch|NetworkError|404/i.test(texto) && quePaso === 'boton') {
    return 'El botón aún no está activado en el servidor (falta publicar la función mitico-copia-ahora).';
  }
  return texto || 'No se pudo cargar.';
}

export function CopiasSeguridad() {
  const [datos, setDatos] = useState<CopiasResumen | null>(null);
  const [ejecuciones, setEjecuciones] = useState<EjecucionCopia[]>([]);
  const [error, setError] = useState('');
  const [avisoBoton, setAvisoBoton] = useState('');
  const [lanzando, setLanzando] = useState(false);
  const [verTodas, setVerTodas] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api.rpcJson<CopiasResumen>('obtener_copias_app', {}));
      setError('');
    } catch (e) {
      setError(errorLegible(e, 'lista'));
    }
    try {
      const r = await api.edgeJson<{ ejecuciones: EjecucionCopia[] }>('mitico-copia-ahora', { accion: 'estado' });
      setEjecuciones(r.ejecuciones || []);
    } catch (e) {
      setAvisoBoton(errorLegible(e, 'boton'));
    }
  }, []);

  const enMarcha = copiaEnMarcha(ejecuciones);

  useEffect(() => {
    void cargar();
    // Limpieza: marcas que dejaba en este navegador la copia semanal antigua (quitada el 11/12/2026).
    try {
      Object.keys(window.localStorage)
        .filter((k) => k.startsWith('mitico_backup_json_'))
        .forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // sin acceso a localStorage: no pasa nada
    }
  }, [cargar]);

  // Mientras hay una copia en marcha, se mira cada 20 s hasta que termine.
  useEffect(() => {
    if (!enMarcha) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void cargar();
    }, 20000);
    return () => window.clearInterval(t);
  }, [enMarcha, cargar]);

  async function hacerCopiaAhora() {
    setLanzando(true);
    setAvisoBoton('');
    try {
      const r = await api.edgeJson<{ lanzada: boolean; message: string }>('mitico-copia-ahora', { accion: 'lanzar' });
      setAvisoBoton(r.message);
      // GitHub tarda unos segundos en mostrar la ejecución nueva.
      window.setTimeout(() => void cargar(), 6000);
    } catch (e) {
      setAvisoBoton(errorLegible(e, 'boton'));
    } finally {
      setLanzando(false);
    }
  }

  const resumen = useMemo(() => resumenCopias(datos, new Date()), [datos]);
  const carpeta = enlaceSeguro(datos?.carpeta);
  const copias = datos?.copias || [];
  const lista = verTodas ? copias : copias.slice(0, VISIBLES);

  return (
    <section className={`salud-bloque salud-copias salud-bloque--${resumen.color}`}>
      <div className="salud-copias__cabecera">
        <span className={`salud-punto salud-punto--${resumen.color}`} aria-hidden="true" />
        <span className="salud-bloque__titulo">Copias de seguridad</span>
        <span className="salud-bloque__resumen">{resumen.texto}</span>
      </div>

      <div className="salud-copias__acciones">
        <button type="button" onClick={() => void hacerCopiaAhora()} disabled={lanzando || Boolean(enMarcha)}>
          {enMarcha ? 'Copia en marcha…' : lanzando ? 'Lanzando…' : 'Hacer copia ahora'}
        </button>
        {carpeta && (
          <a href={carpeta} target="_blank" rel="noopener noreferrer">
            Abrir carpeta en Drive
          </a>
        )}
      </div>

      {enMarcha && (
        <p className="salud-copias__aviso">
          Copia en marcha desde las{' '}
          {new Date(enMarcha.inicio).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}.
          Tarda unos 5 minutos; esta lista se actualiza sola.
        </p>
      )}
      {avisoBoton && <p className="salud-copias__aviso">{avisoBoton}</p>}
      {error && <p className="salud-error">{error}</p>}

      {lista.length > 0 && (
        <ul className="salud-lineas">
          {lista.map((c) => {
            const enlace = enlaceSeguro(c.enlace);
            const color = c.estado === 'ok' ? 'verde' : 'rojo';
            return (
              <li key={c.created_at} className={`salud-linea salud-linea--${color} salud-copias__fila`}>
                <span className={`salud-punto salud-punto--${color}`} aria-hidden="true" />
                <span className="salud-copias__fecha">{fechaCopia(c.created_at)}</span>
                <span className="salud-copias__detalle">
                  {c.estado === 'ok' ? tamanoLegible(c.tamano_bytes) : 'Falló'}
                </span>
                {enlace ? (
                  <a href={enlace} target="_blank" rel="noopener noreferrer">
                    Drive
                  </a>
                ) : (
                  <span />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {copias.length > VISIBLES && (
        <button type="button" className="salud-copias__mas" onClick={() => setVerTodas((v) => !v)}>
          {verTodas ? 'Ver menos' : `Ver las ${copias.length} copias`}
        </button>
      )}

      <p className="salud-nota salud-copias__nota">
        Cada noche se guarda una copia completa y cifrada en tu Drive: las diarias 30 días y una al mes para siempre,
        además de los PDF de informes y el código. Se abren con Keka o 7-Zip con la contraseña de las copias.
        Para restaurar, pide ayuda: sobrescribe datos.
      </p>
    </section>
  );
}
