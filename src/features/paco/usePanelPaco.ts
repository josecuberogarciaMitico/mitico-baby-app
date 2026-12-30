import { useCallback, useEffect, useRef, useState } from 'react';
import { canceladosPendientes, type CanceladoAimHarder } from '../agenda/canceladosAimHarderLogic';
import type { TurnoLista } from '../agenda/listaAutomaticaLogic';
import { agruparRepetidos, type NinoRepetido } from '../agenda/repetidosSemanaLogic';
import type { PreparadoGrande } from '../baby/pistaGrandeCache';
import { cargarPreparadosGrandeSemana } from '../../services/agenda/pistaGrandeService';
import { cargarCanceladosAimHarder, cargarRepetidosSemana } from '../../services/aimharder/canceladosAimHarderService';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { totalPorHacerAltas, type PrepararAltasResultado } from '../../core/enrolment/altasEnvio';
import { obtenerAccessTokenSupabaseApp } from '../../services/auth/authService';
import { createSupabaseRestClient } from '../../services/supabase/restClient';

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
  /** Altas / Test por hacer, en total (no solo las de la semana). */
  altas: number;
  /** Quiénes son: de aquí salen las de la semana. */
  altasDetalle: PrepararAltasResultado | null;
  recargar: () => Promise<void>;
};

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

const CADA_MS = 5 * 60 * 1000;

type Opciones = {
  activo: boolean;
  /** Lunes y domingo de la semana abierta. */
  semana: string;
  domingo: string;
  hoyIso: string;
  turnos: TurnoLista[] | null;
  refresco: number;
  soloLectura: boolean;
  /** Cambia al preparar altas: se vuelve a mirar lo de Altas / Test. */
  refrescoAltas: string;
};

export function usePanelPaco({ activo, semana, domingo, hoyIso, turnos, refresco, soloLectura, refrescoAltas }: Opciones): DatosPanelPaco {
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

  // La misma llamada que ya hacía el aviso de Altas test: el servidor deja preparada
  // el alta de los niños nuevos de los listados. No envía nada.
  const [altasDetalle, setAltasDetalle] = useState<PrepararAltasResultado | null>(null);
  useEffect(() => {
    if (!activo || soloLectura) return;
    let vigente = true;
    const mirar = () => {
      if (document.visibilityState !== 'visible') return;
      api.rpcJson<PrepararAltasResultado>('preparar_altas_test_app', {})
        .then((r) => void (vigente && setAltasDetalle(r)))
        .catch(() => undefined);
    };
    mirar();
    const t = window.setInterval(mirar, 3 * 60 * 1000);
    document.addEventListener('visibilitychange', mirar);
    window.addEventListener('mitico:altas-updated', mirar);
    return () => {
      vigente = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', mirar);
      window.removeEventListener('mitico:altas-updated', mirar);
    };
  }, [activo, soloLectura, refresco, refrescoAltas]);

  const vale = datos.semana === semana;
  return {
    semana, hoyIso, turnos, altas: totalPorHacerAltas(altasDetalle), altasDetalle, recargar,
    siguen: vale ? datos.siguen : null,
    repetidos: vale ? datos.repetidos : null,
    preparados: vale ? datos.preparados : null,
  };
}
