import {
  evaluarAimHarder,
  evaluarAvisos,
  evaluarCopias,
  evaluarIa,
  evaluarSalud,
  evaluarTarea,
  periodoSegundos,
  peorColor,
  type SaludResumen,
  type SaludTarea,
} from '../../../src/features/salud/saludLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const AHORA = new Date('2026-12-05T10:00:00Z');
const hace = (min: number) => new Date(AHORA.getTime() - min * 60000).toISOString();

function base(): SaludResumen {
  return {
    generado_at: AHORA.toISOString(),
    copias: { ultima_ok: null, ultimas: [] },
    tareas: [],
    llamadas: { total: 0, errores: 0, ultimo_error: null, desde: null },
    aimharder: {
      peticiones_1h: 10, peticiones_24h: 400, limite_1h: 60, limite_24h: 850, ultima_peticion: hace(2),
      barridos: [{ tipo: 'clientes', estado: 'completado', ultimo_error: null, terminado: hace(60), actualizado: hace(60) }],
      cola_pendientes: 0, cola_mas_antigua: null,
    },
    avisos: { push_enviadas: 10, push_fallidas: 0, push_sin_movil: 0, push_ultimo_fallo: null, paco_enviados: 3, paco_sin_enviar: 0, whatsapp_enviados: 2, whatsapp_fallidos: 0 },
    ia: { eventos_24h: 0, ultimos: [], alguna_vez: false },
  };
}

const tarea = (t: Partial<SaludTarea>): SaludTarea => ({
  nombre: 'paco_tick_5min', cada: '*/5 * * * *', activa: true, ultima: hace(3), ultimo_estado: 'succeeded',
  ejecuciones_24h: 288, fallos_24h: 0, fallos_7d: 0, ultimo_fallo: null, ultimo_fallo_motivo: null, ...t,
});

test('salud: periodo de los horarios de pg_cron', () => {
  equal(periodoSegundos('30 seconds'), 30, '30 segundos');
  equal(periodoSegundos('* * * * *'), 60, 'cada minuto');
  equal(periodoSegundos('*/5 * * * *'), 300, 'cada 5 min');
  equal(periodoSegundos('5 * * * *'), 3600, 'cada hora');
  equal(periodoSegundos('17 4 * * *'), 86400, 'cada día');
  equal(periodoSegundos('0 11,12 * * 2'), 7 * 86400, 'los martes');
  equal(periodoSegundos('raro'), null, 'desconocido');
});

test('salud: peor color ignora «sin datos»', () => {
  equal(peorColor(['gris', 'verde']), 'verde', 'verde gana a gris');
  equal(peorColor(['verde', 'ambar', 'gris']), 'ambar', 'ámbar');
  equal(peorColor(['ambar', 'rojo']), 'rojo', 'rojo');
  equal(peorColor(['gris']), 'gris', 'solo gris');
});

test('salud: copias', () => {
  equal(evaluarCopias(base(), AHORA).color, 'gris', 'sin copias → sin datos');
  const r = base();
  r.copias = { ultima_ok: hace(8 * 60), ultimas: [{ created_at: hace(8 * 60), estado: 'ok', tamano_bytes: 5_000_000, detalle: 'run 1' }] };
  equal(evaluarCopias(r, AHORA).color, 'verde', 'copia de esta noche');
  r.copias.ultima_ok = hace(30 * 60);
  r.copias.ultimas = [{ created_at: hace(30 * 60), estado: 'ok', tamano_bytes: null, detalle: null }];
  equal(evaluarCopias(r, AHORA).color, 'rojo', 'más de 26 h sin copia');
  r.copias = { ultima_ok: hace(32 * 60), ultimas: [{ created_at: hace(8 * 60), estado: 'fallo', tamano_bytes: null, detalle: 'sin conexión' }] };
  equal(evaluarCopias(r, AHORA).color, 'rojo', 'la última falló');
  r.copias = { ultima_ok: null, ultimas: [{ created_at: hace(8 * 60), estado: 'fallo', tamano_bytes: null, detalle: null }] };
  equal(evaluarCopias(r, AHORA).resumen.includes('nunca'), true, 'ninguna buena');
});

