// 02/12/2026: enlace corto de los informes para familias (…/?informe=<codigo>).
// Sin sesión: pide a la función mitico-evaluacion-familia (acción «abrir») un
// enlace firmado al PDF y lo abre. No carga el resto de la app.
import React from 'react';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/supabase';

export function codigoInformeDesdeUrl(): string {
  if (typeof window === 'undefined') return '';
  const c = new URLSearchParams(window.location.search).get('informe') || '';
  return /^[a-z0-9]{6,12}$/i.test(c) ? c.toLowerCase() : '';
}

export function PantallaAbrirInforme({ codigo }: { codigo: string }) {
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    let vivo = true;
    fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/mitico-evaluacion-familia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ action: 'abrir', codigo }),
    })
      .then((r) => r.json().catch(() => ({})))
      .then((d: { ok?: boolean; url?: string; error?: string }) => {
        if (!vivo) return;
        if (d?.ok && d.url) window.location.replace(d.url);
        else setError(d?.error || 'No se ha podido abrir el informe.');
      })
      .catch(() => vivo && setError('No se ha podido abrir el informe. Revisa la conexión e inténtalo de nuevo.'));
    return () => {
      vivo = false;
    };
  }, [codigo]);

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, fontFamily: 'system-ui, sans-serif', background: '#0f1216', color: '#fff', textAlign: 'center' }}>
      <div style={{ display: 'grid', gap: 14, justifyItems: 'center', maxWidth: 360 }}>
        <img src="/logo-cabecera-mitico.png" alt="Mítico Club" width={84} height={84} style={{ borderRadius: 20, background: '#fff' }} />
        <strong style={{ fontSize: 18 }}>Mítico Club</strong>
        {error ? (
          <p style={{ margin: 0, color: '#fecaca' }}>{error} Si necesitáis el informe, escribidnos y os lo enviamos de nuevo.</p>
        ) : (
          <p style={{ margin: 0, color: '#cbd5e1' }}>Abriendo el informe…</p>
        )}
      </div>
    </div>
  );
}
