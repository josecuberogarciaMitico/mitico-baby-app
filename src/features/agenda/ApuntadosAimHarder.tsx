import { useEffect, useState } from 'react';
import { cargarListaAutomatica } from '../../services/aimharder/listaAutomaticaService';
import { apuntadosDelDia, resumenTurno, textoCuando, textoLeido, type TurnoLista } from './listaAutomaticaLogic';
import './ApuntadosAimHarder.css';

// 30/12 (Jose): Entrenamientos como espejo de AimHarder: apuntados, invitados,
// lista de espera y cancelados de cada turno, sin pulsar nada.
// Solo enseña: no mete ni saca niños ni crea sesiones.

const NOMBRE: Record<string, string> = { BABY: 'Baby', OCIO: 'Ocio', INTENSIVOS: 'Intensivo' };
const CADA_MS = 5 * 60 * 1000;

/** Turnos Baby, Ocio e Intensivos de la semana que se está viendo. null = todavía no se ha podido leer. */
export function useApuntadosSemana(activo: boolean, desde: string, hasta: string, refresco: number) {
  const [datos, setDatos] = useState<{ desde: string; turnos: TurnoLista[] } | null>(null);
  useEffect(() => {
    if (!activo || !desde || !hasta) return;
    let vigente = true;
    const leer = () => {
      if (document.visibilityState !== 'visible') return;
      cargarListaAutomatica(desde, hasta)
        .then((l) => vigente && setDatos({ desde, turnos: l && l.modo !== 'off' ? l.turnos || [] : [] }))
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

export function ApuntadosAimHarder({ turnos, fecha }: { turnos: TurnoLista[] | null; fecha: string }) {
  const delDia = apuntadosDelDia(turnos, fecha);
  if (!delDia.length) return null;
  return (
    <section className="ah-ap" aria-label="AimHarder">
      <h4>En AimHarder</h4>
      {delDia.map((t) => (
        <details open key={`${t.hora}${t.modalidad}`}>
          <summary>
            <span>
              <strong>{NOMBRE[t.modalidad] || t.modalidad} {t.hora}</strong>
              <small>{resumenTurno(t)}</small>
              <small>{textoLeido(t.leidoAt, Date.now())}</small>
            </span>
            <b>{t.apuntados} {t.apuntados === 1 ? 'apuntado' : 'apuntados'}</b>
          </summary>
          <Lista titulo="Apuntados" tono="ok" filas={(t.ninos || []).map((n) => ({ nombre: n.nombre, marcas: marcas(n) }))} />
          <Lista titulo="Lista de espera" tono="espera" filas={t.espera.map((n) => ({ nombre: n.nombre, marcas: marcas(n), cuando: textoCuando(n.desde) }))} />
          <Lista titulo="Cancelados" tono="cancelado" filas={(t.cancelados || []).map((n) => ({ nombre: n.nombre, marcas: marcas(n), cuando: textoCuando(n.cuando) }))} />
          {t.apuntados === 0 && <p>Nadie apuntado todavía.</p>}
        </details>
      ))}
    </section>
  );
}
