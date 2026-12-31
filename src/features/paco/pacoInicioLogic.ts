// Portada de Paco en el orbe (30/12, Jose): lo pendiente arriba y su ayuda por temas. Lógica pura.
// Aquí solo entra lo que Paco ya sabe hacer: cada acción usa una herramienta que existe.
import { TEXTO_FALTAN_CONFIRMAR, TEXTO_PROPONER_COLOCAR } from '../pacoAcciones/pacoAvisosAutomaticosLogic';

export type DestinoPaco = 'agenda' | 'administracion' | 'secretaria' | 'intensivos';

export type AccionPaco = { titulo: string; detalle?: string } & (
  | { tipo: 'consulta'; texto: string } // va directa a quien consulta los datos
  | { tipo: 'mensaje'; texto: string } // como si Jose lo escribiera
  | { tipo: 'escribir'; texto: string } // deja la frase empezada
  | { tipo: 'ir'; destino: DestinoPaco }
);

export type TemaPaco = { id: string; titulo: string; detalle: string; acciones: AccionPaco[] };

export const TEMAS_PACO: TemaPaco[] = [
  {
    id: 'dia',
    titulo: 'Hoy y mañana',
    detalle: 'Resumen y material',
    acciones: [
      { tipo: 'consulta', titulo: 'Resumen de hoy', texto: 'Dame un resumen operativo de hoy: turnos, grupos, entrenadores y lo que falte por resolver.' },
      { tipo: 'consulta', titulo: 'Grupos de mañana', texto: '¿Qué grupos tengo mañana, con entrenador, pista y si están confirmados?' },
      { tipo: 'consulta', titulo: 'Camisetas y chaquetas', detalle: 'Las que hay que llevar esta semana', texto: '¿Cuántas camisetas y chaquetas hay que entregar de hoy al domingo, por día?' },
    ],
  },
  {
    id: 'grupos',
    titulo: 'Grupos',
    detalle: 'Colocar y publicar',
    acciones: [
      { tipo: 'consulta', titulo: 'Colocar a los que no tienen grupo', detalle: 'Propone el sitio y tú confirmas', texto: TEXTO_PROPONER_COLOCAR },
      { tipo: 'ir', titulo: 'Cancelados y lista de espera', detalle: 'En Entrenamientos', destino: 'agenda' },
      { tipo: 'consulta', titulo: 'Publicar los grupos de mañana', detalle: 'Los prepara y tú confirmas', texto: 'Prepara la publicación de los grupos de mañana que aún no estén publicados y estén completos. Dime cuáles no se pueden y por qué.' },
      { tipo: 'consulta', titulo: 'Grupos sin confirmar', detalle: 'Qué entrenador falta', texto: TEXTO_FALTAN_CONFIRMAR },
    ],
  },
  {
    id: 'ninos',
    titulo: 'Niños',
    detalle: 'Ficha y cambios',
    acciones: [
      { tipo: 'mensaje', titulo: 'Niños sin grupo o sin nivel', texto: 'Niños sin grupo o sin nivel' },
      { tipo: 'escribir', titulo: 'Cómo va un niño', detalle: 'Escribe su nombre', texto: '¿Cómo va ' },
      { tipo: 'escribir', titulo: 'Buscar grupo para un niño', detalle: 'Escribe nombre, o edad y nivel', texto: '¿Qué grupo encaja mejor para ' },
      { tipo: 'escribir', titulo: 'Cambiar de turno en Baby', detalle: 'Nombre, día y hora', texto: 'Pasa a ' },
      { tipo: 'escribir', titulo: 'Guardar una nota de un niño', detalle: 'Te la recuerda cuando salga', texto: 'Apunta una nota del niño ' },
    ],
  },
  {
    id: 'altas',
    titulo: 'Altas test',
    detalle: 'Enviar y validar',
    acciones: [
      { tipo: 'consulta', titulo: 'Cómo van las altas', detalle: 'Sin enviar, esperando y respondidas', texto: '¿Cómo están las altas y tests de nivel?' },
      { tipo: 'escribir', titulo: 'Crear un alta', detalle: 'Nombre, edad y teléfono', texto: 'Crea un alta de test para ' },
      { tipo: 'ir', titulo: 'Abrir Altas / Test', destino: 'administracion' },
    ],
  },
  {
    id: 'entrenadores',
    titulo: 'Entrenadores',
    detalle: 'Disponibilidad',
    acciones: [
      { tipo: 'consulta', titulo: 'Quién no ha contestado', detalle: 'Disponibilidad de la semana que viene', texto: '¿Qué entrenadores no han contestado la disponibilidad de la semana que viene?' },
      { tipo: 'mensaje', titulo: 'Preparar la disponibilidad', detalle: 'Te la enseña antes de enviarla', texto: 'Prepara la disponibilidad de la semana que viene' },
      { tipo: 'consulta', titulo: '¿Llegamos la semana que viene?', detalle: 'Entrenadores para todos los grupos', texto: '¿Es viable la semana que viene? Revisa si salen todos los grupos con los entrenadores disponibles.' },
      { tipo: 'consulta', titulo: 'A quién no le llegan los avisos', texto: '¿Qué entrenadores no tienen activados los avisos o no les han llegado estos días?' },
    ],
  },
  {
    id: 'reportes',
    titulo: 'Reportes',
    detalle: 'Pendientes y niveles',
    acciones: [
      { tipo: 'consulta', titulo: 'Reportes pendientes', detalle: 'Por entrenador', texto: '¿Qué reportes están pendientes de los últimos 7 días, por entrenador?' },
      { tipo: 'mensaje', titulo: 'Cambios de nivel por revisar', texto: '¿Hay cambios de nivel que tenga que revisar?' },
      { tipo: 'escribir', titulo: 'Últimos reportes de un niño', detalle: 'Escribe su nombre', texto: '¿Qué dicen los últimos reportes de ' },
    ],
  },
  {
    id: 'intensivos',
    titulo: 'Intensivos',
    detalle: 'Recuperaciones',
    acciones: [
      { tipo: 'consulta', titulo: 'Cómo van los intensivos', detalle: 'Qué días faltan por preparar', texto: '¿Cómo van los intensivos en curso y próximos, y qué días faltan por preparar?' },
      { tipo: 'consulta', titulo: 'Recuperaciones pendientes', texto: '¿Qué recuperaciones de intensivos están pendientes?' },
    ],
  },
  {
    id: 'tareas',
    titulo: 'Tareas',
    detalle: 'Secretaría y avisos',
    acciones: [
      { tipo: 'ir', titulo: 'Abrir Secretaría', detalle: 'Tareas y notas', destino: 'secretaria' },
      { tipo: 'escribir', titulo: 'Que me avise de algo', detalle: 'Te llega al móvil a esa hora', texto: 'Recuérdame mañana a las 10:00 ' },
      { tipo: 'escribir', titulo: 'Apuntar una tarea', texto: 'Apunta en Secretaría: ' },
    ],
  },
];

