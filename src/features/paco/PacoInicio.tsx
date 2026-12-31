import { useEffect, useState } from 'react';
import type { PacoAvisoAlta } from '../../lib/pacoClient';
import type { AvisoPaco } from '../../lib/avisosPacoClient';
import { useApuntadosSemana } from '../agenda/ApuntadosAimHarder';
import { irANovedades, useNovedadesIntensivos } from '../intensivos/novedadesIntensivos';
import { avisosVigentes, haceCuanto, semanaDe, TEMAS_PACO, type AccionPaco, type DestinoPaco } from './pacoInicioLogic';
import { canceladosDelPanel, cuantos, esperaDelPanel, turnosDelPanel } from './panelPacoLogic';
import { usePanelPaco } from './usePanelPaco';
import './PacoInicio.css';

// 30/12 (Jose): lo primero que se ve al tocar el orbe. Arriba, lo pendiente, una cosa por
// línea y sin soltarlo todo en el chat; debajo, la ayuda de Paco por temas.

type Props = {
  avisos: AvisoPaco[];
  tests: PacoAvisoAlta[];
  ocupado: boolean;
  hayConversacion: boolean;
  onAviso: (aviso: AvisoPaco) => void;
  onTest: (test: PacoAvisoAlta) => void;
  onAccion: (accion: AccionPaco) => void;
  onIr: (destino: DestinoPaco) => void;
  onConversacion: () => void;
};

const nada = () => undefined;
const hoy = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());

const DIBUJO: Record<string, string> = {
  dia: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  grupos: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  ninos: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M5 20c.6-3.6 3.3-5.5 7-5.5s6.4 1.9 7 5.5',
  altas: 'M7 3.5h10v17H7zM10 8h4M10 12h4M10 16h2',
  entrenadores: 'M4 6h16v14H4zM4 10h16M8 3.5V7M16 3.5V7M9 15l2 2 4-4',
  reportes: 'M5 20V11M12 20V4M19 20v-6',
  intensivos: 'M3 19 10 6l4 7 2-3 5 9z',
  tareas: 'M5 7l1.5 1.5L9 6M5 16l1.5 1.5L9 15M12.5 7.5H19M12.5 16.5H19',
};

export function PacoInicio({ avisos, tests, ocupado, hayConversacion, onAviso, onTest, onAccion, onIr, onConversacion }: Props) {
  const [temaId, setTemaId] = useState<string | null>(null);
  const [secretaria, setSecretaria] = useState(0);
  const hoyIso = hoy();
  const { lunes, domingo } = semanaDe(hoyIso);
  // Los mismos datos y las mismas cuentas que la línea de Paco en Entrenamientos.
  const turnos = useApuntadosSemana(true, lunes, domingo, nada);
  const datos = usePanelPaco({ activo: true, semana: lunes, domingo, hoyIso, turnos, soloLectura: false, refrescoAltas: '' });

  const intensivos = useNovedadesIntensivos();

  // El número de Secretaría ya lo calcula su propio panel.
  useEffect(() => {
    const leer = () => setSecretaria(Number(document.querySelector('.secretaria-fab__badge')?.textContent || 0) || 0);
    leer();
    const t = window.setInterval(leer, 2000);
    return () => window.clearInterval(t);
  }, []);

  const tema = TEMAS_PACO.find((t) => t.id === temaId);
  if (tema) {
    return (
      <div className="paco-inicio paco-inicio--tema">
        <button type="button" className="paco-inicio__volver" onClick={() => setTemaId(null)}>
          <Flecha /> Menú
        </button>
        <h3>{tema.titulo}</h3>
        <ul className="paco-inicio__lista">
          {tema.acciones.map((a) => (
            <li key={a.titulo}>
              <button type="button" disabled={ocupado} onClick={() => (a.tipo === 'ir' ? onIr(a.destino) : onAccion(a))}>
                <span><strong>{a.titulo}</strong>{a.detalle && <small>{a.detalle}</small>}</span>
                <Flecha />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const vistos = turnosDelPanel(datos.turnos, hoyIso);
  const cancelados = cuantos(canceladosDelPanel(vistos, datos.siguen || []));
  const espera = cuantos(esperaDelPanel(vistos));
  const semana = [cancelados ? `${cancelados} ${cancelados === 1 ? 'cancelado' : 'cancelados'}` : '', espera ? `${espera} en espera` : ''].filter(Boolean).join(' · ');
  const ahora = Date.now();
  // Los nuevos de Intensivos ya salen en su línea: aquí no se repiten.
  const altas = Math.max(0, datos.altas - intensivos.enAltas);
  const pendientes = [
    ...tests.map((t) => ({ clave: `t${t.id}`, titulo: `${t.nombre} ha contestado el test`, detalle: 'Validar su nivel', abrir: () => onTest(t) })),
    ...(semana ? [{ clave: 'semana', titulo: semana, detalle: 'Esta semana, en Entrenamientos', abrir: () => onIr('agenda') }] : []),
    ...(intensivos.total ? [{ clave: 'intensivos', titulo: `Intensivos: ${intensivos.texto}`, detalle: 'Míralo en Intensivos', abrir: () => { irANovedades(); onIr('intensivos'); } }] : []),
    ...(altas ? [{ clave: 'altas', titulo: `${altas} ${altas === 1 ? 'alta test por hacer' : 'altas test por hacer'}`, detalle: 'En Altas / Test', abrir: () => onIr('administracion') }] : []),
    ...avisosVigentes(avisos).map((a) => ({ clave: a.id, titulo: a.titulo, detalle: haceCuanto(a.created_at, ahora), abrir: () => onAviso(a) })),
    ...(secretaria ? [{ clave: 'secretaria', titulo: `${secretaria} ${secretaria === 1 ? 'tarea pendiente' : 'tareas pendientes'}`, detalle: 'En Secretaría', abrir: () => onIr('secretaria') }] : []),
  ];

  return (
    <div className="paco-inicio">
      <h3>Pendiente</h3>
      {pendientes.length ? (
        <ul className="paco-inicio__lista paco-inicio__lista--pendiente">
          {pendientes.map((p) => (
            <li key={p.clave}>
              <button type="button" onClick={p.abrir}>
                <span><strong>{p.titulo}</strong><small>{p.detalle}</small></span>
                <Flecha />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        // Sin lectura de AimHarder no se puede decir «nada»: sería mentira.
        <p className="paco-inicio__nada">{datos.turnos ? 'Nada pendiente ahora mismo.' : 'Mirando lo pendiente…'}</p>
      )}

      <h3>¿En qué te ayudo?</h3>
      <div className="paco-inicio__temas">
        {TEMAS_PACO.map((t) => (
          <button key={t.id} type="button" onClick={() => setTemaId(t.id)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={DIBUJO[t.id]} /></svg>
            <span><strong>{t.titulo}</strong><small>{t.detalle}</small></span>
          </button>
        ))}
      </div>
      {hayConversacion && <button type="button" className="paco-inicio__volver" onClick={onConversacion}>Volver a la conversación</button>}
    </div>
  );
}

function Flecha() {
  return <svg className="paco-inicio__flecha" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
}
