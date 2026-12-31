import {
  bajaDesde, cambiosDelPlan, mismoGrupo, planEntrenador, planJuntar, planListo, planNino, planPartir, sinColocar, tablaCurso,
  type DiaCurso, type InscritoCurso,
} from '../../../src/features/intensivos/cambiosCursoLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const nino = (id: string, nivel = 'A') => ({ alumno_id: id, alumno: `${id} TEST`, nivel });
const grupo = (id: string, nivel: string, ids: string, nombre = `Grupo ${id} · Nivel ${nivel}`) => ({
  grupo_id: id, nombre_grupo: nombre, nivel_grupo: nivel, pista: null, publicado: true, conEntrenador: true, entrenadorId: `e-${id[0]}`,
  alumnos: ids.split('').map((x) => nino(x, nivel)),
});
const dia = (n: number, grupos: DiaCurso['grupos']): DiaCurso => ({ diaId: `d${n}`, numero: n, fecha: `2027-01-0${n}`, sesionId: `s${n}`, grupos });
const curso = () => [1, 2, 3, 4].map((n) => dia(n, [grupo(`x${n}`, 'A', 'abcd'), grupo(`y${n}`, 'B', 'fghi')]));
const nadie = () => false;
const base = (dias: DiaCurso[], n: number, hasta: 'final' | 'dia' = 'final', conReporte: (d: string, a: string) => boolean = nadie) => ({ dias, diaId: `d${n}`, hasta, conReporte });

test('hasta el final: cambia desde el día abierto y no toca los anteriores', () => {
  const plan = planNino({ ...base(curso(), 2), nino: nino('a'), destino: 'y2' });
  equal(plan.map((l) => l.numero).join(), '2,3,4', 'días');
  equal(JSON.stringify(plan[2].cambio), JSON.stringify({ dia: 'Día 4', tipo: 'mover', alumno_id: 'a', origen: 'x4', destino: 'y4' }), 'cambio');
  equal(plan[0].texto, 'Grupo 1 → Grupo 2', 'texto');
});

test('solo este día: un único cambio', () => {
  equal(cambiosDelPlan(planNino({ ...base(curso(), 2, 'dia'), nino: nino('a'), destino: 'y2' })).length, 1, 'uno');
});

test('mismo grupo: por los niños, aunque el nombre sea otro', () => {
  const dias = curso();
  // El Día 3 los nombres están cruzados.
  dias[2] = dia(3, [grupo('p3', 'A', 'fghi', 'Grupo 1 · Nivel A'), grupo('q3', 'B', 'abcd', 'Grupo 2 · Nivel B')]);
  const plan = planNino({ ...base(dias, 2), nino: nino('a'), destino: 'y2' });
  equal(plan[1].cambio?.tipo === 'mover' && plan[1].cambio.destino, 'p3', 'va con f, g, h, i');
});

test('grupos distintos: pregunta y no deja guardar hasta elegir', () => {
  const dias = curso();
  dias[2] = dia(3, [grupo('p3', 'A', 'abfg'), grupo('q3', 'B', 'cdhi')]);
  const e = { ...base(dias, 2), nino: nino('a'), destino: 'y2' };
  const plan = planNino(e);
  equal(plan[1].estado, 'elige', 'pregunta');
  equal(planListo(plan), false, 'no se guarda');
  const elegido = planNino({ ...e, elecciones: { d3: 'q3' } });
  equal(planListo(elegido), true, 'ya se puede');
  equal(elegido[1].cambio?.tipo, 'mover', 'mueve ese día');
  equal(Boolean(elegido[1].opciones), true, 'se puede volver a elegir');
  equal(cambiosDelPlan(planNino({ ...e, elecciones: { d3: '-' } })).length, 2, 'ese día no cambia');
});

test('con reporte: ese día no se toca y empieza en el siguiente', () => {
  const plan = planNino({ ...base(curso(), 2, 'final', (d) => d === 'd2'), nino: nino('a'), destino: 'y2' });
  equal(plan.map((l) => l.estado).join(), 'reporte,cambia,cambia', 'estados');
  equal(planListo(planNino({ ...base(curso(), 2, 'dia', (d) => d === 'd2'), nino: nino('a'), destino: 'y2' })), false, 'solo ese día: nada que guardar');
});

test('entra tarde: se mete en los días que quedan; un día sin grupos se avisa', () => {
  const dias = curso();
  dias[3] = dia(4, []);
  const plan = planNino({ ...base(dias, 2), nino: nino('z'), destino: 'x2' });
  equal(plan.map((l) => l.estado).join(), 'cambia,cambia,sin_grupos', 'estados');
  equal(plan[0].cambio?.tipo, 'meter', 'meter');
});

