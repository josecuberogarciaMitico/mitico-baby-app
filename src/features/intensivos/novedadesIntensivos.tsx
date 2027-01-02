import { useEffect, useSyncExternalStore } from 'react';
import { cargarDiasEInscritos, cargarIntensivosNuevos, cargarListaAutomatica, prepararAltasIntensivo } from '../../services/aimharder/listaAutomaticaService';
import type { TurnoLista } from '../agenda/listaAutomaticaLogic';
import { altasPorPreparar, type IntensivoNuevos } from './intensivosNuevosLogic';
import { intensivosSinCrear, type DiaCurso } from './intensivosSinCrearLogic';
import { canceladosDeIntensivos, claveVisto, nuevosPorHacer, textoNovedades, yaContadosEnAltas, type CanceladoIntensivo, type InscritoCurso } from './novedadesIntensivosLogic';

// 31/12 (Jose): una sola lectura para el menú, el orbe e Intensivos. Empieza al abrir la app:
// ahí mismo se deja creada el Alta/Test de los nuevos, sin tener que entrar en Intensivos. No envía nada.

export type NovedadesIntensivos = {
  nuevos: IntensivoNuevos[];
  cancelados: CanceladoIntensivo[];
  turnos: TurnoLista[];
  total: number;
  texto: string;
  enAltas: number;
};

const CADA_MS = 5 * 60 * 1000;
const DIAS_LEIDOS = 13;
const VISTOS = 'mitico_intensivos_cancelados_vistos_v1';
const fechaMadrid = (mas: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date(Date.now() + mas * 864e5));

let estado: NovedadesIntensivos = { nuevos: [], cancelados: [], turnos: [], total: 0, texto: '', enAltas: 0 };
let crudo: { nuevos: IntensivoNuevos[]; turnos: TurnoLista[]; dias: DiaCurso[]; inscritos: InscritoCurso[] } = { nuevos: [], turnos: [], dias: [], inscritos: [] };
const oyentes = new Set<() => void>();
const hechos = new Set<string>();
/** Por qué no se ha podido preparar un alta, por nombre. */
export const motivosAlta = new Map<string, string>();

function leerVistos(): Set<string> {
  try {
    const hoy = fechaMadrid(0);
    return new Set((JSON.parse(localStorage.getItem(VISTOS) || '[]') as string[]).filter((k) => k.slice(0, 10) >= hoy));
  } catch {
    return new Set();
  }
}

function publicar() {
  const cancelados = canceladosDeIntensivos(crudo.turnos, crudo.dias, crudo.inscritos, leerVistos());
  const nuevos = nuevosPorHacer(crudo.nuevos).length;
  const sinCrear = intensivosSinCrear(crudo.turnos, crudo.dias).sinCrear.length;
  estado = {
    nuevos: crudo.nuevos,
    turnos: crudo.turnos,
    cancelados,
    total: nuevos + cancelados.length + sinCrear,
    texto: textoNovedades(nuevos, cancelados.length, sinCrear),
    enAltas: yaContadosEnAltas(crudo.nuevos),
  };
  oyentes.forEach((f) => f());
}

async function leerNuevos() {
  const datos = (await cargarIntensivosNuevos()) || [];
  const pendientes = altasPorPreparar(datos, hechos);
  if (!pendientes.length) return datos;
  try {
    for (const p of pendientes) {
      const r = await prepararAltasIntensivo(p.intensivoId, p.nombres);
      p.nombres.forEach((n) => hechos.add(`${p.intensivoId}|${n}`));
      [...(r?.falta_dato || []), ...(r?.revisar || [])].forEach((x) => motivosAlta.set(x.nombre.trim().toUpperCase(), x.motivo));
    }
  } catch {
    return datos; // Se ve igualmente quién es nuevo; el alta se vuelve a intentar en la siguiente lectura.
  }
  window.dispatchEvent(new Event('mitico:altas-updated'));
  return (await cargarIntensivosNuevos()) || datos;
}

let lectura: Promise<void> | null = null;
let otra = false;
/** Una lectura a la vez: nunca se piden dos altas del mismo niño. Si se pide durante otra, se repite al acabar. */
export function refrescarNovedadesIntensivos(): Promise<void> {
  if (lectura) {
    otra = true;
    return lectura;
  }
  lectura = (async () => {
    do {
      otra = false;
      // Cada lectura por su cuenta: si una falla, se queda lo último que se supo.
      const [nuevos, lista, curso] = await Promise.all([
        leerNuevos().catch(() => null),
        cargarListaAutomatica(fechaMadrid(0), fechaMadrid(DIAS_LEIDOS)).catch(() => null),
        cargarDiasEInscritos(fechaMadrid(0)).catch(() => null),
      ]);
      crudo = { nuevos: nuevos || crudo.nuevos, turnos: lista?.turnos || crudo.turnos, ...(curso || { dias: crudo.dias, inscritos: crudo.inscritos }) };
      publicar();
    } while (otra);
  })().finally(() => {
    lectura = null;
  });
  return lectura;
}

/** «Se queda»: no se vuelve a avisar de esos días en este aparato. */
export function dejarEnElCurso(c: CanceladoIntensivo) {
  try {
    localStorage.setItem(VISTOS, JSON.stringify([...leerVistos(), ...c.fechas.map((f) => claveVisto(c, f))]));
  } catch {
    // Sin almacenamiento: volverá a salir.
  }
  publicar();
}

let activos = 0;
let reloj = 0;
const alVolver = () => void (document.visibilityState === 'visible' && refrescarNovedadesIntensivos());

/** El menú la enciende al abrir la app; los demás solo miran. */
export function useNovedadesIntensivos(encender = false): NovedadesIntensivos {
  useEffect(() => {
    if (!encender) return;
    if (++activos === 1) {
      void refrescarNovedadesIntensivos();
      reloj = window.setInterval(alVolver, CADA_MS);
      document.addEventListener('visibilitychange', alVolver);
    }
    return () => {
      if (--activos) return;
      window.clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
      crudo = { nuevos: [], turnos: [], dias: [], inscritos: [] };
      publicar();
    };
  }, [encender]);
  return useSyncExternalStore((f) => { oyentes.add(f); return () => void oyentes.delete(f); }, () => estado);
}

let directo = false;
/** Al tocar el número del menú o la línea del orbe, Intensivos se abre en el aviso. */
export const irANovedades = () => void (directo = estado.total > 0);
export const quedaIrANovedades = () => directo;
export const tomarIrANovedades = () => {
  const d = directo;
  directo = false;
  return d;
};