type Aviso = { id: string; tipo: string; created_at: string };

/** De cada tipo de aviso, solo el último: el parte de ayer ya no sirve. */
export function avisosVigentes<A extends Aviso>(avisos: A[]): A[] {
  const clave = (a: A) => (['PARTE_MANANA', 'DISPONIBILIDAD_MARTES', 'MATERIAL_FINDE'].includes(a.tipo) ? a.tipo : a.id);
  const ultimo = new Map<string, A>();
  for (const a of avisos) {
    const ya = ultimo.get(clave(a));
    if (!ya || Date.parse(a.created_at) > Date.parse(ya.created_at)) ultimo.set(clave(a), a);
  }
  return [...ultimo.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Al abrir uno se dan por leídos también los anteriores que ya no se enseñan. */
export function idsLeidosCon(aviso: Aviso, avisos: Aviso[]): string[] {
  const vigentes = new Set(avisosVigentes(avisos).map((a) => a.id));
  return [aviso.id, ...avisos.filter((a) => a.tipo === aviso.tipo && a.id !== aviso.id && !vigentes.has(a.id)).map((a) => a.id)];
}

/** Lunes y domingo de la semana de una fecha AAAA-MM-DD. */
export function semanaDe(iso: string): { lunes: string; domingo: string } {
  const dia = (n: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + n);
    return d.toISOString().slice(0, 10);
  };
  return { lunes: dia(0), domingo: dia(6) };
}

/** «hace 5 min», «hace 3 h», «ayer», «hace 4 días». */
export function haceCuanto(creado: string, ahora: number): string {
  const min = Math.max(0, Math.round((ahora - Date.parse(creado)) / 60000));
  if (!Number.isFinite(min)) return '';
  if (min < 60) return min < 2 ? 'ahora' : `hace ${min} min`;
  const horas = Math.round(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.round(horas / 24);
  return dias === 1 ? 'ayer' : `hace ${dias} días`;
}
