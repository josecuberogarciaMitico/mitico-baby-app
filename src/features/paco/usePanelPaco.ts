import { useCallback, useEffect, useRef, useState } from 'react';
import { canceladosPendientes, type CanceladoAimHarder } from '../agenda/canceladosAimHarderLogic';
import type { TurnoLista } from '../agenda/listaAutomaticaLogic';
import { agruparRepetidos, type NinoRepetido } from '../agenda/repetidosSemanaLogic';
import type { PreparadoGrande } from '../baby/pistaGrandeCache';
import { cargarPreparadosGrandeSemana } from '../../services/agenda/pistaGrandeService';
import { cargarCanceladosAimHarder, cargarRepetidosSemana } from '../../services/aimharder/canceladosAimHarderService';
import { refrescarPaco } from './pacoPendientes';

// Datos del panel de Paco: se leen una vez por semana abierta y los usan las dos
// vistas (la semana y el turno abierto).

export type DatosPanelPaco = {
  semana: string;
  hoyIso: string;
  turnos: TurnoLista[] | null;
  /** null = todavía no se ha podido leer: no se enseña un cero que no es verdad. */
  siguen: CanceladoAimHarder[] | null;
  repetidos: NinoRepetido[] | null;
  preparados: PreparadoGrande[] | null;
  recargar: () => Promise<void>;
};

const CADA_MS = 5 * 60 * 1000;

type Opciones = {
  activo: boolean;
  /** Lunes y domingo de la semana abierta. */
  semana: string;
  domingo: string;
  hoyIso: string;
  turnos: TurnoLista[] | null;
  refresco: number;
  /** Cambia al preparar altas: se vuelve a mirar lo de Altas / Test. */
  refrescoAltas: string;
};

export function usePanelPaco({ activo, semana, domingo, hoyIso, turnos, refresco, refrescoAltas }: Opciones): DatosPanelPaco {
  const [datos, setDatos] = useState<Pick<DatosPanelPaco, 'semana' | 'siguen' | 'repetidos' | 'preparados'>>({ semana: '', siguen: null, repetidos: null, preparados: null });
  const vuelta = useRef(0);

  const recargar = useCallback(async () => {
    if (!activo || !semana || !domingo) return;
    const mia = ++vuelta.current;
    const desde = hoyIso > semana ? hoyIso : semana;
    const pasada = domingo < hoyIso;
    // Cada lectura va por su cuenta: si una falla, las demás se enseñan igual.
    const o = <T,>(p: Promise<T>) => p.catch(() => null);
    const [siguen, repetidos, preparados] = await Promise.all([
      pasada ? [] : o(cargarCanceladosAimHarder(desde, domingo).then((f) => canceladosPendientes(f, hoyIso))),
      pasada ? [] : o(cargarRepetidosSemana(desde, domingo).then(agruparRepetidos)),
      o(cargarPreparadosGrandeSemana(semana, domingo)),
    ]);
    if (mia === vuelta.current) setDatos({ semana, siguen, repetidos, preparados });
  }, [activo, semana, domingo, hoyIso]);

  useEffect(() => {
    const leer = () => void (document.visibilityState === 'visible' && recargar());
    void recargar();
    const t = window.setInterval(leer, CADA_MS);
    document.addEventListener('visibilitychange', leer);
    return () => {
      vuelta.current++;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', leer);
    };
  }, [recargar, refresco]);

  // Al actualizar o pegar un listado se vuelve a mirar (también prepara las altas nuevas).
  const ultimo = useRef(`${refresco}|${refrescoAltas}`);
  useEffect(() => {
    const ahora = `${refresco}|${refrescoAltas}`;
    if (ultimo.current === ahora) return;
    ultimo.current = ahora;
    void refrescarPaco();
  }, [refresco, refrescoAltas]);

  const vale = datos.semana === semana;
  return {
    semana, hoyIso, turnos, recargar,
    siguen: vale ? datos.siguen : null,
    repetidos: vale ? datos.repetidos : null,
    preparados: vale ? datos.preparados : null,
  };
}