test('salud: tareas automáticas', () => {
  equal(evaluarTarea(tarea({}), AHORA).color, 'verde', 'al día');
  equal(evaluarTarea(tarea({ ultima: hace(45) }), AHORA).color, 'rojo', 'cada 5 min y lleva 45 → parada');
  equal(evaluarTarea(tarea({ nombre: 'aimharder_sync_tick', cada: '30 seconds', ultima: hace(5) }), AHORA).color, 'verde', '30 s con 5 min de margen');
  equal(evaluarTarea(tarea({ cada: '17 4 * * *', ultima: hace(25 * 60) }), AHORA).color, 'verde', 'diaria con 25 h aún vale');
  equal(evaluarTarea(tarea({ cada: '17 4 * * *', ultima: hace(27 * 60) }), AHORA).color, 'rojo', 'diaria con 27 h → parada');
  equal(evaluarTarea(tarea({ fallos_24h: 2, ultimo_fallo_motivo: 'job startup timeout' }), AHORA).color, 'ambar', 'fallos sueltos hoy');
  equal(evaluarTarea(tarea({ ultimo_estado: 'failed' }), AHORA).color, 'rojo', 'la última falló');
  equal(evaluarTarea(tarea({ ultimo_estado: 'running' }), AHORA).color, 'verde', 'ejecutándose ahora no es fallo');
  equal(evaluarTarea(tarea({ ultimo_estado: 'starting' }), AHORA).color, 'verde', 'arrancando no es fallo');
  equal(evaluarTarea(tarea({ activa: false }), AHORA).color, 'gris', 'apagada');
  equal(evaluarTarea(tarea({ ultima: null }), AHORA).color, 'gris', 'nunca ejecutada');
  equal(evaluarTarea(tarea({ fallos_7d: 2, ultimo_fallo: hace(3 * 1440) }), AHORA).color, 'verde', 'fallos de la semana no alarman');
});

test('salud: AimHarder', () => {
  equal(evaluarAimHarder(base(), AHORA).color, 'verde', 'normal');
  const r = base();
  r.aimharder.peticiones_24h = 850;
  r.aimharder.cola_pendientes = 290;
  equal(evaluarAimHarder(r, AHORA).color, 'verde', 'tope de consultas y cola no son error');
  r.aimharder.barridos = [{ tipo: 'clientes', estado: 'en_curso', ultimo_error: 'HTTP 503, se reintenta', terminado: null, actualizado: hace(5) }];
  equal(evaluarAimHarder(r, AHORA).color, 'ambar', 'reintentando');
  r.aimharder.barridos[0].estado = 'error';
  equal(evaluarAimHarder(r, AHORA).color, 'rojo', 'barrido con error');
});

test('salud: avisos sin enviar', () => {
  equal(evaluarAvisos(base(), AHORA).color, 'verde', 'todo enviado');
  const r = base();
  r.avisos.push_sin_movil = 4;
  equal(evaluarAvisos(r, AHORA).color, 'verde', 'sin móvil activado no es fallo');
  r.avisos.push_fallidas = 2;
  equal(evaluarAvisos(r, AHORA).color, 'ambar', 'push fallidas');
  r.avisos.whatsapp_fallidos = 1;
  equal(evaluarAvisos(r, AHORA).color, 'rojo', 'WhatsApp a familias que no salió');
});

test('salud: IA', () => {
  equal(evaluarIa(base(), AHORA).color, 'gris', 'sin registro todavía');
  const r = base();
  r.ia = { alguna_vez: true, eventos_24h: 0, ultimos: [] };
  equal(evaluarIa(r, AHORA).color, 'verde', 'registrando y sin fallos');
  r.ia = { alguna_vez: true, eventos_24h: 3, ultimos: [{ created_at: hace(10), origen: 'mitico-paco-padres', tipo: 'ia_respaldo', detalle: 'gemini timeout' }] };
  equal(evaluarIa(r, AHORA).color, 'ambar', 'algún fallo');
});

test('salud: resumen general', () => {
  const r = base();
  r.tareas = [tarea({})];
  const s = evaluarSalud(r, AHORA);
  equal(s.bloques.length, 5, 'cinco bloques');
  equal(s.color, 'verde', 'sin copia ni IA registrada pero lo demás bien → verde');
  r.tareas = [tarea({ ultima: hace(60) })];
  equal(evaluarSalud(r, AHORA).color, 'rojo', 'una tarea parada pone el panel en rojo');
});
