import { useEffect, useRef, useState } from 'react';
import { AltasPendientesBadge } from '../admin/AltasRespondidasAviso';
import { ContadorMensajes } from '../dashboard/PanelMensajes';
import { WhatsAppSinLeerBadge } from '../../screens/WhatsAppBandeja';
import { irANovedades, useNovedadesIntensivos } from '../intensivos/novedadesIntensivos';
import { IconoNavegacion } from './IconoNavegacion';
import { apartadoActivo, gruposDelMenu, type ApartadoMenu, type DestinoMenu, type GrupoMenu, type PermisosMenu } from './menuPrincipalLogic';
import './MenuPrincipal.css';

// 31/12/2026 (Jose): menú con diseño nuevo.
// · Ordenador: la barra de la izquierda, con todos los apartados.
// · Móvil: los cinco de Operativa a la vista y «Menú», que abre el resto en una hoja.
// La barra y la hoja son el mismo <nav>, así los contadores solo se piden una vez.

type Props = {
  pantalla: string;
  onIr: (destino: DestinoMenu) => void;
  permisos: PermisosMenu;
  altasPendientes: number;
  /** Mira en AimHarder los cambios de los intensivos (solo quien puede gestionarlos). */
  avisaIntensivos: boolean;
  nombre: string;
  rol: string;
  temporada: string;
};

export function MenuPrincipal({ pantalla, onIr, permisos, altasPendientes, avisaIntensivos, nombre, rol, temporada }: Props) {
  const [abierto, setAbierto] = useState(false);
  const botonMenuRef = useRef<HTMLButtonElement | null>(null);
  const cerrarRef = useRef<HTMLButtonElement | null>(null);

  const grupos = gruposDelMenu(permisos);
  const intensivos = useNovedadesIntensivos(avisaIntensivos);
  // En móvil, el primer grupo va siempre a la vista; los demás, dentro de «Menú».
  const [aLaVista, ...resto] = grupos;

  const cerrar = () => {
    setAbierto(false);
    botonMenuRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!abierto) return;
    cerrarRef.current?.focus({ preventScroll: true });
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar();
    };
    // Si se gira la tableta o se ensancha la ventana, ya no hay hoja que tener abierta.
    const ancho = window.matchMedia('(min-width: 901px)');
    const alEnsanchar = () => { if (ancho.matches) setAbierto(false); };
    document.addEventListener('keydown', alPulsar);
    ancho.addEventListener?.('change', alEnsanchar);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      ancho.removeEventListener?.('change', alEnsanchar);
    };
  }, [abierto]);

  const contador = (destino: DestinoMenu) => {
    if (destino === 'mensajes') return <ContadorMensajes />;
    if (destino === 'bandejaWhatsapp') return <WhatsAppSinLeerBadge />;
    if (destino === 'administracion' && !permisos.esAdministracion) return <AltasPendientesBadge total={altasPendientes} />;
    return null;
  };

  // Va también en los botones a la vista del móvil: los demás contadores están en la hoja.
  const numeroIntensivos = intensivos.total > 0 && (
    <span className="mnu-num" title={intensivos.texto} aria-label={`Intensivos: ${intensivos.texto}`}>{intensivos.total}</span>
  );

  const boton = (a: ApartadoMenu, conContador: boolean) => {
    const activo = apartadoActivo(a.destino, pantalla);
    return (
      <button
        key={a.destino}
        type="button"
        className={`mnu-item ${activo ? 'is-active' : ''}`}
        aria-current={activo ? 'page' : undefined}
        onClick={() => { setAbierto(false); if (a.destino === 'intensivos') irANovedades(); onIr(a.destino); }}
      >
        <span className="mnu-ic"><IconoNavegacion tipo={a.icono} /></span>
        <span className="mnu-tx">{a.texto}</span>
        {a.destino === 'intensivos' ? numeroIntensivos : conContador && contador(a.destino)}
      </button>
    );
  };

  if (!aLaVista) return null;
  const enElResto = resto.some((g: GrupoMenu) => g.apartados.some((a) => apartadoActivo(a.destino, pantalla)));

  return (
    <div className="mnu">
      <nav className={`mnu-lateral ${abierto ? 'is-abierta' : ''}`} aria-label="Navegación principal">
        <div className="mnu-cab">
          <span>
            <strong>{nombre || 'Menú'}</strong>
            {rol && <small>{rol}</small>}
          </span>
          <button type="button" ref={cerrarRef} className="mnu-cerrar" aria-label="Cerrar menú" onClick={cerrar}>✕</button>
        </div>
        {grupos.map((g, i) => (
          <div key={g.id} className={`mnu-grupo mnu-grupo--${g.id} ${i === 0 ? 'mnu-grupo--vista' : ''}`}>
            <span className="mnu-titulo">{g.titulo}</span>
            {g.apartados.map((a) => boton(a, true))}
          </div>
        ))}
        <div className="mnu-pie">
          <img src="/logo-cabecera-mitico.png" alt="" aria-hidden="true" />
          <span>
            <strong>Mítico Club · Madrid</strong>
            <small>Temporada {temporada}</small>
          </span>
        </div>
      </nav>
      <div className="mnu-fondo" aria-hidden="true" onClick={cerrar} />
      <nav className="mnu-movil" aria-label="Accesos principales">
        {aLaVista.apartados.map((a) => boton(a, false))}
        {resto.length > 0 && (
          <button
            type="button"
            ref={botonMenuRef}
            className={`mnu-item mnu-abrir ${enElResto ? 'is-active' : ''}`}
            aria-expanded={abierto}
            onClick={() => setAbierto(true)}
          >
            <span className="mnu-ic"><IconoNavegacion tipo="menu" /></span>
            <span className="mnu-tx">Menú</span>
          </button>
        )}
      </nav>
    </div>
  );
}
