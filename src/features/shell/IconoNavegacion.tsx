// Iconos del menú de la app (antes dentro de App.tsx).
export function IconoNavegacion({ tipo }: { tipo: string }) {
  const comun = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (tipo) {
    case 'inicio':
      return <svg {...comun}><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>;
    case 'pista':
      return <svg {...comun}><path d="M6 21V4"/><path d="M6 4.5c4-2.2 7 2.2 12 0V13c-5 2.2-8-2.2-12 0"/></svg>;
    case 'whatsapp':
      return <svg {...comun}><path d="M3.5 20.5 5 16.2A8.5 8.5 0 1 1 8.3 19.3Z"/><path d="M8.5 10.5h7M8.5 14h4.5"/></svg>;
    case 'menu':
      return <svg {...comun}><rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/></svg>;
    case 'agenda':
      return <svg {...comun}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="M8 14h3M13 14h3M8 17h3"/></svg>;
    case 'mensajes':
      return <svg {...comun}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>;
    case 'cierre':
      return <svg {...comun}><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.2 2.2L16 9"/></svg>;
    case 'fichas':
      return <svg {...comun}><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M6 16c.8-2 2-3 3-3s2.2 1 3 3M14 9h4M14 13h4"/></svg>;
    case 'intensivos':
      return <svg {...comun}><path d="m3 20 6.5-11 3.2 5L15 10l6 10Z"/><path d="m8.1 11.5 1.4 1.2 1.1-1.7"/></svg>;
    case 'ocio':
      return <svg {...comun}><path d="M12 2v20M4.2 6.5l15.6 11M19.8 6.5l-15.6 11"/><path d="m9.5 4 2.5 2 2.5-2M9.5 20l2.5-2 2.5 2"/></svg>;
    case 'entrenadores':
      return <svg {...comun}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>;
    case 'disponibilidad':
      return <svg {...comun}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
    case 'movil':
      return <svg {...comun}><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/></svg>;
    case 'altas':
      return <svg {...comun}><path d="M15 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg>;
    case 'cobros':
      return <svg {...comun}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h2"/></svg>;
    case 'analisis':
      return <svg {...comun}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>;
    case 'informes':
      return <svg {...comun}><path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5M9 12h6M9 16h6"/></svg>;
    case 'temporadas':
      return <svg {...comun}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>;
    case 'accesos':
      return <svg {...comun}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>;
    case 'salud':
      return <svg {...comun}><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>;
    default:
      return <svg {...comun}><circle cx="12" cy="12" r="9"/></svg>;
  }
}
