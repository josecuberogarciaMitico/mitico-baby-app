// 03/12/2026 (Jose: «está viejo, poco actualizado»). Piezas visuales comunes de Ocio para
// que Grupos estables, Esta semana, Preparar semana, Cambios puntuales y Revisión se vean
// igual: cabecera oscura, pestañas tipo segmento, chips y filas compactas.
// Solo presentación: no tienen lógica ni tocan datos.
import React from 'react';

export const OCIO_COLORES = {
  tinta: '#0f172a',
  gris: '#64748b',
  linea: '#e2e8f0',
  verde: '#16a34a',
  verdeSuave: '#ecfdf5',
  verdeTexto: '#065f46',
  naranjaSuave: '#fff7ed',
  naranjaTexto: '#9a3412',
  rojoSuave: '#fef2f2',
  rojoTexto: '#b91c1c',
};

export const heroOcio: React.CSSProperties = {
  position: 'relative',
  overflow: 'hidden',
  padding: 20,
  borderRadius: 24,
  background: 'linear-gradient(135deg, #06283b 0%, #08384b 52%, #0f5c4d 100%)',
  boxShadow: '0 16px 36px rgba(6,40,59,.18)',
  color: '#ffffff',
  display: 'grid',
  gap: 14,
};

export const tarjetaOcio: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: 20,
  padding: 16,
  border: `1px solid ${OCIO_COLORES.linea}`,
  boxShadow: '0 1px 3px rgba(15,23,42,.05)',
  display: 'grid',
  gap: 12,
  minWidth: 0,
};

export const filaOcio: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
  padding: '10px 12px',
  borderRadius: 14,
  background: '#f8fafc',
  border: '1px solid #eef2f7',
  minWidth: 0,
};

export function chipOcio(tono: 'verde' | 'azul' | 'gris' | 'naranja' | 'rojo' = 'gris'): React.CSSProperties {
  const t = {
    verde: ['#ecfdf5', '#065f46'],
    azul: ['#eff6ff', '#1d4ed8'],
    gris: ['#f1f5f9', '#334155'],
    naranja: ['#fff7ed', '#9a3412'],
    rojo: ['#fef2f2', '#b91c1c'],
  }[tono];
  return { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 999, background: t[0], color: t[1], fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' };
}

export function botonOcio(tipo: 'principal' | 'secundario' | 'claro' | 'peligro' = 'secundario'): React.CSSProperties {
  const base: React.CSSProperties = { minHeight: 40, padding: '8px 14px', borderRadius: 12, fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' };
  if (tipo === 'principal') return { ...base, border: 0, background: '#16a34a', color: '#fff' };
  if (tipo === 'claro') return { ...base, border: '1px solid rgba(255,255,255,.35)', background: 'rgba(255,255,255,.12)', color: '#fff' };
  if (tipo === 'peligro') return { ...base, border: '1px solid #fecaca', background: '#fff', color: '#b91c1c' };
  return { ...base, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a' };
}

export const selectOcio: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: 10,
  border: '1px solid #cbd5e1',
  background: '#fff',
  fontWeight: 700,
  fontSize: 14,
  color: '#0f172a',
  minWidth: 0,
};

/** Cabecera oscura de Ocio (la misma que Grupos estables). */
export function OcioCabecera({
  titulo,
  subtitulo,
  ayuda,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  ayuda?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <article style={heroOcio}>
      <div>
        <p style={{ margin: 0, color: '#6ee7b7', fontSize: 11, fontWeight: 950, letterSpacing: '.12em' }}>MÍTICO OCIO</p>
        <h2 style={{ margin: '4px 0 0', fontSize: 28, letterSpacing: '-.025em', color: '#ffffff' }}>{titulo}</h2>
        {ayuda}
        {subtitulo && <p style={{ margin: '7px 0 0', color: '#cbd5e1', lineHeight: 1.45 }}>{subtitulo}</p>}
      </div>
      {children && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div>}
    </article>
  );
}

/** Pestañas tipo segmento (como las de Grupos estables). */
export function OcioSegmentos<T extends string>({
  opciones,
  valor,
  onCambio,
}: {
  opciones: { valor: T; titulo: string; detalle?: string; tono?: 'naranja' | 'rojo' }[];
  valor: T;
  onCambio: (v: T) => void;
}) {
  return (
    <div
      role="group"
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))`,
        gap: 4,
        padding: 4,
        borderRadius: 16,
        background: '#e2e8f0',
      }}
    >
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={activo}
            onClick={() => onCambio(o.valor)}
            style={{
              border: 0,
              background: activo ? '#ffffff' : 'transparent',
              boxShadow: activo ? '0 2px 8px rgba(15,23,42,.10)' : 'none',
              color: activo ? '#0f172a' : '#475569',
              borderRadius: 12,
              padding: '9px 8px',
              cursor: 'pointer',
              minWidth: 0,
              fontFamily: 'inherit',
            }}
          >
            <strong style={{ display: 'block', fontSize: 14 }}>{o.titulo}</strong>
            {o.detalle && (
              <span
                style={{
                  display: 'block',
                  marginTop: 2,
                  fontSize: 12,
                  fontWeight: 800,
                  color: o.tono === 'rojo' ? '#b91c1c' : o.tono === 'naranja' ? '#c2410c' : activo ? '#16a34a' : '#94a3b8',
                }}
              >
                {o.detalle}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
