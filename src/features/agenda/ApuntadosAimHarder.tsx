import { useEffect, useRef, useState } from 'react';
import { cargarListaAutomatica } from '../../services/aimharder/listaAutomaticaService';
import { apuntadosDelDia, textoLeido, type TurnoLista } from './listaAutomaticaLogic';
import './ApuntadosAimHarder.css';

// 30/12 (Jose): Entrenamientos como espejo de AimHarder, sin pulsar nada. La lista
// de espera, los invitados y los cancelados van en el panel de Paco (PanelPaco).
// Solo enseña: a los niños los mete en su turno el servidor (aplicar_turno).

const NOMBRE: Record<string, string> = { BABY: 'Baby', OCIO: 'Ocio', INTENSIVOS: 'Intensivo' };
const CADA_MS = 5 * 60 * 1000;

/** Turnos Baby, Ocio e Intensivos de la semana que se está viendo. null = todavía no se ha podido leer. */
export function useApuntadosSemana(activo: boolean, desde: string, hasta: string, refresco: number, alCambiarTurnos: () => void) {
  const [datos, setDatos] = useState<{ desde: string; turnos: TurnoLista[] } | null>(null);
  const ultimo = useRef<number | null>(null);
  const avisar = useRef(alCambiarTurnos);
  avisar.current = alCambiarTurnos;
  useEffect(() => {
    if (!activo || !desde || !hasta) return;
    let vigente = true;
    const leer = () => {
      if (document.visibilityState !== 'visible') return;
      cargarListaAutomatica(desde, hasta)
        .then((l) => {
          if (!vigente) return;
          setDatos({ desde, turnos: l && l.modo !== 'off' ? l.turnos || [] : [] });
          // El servidor ha metido o sacado a alguien con la pantalla abierta: se recarga la agenda.
          const cambio = Number(l?.ultimoCambio || 0);
          if (ultimo.current !== null && cambio !== ultimo.current) avisar.current();
          ultimo.current = cambio;
        })
        // Si falla se queda lo último leído, con su hora: no se enseña «nadie apuntado».
        .catch(() => undefined);
    };
    leer();
    const t = window.setInterval(leer, CADA_MS);
    document.addEventListener('visibilitychange', leer);
    return () => {
      vigente = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', leer);
    };
  }, [activo, desde, hasta, refresco]);
  return datos?.desde === desde ? datos.turnos : null;
}

type Fila = { nombre: string; marcas: string[]; cuando?: string };

function Lista({ titulo, tono, filas }: { titulo: string; tono: string; filas: Fila[] }) {
  if (!filas.length) return null;
  return (
    <div className={`ah-lista ah-lista--${tono}`}>
      <h5>{titulo} · {filas.length}</h5>
      <ul>
        {filas.map((f, i) => (
          <li key={`${f.nombre}${i}`}>
            <span>{f.nombre}</span>
            {f.marcas.map((m) => <em key={m}>{m}</em>)}
            {f.cuando && <small>{f.cuando}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const marcas = (n: { invitado: boolean; nuevo?: boolean }) => [n.nuevo ? 'Nuevo' : '', n.invitado ? 'Invitado' : ''].filter(Boolean);

type Props = { turnos: TurnoLista[] | null; fecha: string };

/** Turnos que todavía no existen en la app (p. ej. un Intensivo sin preparar). Los demás ya tienen a los niños dentro. */
export function ApuntadosAimHarder({ turnos, fecha }: Props) {
  const sinTurno = apuntadosDelDia(turnos, fecha).filter((t) => !t.sesionId && t.apuntados > 0);
  if (!sinTurno.length) return null;
  return (
    <section className="ah-ap" aria-label="Apuntados sin turno en la app">
      <h4>Apuntados en AimHarder, turno sin crear</h4>
      {sinTurno.map((t) => (
        <details open key={`${t.hora}${t.modalidad}`}>
          <summary>
            <span>
              <strong>{NOMBRE[t.modalidad] || t.modalidad} {t.hora}</strong>
              <small>{textoLeido(t.leidoAt, Date.now())}</small>
            </span>
            <b>{t.apuntados} {t.apuntados === 1 ? 'apuntado' : 'apuntados'}</b>
          </summary>
          <Lista titulo="Apuntados" tono="ok" filas={(t.ninos || []).map((n) => ({ nombre: n.nombre, marcas: marcas(n) }))} />
        </details>
      ))}
    </section>
  );
}
