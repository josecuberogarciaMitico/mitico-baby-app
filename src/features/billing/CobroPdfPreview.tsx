// Tanda 6b (05/12/2026): previsualización del PDF de Cobros sacada de App.tsx
// tal cual. Sus estilos (incluido el de imprimir) pasan a CobroPdfPreview.css.
import type { Dispatch, SetStateAction } from 'react';
import { botonPrincipal, botonSecundario, etiquetaSuperior } from '../../lib/appHelpers';
import { descargarPdfCobroPreview } from './cobroPdfDownload';
import type { CobroPdfPreviewState } from './billingTypes';
import './CobroPdfPreview.css';

type CobroPdfPreviewProps = {
  cobroPdfPreview: CobroPdfPreviewState;
  imprimirCobroPdfPreview: () => void;
  setCobroPdfPreview: Dispatch<SetStateAction<CobroPdfPreviewState | null>>;
};

export function CobroPdfPreview({ cobroPdfPreview, imprimirCobroPdfPreview, setCobroPdfPreview }: CobroPdfPreviewProps) {
  return (
    <div
      className="cobro-pdf-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 9998,
        padding: 16,
        overflow: 'auto',
      }}
    >
      <article
        id="cobro-pdf-preview"
        style={{
          background: '#fff',
          color: '#111',
          borderRadius: 22,
          padding: 22,
          maxWidth: 980,
          margin: '0 auto',
          boxShadow: '0 24px 80px rgba(0,0,0,0.30)',
          border: '1px solid #e5e7eb',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <div
          className="no-imprimir-cobro"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            alignItems: 'flex-start',
            marginBottom: 14,
          }}
        >
          <div>
            <p style={etiquetaSuperior}>PREVISUALIZACIÓN PDF</p>
            <h2 style={{ margin: 0 }}>{cobroPdfPreview.titulo}</h2>
            <p style={{ margin: '6px 0 0', color: '#dbeafe' }}>
              Revisa el resumen y pulsa «Descargar PDF» para guardarlo o
              enviarlo.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              onClick={() => void descargarPdfCobroPreview(cobroPdfPreview.titulo)}
              style={botonPrincipal}
            >
              Descargar PDF
            </button>
            <button
              onClick={imprimirCobroPdfPreview}
              style={botonSecundario}
            >
              Imprimir
            </button>
            <button
              onClick={() => setCobroPdfPreview(null)}
              style={botonSecundario}
            >
              Cerrar
            </button>
          </div>
        </div>

        <div dangerouslySetInnerHTML={{ __html: cobroPdfPreview.cuerpo }} />
      </article>
    </div>
  );
}
