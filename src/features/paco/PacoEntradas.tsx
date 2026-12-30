import { useEffect, useRef } from 'react';
import { ABRIR_PANTALLA_PACO } from './pacoEventos';
import { refrescarPaco, resumenPaco, usePacoPendientes, useVigilarPaco } from './pacoPendientes';
import { esperaDeSemana } from './pacoPantallaLogic';
import './PacoPantalla.css';

/** «Paco» en el menú lateral, con el número de cosas que esperan. */
export function PacoNavItem({ activo, jefe, soloLectura, onAbrir }: { activo: boolean; jefe: boolean; soloLectura: boolean; onAbrir: () => void }) {
  useVigilarPaco(jefe, soloLectura);
  const { total } = resumenPaco(usePacoPendientes());
  useEffect(() => {
    window.addEventListener(ABRIR_PANTALLA_PACO, onAbrir);
    return () => window.removeEventListener(ABRIR_PANTALLA_PACO, onAbrir);
  });
  return (
    <button type="button" className={`mitico-nav-item ${activo ? 'is-active' : ''}`} onClick={onAbrir}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 6h11M9 12h11M9 18h11M4 6l.8.8L6.5 5M4 12l.8.8 1.7-1.8M4 18l.8.8 1.7-1.8" />
      </svg>
      <span>
        Paco
        {total > 0 && <span className="pp-num pp-num--menu" aria-label={`${total} pendientes`}>{total}</span>}
      </span>
    </button>
  );
}

/** En Entrenamientos, junto a los demás avisos: lista de espera de la semana abierta. */
export function EsperaSemana({ refresco, semanaInicio, onAbrir }: { refresco: string; semanaInicio: string; onAbrir: () => void }) {
  const { espera } = resumenPaco(usePacoPendientes());
  // Al actualizar o pegar un listado se vuelve a mirar (también prepara las altas nuevas).
  const ultimo = useRef(refresco);
  useEffect(() => {
    if (ultimo.current === refresco) return;
    ultimo.current = refresco;
    void refrescarPaco();
  }, [refresco]);
  const turnos = esperaDeSemana(espera, semanaInicio);
  if (!turnos.length) return null;
  return (
    <button type="button" className="pp-linea" onClick={onAbrir}>
      <span>
        <strong>Lista de espera</strong>
        {turnos.map((t) => <span key={t.clave} className="pp-linea__turno">{t.titulo}: {t.texto}</span>)}
      </span>
      <span aria-hidden="true">›</span>
    </button>
  );
}
