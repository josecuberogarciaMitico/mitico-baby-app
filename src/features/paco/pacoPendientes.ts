import { useEffect, useSyncExternalStore } from 'react';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { totalPorHacerAltas, type PrepararAltasResultado } from '../../core/enrolment/altasEnvio';
import { listarAvisosPaco, type AvisoPaco } from '../../lib/avisosPacoClient';
import { comprobarAltasRespondidasPaco, type PacoAvisoAlta } from '../../lib/pacoClient';
import { cargarChats, type WaChat } from '../../lib/whatsappBandejaClient';
import { cargarCanceladosAimHarder, cargarRepetidosSemana } from '../../services/aimharder/canceladosAimHarderService';
import { cargarIntensivosNuevos, cargarListaAutomatica } from '../../services/aimharder/listaAutomaticaService';
import { obtenerAccessTokenSupabaseApp } from '../../services/auth/authService';
import { createSupabaseRestClient } from '../../services/supabase/restClient';
import { canceladosPendientes } from '../agenda/canceladosAimHarderLogic';
import type { ListaAutomatica } from '../agenda/listaAutomaticaLogic';
import { agruparRepetidos } from '../agenda/repetidosSemanaLogic';
import type { IntensivoNuevos } from '../intensivos/intensivosNuevosLogic';
import { chatsParaAprobar } from '../pacoAcciones/paraAprobarLogic';
import { esperaPorTurno, filasPaco, repartirAvisos } from './pacoPantallaLogic';

// 30/12 (Jose): una sola lectura de lo pendiente para el menú, Entrenamientos y la
// pantalla de Paco. Aquí no se quita, añade ni envía nada. La única llamada que
// escribe es preparar_altas_test_app, la misma que ya hacía Entrenamientos: deja
// preparada el alta de los niños nuevos, sin enviarla.

export type PacoPendientes = {
  cargado: boolean;
  /** null = la lectura automática no está encendida o ha fallado. */
  lista: ListaAutomatica | null;
  /** null = no se ha podido leer: no se puede decir «ninguna baja». */
  cancelados: number | null;
  repetidos: number;
  altas: PrepararAltasResultado | null;
  intensivos: IntensivoNuevos[];
  chats: WaChat[];
  respondidas: PacoAvisoAlta[];
  avisos: AvisoPaco[];
};

const VACIO: PacoPendientes = {
  cargado: false, lista: null, cancelados: null, repetidos: 0, altas: null, intensivos: [], chats: [], respondidas: [], avisos: [],
};
const CADA_MS = 3 * 60 * 1000;

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

let estado = VACIO;
let opciones = { jefe: false, soloLectura: true };
let enCurso: Promise<void> | null = null;
let otraVez = false;
/** El servidor aún no tiene la lectura automática: no se le pregunta más hasta volver a abrir la app. */
let sinLectura = false;
const oyentes = new Set<() => void>();

const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

function poner(cambios: Partial<PacoPendientes>) {
  estado = { ...estado, ...cambios };
  oyentes.forEach((f) => f());
}

async function leerTodo() {
  const hoy = hoyMadrid();
  const { jefe, soloLectura } = opciones;
  // Cada lectura va por su cuenta: si una falla, las demás se enseñan igual.
  const o = <T,>(p: Promise<T>, siFalla: T) => p.catch(() => siFalla);
  const [lista, cancelados, repetidos, altas, intensivos, chats, respondidas, avisos] = await Promise.all([
    sinLectura ? null : cargarListaAutomatica().catch((e: { status?: number }) => {
      sinLectura = e?.status === 404;
      return null;
    }),
    o<number | null>(cargarCanceladosAimHarder(hoy).then((f) => canceladosPendientes(f, hoy).length), null),
    o(cargarRepetidosSemana(hoy).then((f) => agruparRepetidos(f).length), estado.repetidos),
    soloLectura ? null : o<PrepararAltasResultado | null>(api.rpcJson<PrepararAltasResultado>('preparar_altas_test_app', {}), estado.altas),
    sinLectura ? [] : o(cargarIntensivosNuevos().then((x) => x || []), estado.intensivos),
    jefe ? o(cargarChats().then((r) => chatsParaAprobar(r.chats)), estado.chats) : [],
    jefe ? o(comprobarAltasRespondidasPaco(), estado.respondidas) : [],
    jefe ? o(listarAvisosPaco(), estado.avisos) : [],
  ]);
  poner({ cargado: true, lista: lista?.turnos ? lista : null, cancelados, repetidos, altas, intensivos, chats, respondidas, avisos });
}

/** Vuelve a leer. Si ya había una lectura en marcha, hace otra al terminar. */
export function refrescarPaco(): Promise<void> {
  if (enCurso) {
    otraVez = true;
    return enCurso;
  }
  enCurso = (async () => {
    do {
      otraVez = false;
      await leerTodo();
    } while (otraVez);
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

export function quitarAvisosDeLaVista(ids: string[]) {
  poner({ avisos: estado.avisos.filter((a) => !ids.includes(a.id)) });
}

export function usePacoPendientes() {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => estado
  );
}

/** Lo pendiente ya ordenado en líneas. */
export function resumenPaco(p: PacoPendientes) {
  const espera = esperaPorTurno(p.lista);
  const conEspera = espera.filter((t) => t.esperan > 0);
  const { piden, saber, sobran } = repartirAvisos(p.avisos, p.cancelados !== null);
  const filas = filasPaco({
    esperan: conEspera.reduce((n, t) => n + t.esperan, 0),
    turnosEspera: conEspera.length,
    mensajes: p.chats.length,
    cancelados: p.cancelados || 0,
    repetidos: p.repetidos,
    altas: totalPorHacerAltas(p.altas),
    intensivos: p.intensivos.reduce((n, i) => n + i.nuevos.length, 0),
    testsContestados: p.respondidas.length,
  });
  return { espera, piden, saber, sobran, filas, total: filas.length + piden.length };
}

/** Lo mantiene al día mientras la app está abierta. Se usa una sola vez, en el menú. */
export function useVigilarPaco(jefe: boolean, soloLectura: boolean) {
  useEffect(() => {
    opciones = { jefe, soloLectura };
    const leer = () => void (document.visibilityState === 'visible' && refrescarPaco());
    leer();
    const t = window.setInterval(leer, CADA_MS);
    document.addEventListener('visibilitychange', leer);
    window.addEventListener('mitico:altas-updated', leer);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', leer);
      window.removeEventListener('mitico:altas-updated', leer);
      estado = VACIO;
    };
  }, [jefe, soloLectura]);
}