test('grupo nuevo: cada día, y se salta donde ya está solo', () => {
  const dias = curso();
  dias[3] = dia(4, [grupo('x4', 'A', 'bcd'), grupo('n4', 'A', 'a'), grupo('y4', 'B', 'fghi')]);
  const plan = planNino({ ...base(dias, 3), nino: nino('a'), destino: 'nuevo' });
  equal(plan.map((l) => l.estado).join(), 'cambia,igual', 'estados');
  equal(plan[0].cambio?.tipo === 'grupo_nuevo' && plan[0].cambio.nombre, 'Grupo 3 · Nivel A', 'nombre');
});

test('partir y juntar', () => {
  const partir = planPartir({ ...base(curso(), 3), grupoId: 'x3', alumnos: ['a', 'b'] });
  equal(cambiosDelPlan(partir).length, 2, 'dos días');
  equal(planListo(planPartir({ ...base(curso(), 3), grupoId: 'x3', alumnos: ['a', 'b', 'c', 'd'] })), false, 'no se vacía un grupo');
  const juntar = planJuntar({ ...base(curso(), 3), quedaId: 'y3', saleId: 'x3' });
  equal(JSON.stringify(juntar[1].cambio), JSON.stringify({ dia: 'Día 4', tipo: 'juntar', origen: 'x4', destino: 'y4' }), 'juntar');
  equal(planJuntar({ ...base(curso(), 3, 'final', (d, a) => d === 'd3' && a === 'c'), quedaId: 'y3', saleId: 'x3' })[0].estado, 'reporte', 'con reporte no');
});

test('entrenador por días: se salta donde ya lo lleva', () => {
  const dias = curso();
  dias[3].grupos[0].entrenadorId = 'nuevo';
  const plan = planEntrenador({ ...base(dias, 2), grupoId: 'x2', entrenadorId: 'nuevo', excepcional: false });
  equal(plan.map((l) => l.estado).join(), 'cambia,cambia,igual', 'estados');
});

const inscritos: InscritoCurso[] = [...'abcdfghi'].map((x) => nino(x));

test('sin colocar: cuenta desde que se apunta y hasta que lo deja', () => {
  const lista = [...inscritos, { ...nino('z'), desde: '2027-01-03' }, { ...nino('w'), baja: '2027-01-03' }];
  const ids = (n: number) => sinColocar(curso()[n - 1], lista).map((x) => x.alumno_id).join('');
  equal(ids(2), 'w', 'día 2');
  equal(ids(3), 'z', 'día 3');
  equal(sinColocar(dia(1, []), lista).length, 0, 'día sin grupos');
});

test('deja el curso: desde el primer día en que no vino', () => {
  equal(bajaDesde(curso(), 'd2', nadie)?.desde, '2027-01-02', 'hoy');
  equal(bajaDesde(curso(), 'd2', (d) => d === 'd2')?.dias.join(), '3,4', 'hoy ya vino');
  equal(bajaDesde(curso(), 'd4', () => true), null, 'no quedan días');
});

test('tabla: marca el día del cambio, el que falta y quien recupera', () => {
  const dias = curso();
  dias[2] = dia(3, [grupo('x3', 'A', 'bcd'), grupo('y3', 'B', 'fghia')]);
  dias[3] = dia(4, [grupo('x4', 'A', 'bcdr'), grupo('y4', 'B', 'fgha')]);
  const filas = tablaCurso(dias, inscritos, (d, a) => d === 'd2' && a === 'b');
  const fila = (id: string) => filas.find((f) => f.alumno_id === id);
  equal(fila('a')?.celdas.map((c) => c.texto + (c.cambia ? '*' : '')).join(' '), '1 1 2* 2', 'cambia el Día 3');
  equal(fila('b')?.celdas.map((c) => c.texto).join(' '), '1 No 1 1', 'no viene');
  equal(fila('i')?.celdas[3].tipo, 'falta_grupo', 'sin colocar');
  equal(fila('r')?.recupera, true, 'recupera');
  equal(fila('r')?.celdas[0].tipo, 'fuera', 'solo su día');
});

test('mismo grupo: sin niños en común no se adivina', () => {
  const dias = curso();
  equal(mismoGrupo(dias[0].grupos[0], dias[0].grupos, [grupo('k', 'A', 'mno')]), null, 'null');
});
