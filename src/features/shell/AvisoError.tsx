import type { CSSProperties } from 'react';

// 30/12 (Jose, iPhone): «Load failed» es Safari diciendo que se ha cortado la conexión.
// Se explica en claro y se puede reintentar o cerrar.
const CORTE = /^(Load failed|Failed to fetch|NetworkError.*|The network connection was lost\.?|cancelled)$/i;

export function AvisoError({ texto, estilo, onCerrar }: { texto: string; estilo: CSSProperties; onCerrar: () => void }) {
  const corte = CORTE.test(texto.trim());
  return (
    <div style={estilo} role="alert">
      <strong>{corte ? 'Se ha cortado la conexión' : 'Error:'}</strong>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: corte ? 'inherit' : undefined }}>
        {corte ? 'Puede faltar algo en la pantalla. Si estabas guardando un cambio, comprueba que se ha guardado.' : texto}
      </pre>
      <div style={{ display: 'flex', gap: 8 }}>
        {corte && <button type="button" style={{ minHeight: 44 }} onClick={() => window.location.reload()}>Volver a cargar</button>}
        <button type="button" style={{ minHeight: 44 }} onClick={onCerrar}>Cerrar</button>
      </div>
    </div>
  );
}
