import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../config/supabase';
import { obtenerAccessTokenSupabaseApp } from '../auth/authService';
import { createSupabaseRestClient } from '../supabase/restClient';
import type { ListaAutomatica } from '../../features/agenda/listaAutomaticaLogic';
import type { IntensivoNuevos, ResultadoAltas } from '../../features/intensivos/intensivosNuevosLogic';
import type { DiaCurso } from '../../features/intensivos/intensivosSinCrearLogic';
import type { InscritoCurso } from '../../features/intensivos/novedadesIntensivosLogic';

// Lista automática de AimHarder (29/12): solo lectura del estado.
// Los niños los mete y saca el servidor (supabase/migrations/20261229_…).

const api = createSupabaseRestClient({
  supabaseUrl: SUPABASE_URL,
  publishableKey: SUPABASE_ANON_KEY,
  getAccessToken: obtenerAccessTokenSupabaseApp,
});

export function cargarListaAutomatica(desde?: string, hasta?: string) {
  return api.rpcJson<ListaAutomatica>('lista_automatica_app', desde && hasta ? { p_desde: desde, p_hasta: hasta } : {});
}

/** Solo lectura: apuntados en AimHarder que no están en su intensivo. */
export function cargarIntensivosNuevos() {
  return api.rpcJson<IntensivoNuevos[]>('intensivos_nuevos_app', {});
}

/** La misma función que usa «Volcar listado»: deja el Alta/Test preparada, no la envía. */
export function prepararAltasIntensivo(intensivoId: string, nombres: string[]) {
  return api.rpcJson<ResultadoAltas>('preparar_altas_test_app', { p_intensivo_id: intensivoId, p_nombres: nombres });
}

/** Días de los cursos desde `desde` y quién está inscrito en ellos. */
export async function cargarDiasEInscritos(desde: string): Promise<{ dias: DiaCurso[]; inscritos: InscritoCurso[] }> {
  const dias = await api.query<DiaCurso>('v_intensivo_dias_app', 'select=intensivo_id,fecha,hora_inicio,hora_fin&order=fecha.asc');
  const ids = [...new Set(dias.filter((d) => d.fecha.slice(0, 10) >= desde).map((d) => d.intensivo_id))];
  const inscritos = ids.length
    ? await api.query<InscritoCurso>('v_intensivo_alumnos_app', `select=intensivo_id,intensivo,alumno_id,alumno&intensivo_id=in.(${ids.join(',')})&order=alumno.asc`)
    : [];
  return { dias, inscritos };
}
