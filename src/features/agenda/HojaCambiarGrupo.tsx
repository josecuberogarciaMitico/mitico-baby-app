import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import '../intensivos/cambiosIntensivo.css';

// 02/01 (Jose): en Entrenamientos, tocar el nombre de un niño abre «¿A qué grupo?», igual que
// en Intensivos. Solo pregunta: quien la usa decide qué hace cada opción (con sus confirmaciones).

export type OpcionGrupo = { id: string; titulo: string; detalle: string; aqui?: boolean };

export function HojaCambiarGrupo({ nombre, detalle, nota, opciones, onElegir, onCerrar, children }: {
  nombre: string;
  detalle: string;
  nota?: string | null;
  opciones: OpcionGrupo[];
  onElegir: (id: string) => void;
  onCerrar: () => void;
  /** Botones de debajo de los grupos. */
  children?: React.ReactNode;
}) {
  useEffect(() => {
    // Escape cierra solo esta hoja, no el turno que hay detrás.
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onCerrar(); } };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  });
  return createPortal(
    <div className="hoja-fondo" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="hoja ci-hoja" role="dialog" aria-modal="true" aria-labelledby="hcg-titulo">
        <header>
          <div><h3 id="hcg-titulo">{nombre}</h3><small>{detalle}</small></div>
          <button type="button" className="hoja-cerrar" aria-label="Cerrar" onClick={onCerrar}>✕</button>
        </header>
        <div className="hoja-cuerpo pg-cuerpo">
          <h4>¿A qué grupo?</h4>
          <div className="ci-opciones">
            {opciones.map((o) => (
              <button key={o.id} type="button" className="ci-opcion" aria-pressed={Boolean(o.aqui)} onClick={() => { onCerrar(); if (!o.aqui) onElegir(o.id); }}>
                <b>{o.titulo}</b>
                <small>{o.aqui ? 'Está aquí' : o.detalle}</small>
              </button>
            ))}
          </div>
          {nota && <p className="ci-nota">{nota}</p>}
          {children && <div className="ci-otros">{children}</div>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
