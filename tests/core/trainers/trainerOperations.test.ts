import {
  buildTrainerReportAssignments,
  collectGroupTrainers,
  entrenadorFormInicial,
  primaryTrainerChangePlan,
  trainerSwapOptions,
  trainerSlotSwapOptions,
  responsableAutomaticoReporteApp,
  supportTrainerChangeIssue,
  trainerNamesForGroup,
  trainerStudentDistribution,
  trainersMissingJacket,
  groupTrainersJacket,
} from '../../../src/core/trainers/trainerOperations';

function equal<T>(actual: T, expected: T, label: string) {
  if (!Object.is(actual, expected)) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function rejects(run: () => void, label: string) { try { run(); } catch { return; } throw new Error(`${label}: se esperaba error`); }
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const groups = [
  { grupo_id: 'g1', entrenador_id: 'p', entrenador: 'Principal' },
  { grupo_id: 'g1', entrenador_id: 'p', entrenador: 'Principal' },
];
const students = [
  { grupo_id: 'g1', alumno_id: 'a2', alumno: 'Berta', entrenador_id: 's', entrenador: 'Apoyo' },
  { grupo_id: 'g1', alumno_id: 'a1', alumno: 'Ana', entrenador_id: 'p', entrenador: 'Principal' },
];

test('reparte reportes 3/2 y conserva overrides explícitos', () => {
  equal(responsableAutomaticoReporteApp(0, 'p', 's'), 'p', 'primero');
  equal(responsableAutomaticoReporteApp(3, 'p', 's'), 's', 'cuarto');
  equal(responsableAutomaticoReporteApp(8, 'p', 's'), 's', 'noveno');
  const result = buildTrainerReportAssignments(
    'g1',
    [{ alumno_id: 'a1' }, { alumno_id: 'a2' }, { alumno_id: 'a3' }, { alumno_id: 'a4' }],
    'p', 's', { g1__a2: 's' }
  );
  equal(result.map((item) => item.entrenador_id).join(','), 'p,s,p,s', 'reparto');
});

test('sin apoyo todos los reportes pertenecen al principal', () => {
  equal(responsableAutomaticoReporteApp(4, 'p', ''), 'p', 'responsable único');
});

test('deduplica entrenadores combinando grupo y alumnos', () => {
  const result = collectGroupTrainers('g1', groups, students);
  equal(result.length, 2, 'entrenadores únicos');
  equal(trainerNamesForGroup('g1', groups, students), 'Principal + Apoyo', 'nombres');
  equal(trainerNamesForGroup('g2', groups, students, 'Pendiente'), 'Pendiente', 'fallback');
});

test('construye reparto de alumnos ordenado para cada entrenador', () => {
  const result = trainerStudentDistribution('g1', groups, students);
  equal(result[0].alumnos.map((student) => student.alumno).join(','), 'Ana', 'principal');
  equal(result[1].alumnos.map((student) => student.alumno).join(','), 'Berta', 'apoyo');
});

test('protege el apoyo requerido y evita duplicar entrenador', () => {
  equal(Boolean(supportTrainerChangeIssue({
    groupName: 'Baby bajo', published: true, supportRequired: true, totalStudents: 6,
    primaryTrainerId: 'p', newSupportTrainerId: '',
  })), true, 'apoyo requerido');
  equal(supportTrainerChangeIssue({
    groupName: 'Baby', published: false, supportRequired: false, totalStudents: 2,
    primaryTrainerId: 'p', newSupportTrainerId: 'p',
  }), 'El segundo entrenador no puede ser el mismo que el entrenador principal.', 'mismo entrenador');
  equal(supportTrainerChangeIssue({
    groupName: 'Baby', published: true, supportRequired: true, totalStudents: 6,
    primaryTrainerId: 'p', newSupportTrainerId: 's',
  }), null, 'apoyo válido');
});

test('planifica cambio normal o excepcional y solo avisa si estaba publicado', () => {
  const normal = primaryTrainerChangePlan({
    groupId: 'g1', published: true, previousTrainerId: 'p', newTrainerId: 'n', exceptional: false,
  });
  equal(normal.rpc, 'cambiar_entrenador_grupo_app', 'rpc normal');
  equal(normal.notifyPublishedChange, true, 'aviso publicado');
  const exceptional = primaryTrainerChangePlan({
    groupId: 'g1', published: false, previousTrainerId: null, newTrainerId: 'n', exceptional: true,
  });
  equal(exceptional.rpc, 'cambiar_entrenador_grupo_excepcional_app', 'rpc excepcional');
  equal(exceptional.notifyPublishedChange, false, 'sin aviso');
  rejects(() => primaryTrainerChangePlan({
    groupId: 'g1', published: true, previousTrainerId: 'p', newTrainerId: 'p', exceptional: false,
  }), 'mismo entrenador');
});

test('grupo publicado ya hablado con el nuevo: sin push y se confirma', () => {
  const silencioso = primaryTrainerChangePlan({
    groupId: 'g1', published: true, previousTrainerId: 'p', newTrainerId: 'n', exceptional: false, alreadyAgreed: true,
  });
  equal(silencioso.notifyPublishedChange, false, 'sin push');
  equal(silencioso.confirmParams?.p_entrenador_id, 'n', 'confirma al nuevo');
  const normal = primaryTrainerChangePlan({
    groupId: 'g1', published: true, previousTrainerId: 'p', newTrainerId: 'n', exceptional: false, alreadyAgreed: false,
  });
  equal(normal.notifyPublishedChange, true, 'como antes');
  equal(normal.confirmParams, null, 'sin confirmar');
  const sinPublicar = primaryTrainerChangePlan({
    groupId: 'g1', published: false, previousTrainerId: 'p', newTrainerId: 'n', exceptional: false, alreadyAgreed: true,
  });
  equal(sinPublicar.confirmParams, null, 'en preparación no confirma');
});

test('el formulario inicial no comparte especialidades mutables', () => {
  const first = entrenadorFormInicial();
  const second = entrenadorFormInicial();
  first.especialidades.push('Baby');
  equal(second.especialidades.length, 0, 'estado independiente');
});

test('recordatorio de chaquetas: solo entrenadores de hoy sin chaqueta', () => {
  const trainers = [
    { entrenador_id: 'a', nombre_completo: 'ALBERTO DEDI', chaqueta_entregada: false },
    { entrenador_id: 'b', nombre_completo: 'ALFONSO JORDAN', chaqueta_entregada: true },
    { entrenador_id: 'c', nombre_completo: 'MACARENA SECO', chaqueta_entregada: false },
    { entrenador_id: 'd', nombre_completo: 'NO TRABAJA HOY', chaqueta_entregada: false },
  ];
  const lista = trainersMissingJacket([
    { entrenador_id: 'b', entrenador: 'ALFONSO JORDAN', entrenador_apoyo_id: 'c', entrenador_apoyo: 'MACARENA SECO' },
    { entrenador: 'Alberto Dedí' },
    { entrenador_id: 'a', entrenador: 'ALBERTO DEDI' },
  ], trainers);
  equal(lista.map((t) => t.nombre_completo).join(','), 'ALBERTO DEDI,MACARENA SECO', 'sin chaqueta, sin repetir, con apoyo y por nombre');
});

test('botón de chaqueta: principal y apoyo del grupo con su estado', () => {
  const trainers = [
    { entrenador_id: 'b', nombre_completo: 'ALFONSO JORDAN', chaqueta_entregada: true },
    { entrenador_id: 'c', nombre_completo: 'MACARENA SECO', chaqueta_entregada: false },
  ];
  const lista = groupTrainersJacket({ entrenador_id: 'b', entrenador: 'ALFONSO JORDAN', entrenador_apoyo: 'Macarena Seco' }, trainers);
  equal(lista.map((t) => `${t.rol}:${t.nombre_completo}:${t.chaqueta}`).join(','), 'principal:ALFONSO JORDAN:true,apoyo:MACARENA SECO:false', 'principal por id y apoyo por nombre');
  equal(groupTrainersJacket({ entrenador_id: 'b', entrenador_apoyo_id: 'b' }, trainers).length, 1, 'sin repetir');
  equal(groupTrainersJacket({ entrenador: 'DESCONOCIDO' }, trainers).length, 0, 'desconocido fuera');
  // 06/11: tercer entrenador.
  const con3 = groupTrainersJacket({ entrenador_id: 'b', entrenador_apoyo_id: 'c', entrenador_tercero_id: 'd' },
    [...trainers, { entrenador_id: 'd', nombre_completo: 'SARA VIBEKE', chaqueta_entregada: false }]);
  equal(con3.map((t) => t.nombre_completo).join(','), 'ALFONSO JORDAN,MACARENA SECO,SARA VIBEKE', 'tercero también');
});

test('intercambio: solo grupos con otro principal y sin cruces de 2.º entrenador', () => {
  const grupos = [
    { grupo_id: 'g1', entrenador_id: 'a' },
    { grupo_id: 'g2', entrenador_id: 'b' },
    { grupo_id: 'g3', entrenador_id: null },
    { grupo_id: 'g4', entrenador_id: 'c', entrenador_apoyo_id: 'a' },
    { grupo_id: 'g5', entrenador_id: 'd', entrenador_tercero_id: null },
  ];
  const opciones = trainerSwapOptions(grupos, 'g1');
  equal(opciones.map((o) => o.groupId).join(','), 'g2,g5', 'g3 sin entrenador y g4 con a de 2.º fuera');
  equal(opciones[0].position, 2, 'número que ve coordinación');
  equal(trainerSwapOptions([{ grupo_id: 'g1', entrenador_id: 'a', entrenador_apoyo_id: 'b' }, { grupo_id: 'g2', entrenador_id: 'b' }], 'g1').length, 0, 'b ya es 2.º de g1');
  equal(trainerSwapOptions(grupos, 'g3').length, 0, 'grupo sin entrenador no intercambia');
});

test('17/12 intercambio de puestos: principal y 2.º con cualquier puesto de otro grupo', () => {
  const grupos = [
    { grupo_id: 'g1', entrenador_id: 'nico', entrenador_apoyo_id: 'sara' },
    { grupo_id: 'g2', entrenador_id: 'alfonso', entrenador_apoyo_id: 'zoe' },
    { grupo_id: 'g3', entrenador_id: 'pablo' },
    { grupo_id: 'g4', entrenador_id: 'lucia', entrenador_apoyo_id: 'nico' },
    { grupo_id: 'g5', entrenador_id: null },
  ];
  const seg = trainerSlotSwapOptions(grupos, 'g1', 'segundo');
  equal(seg.map((o) => `${o.groupId}:${o.role}`).join(','), 'g2:principal,g2:segundo,g3:principal,g4:principal', 'el 2.º se puede cambiar con cualquiera; nico (g4 2.º) ya está en g1');
  const pri = trainerSlotSwapOptions(grupos, 'g1', 'principal');
  equal(pri.map((o) => `${o.groupId}:${o.role}`).join(','), 'g2:principal,g2:segundo,g3:principal', 'g4 fuera: nico ya está allí de 2.º');
  equal(seg[0].position, 2, 'número que ve coordinación');
  equal(trainerSlotSwapOptions(grupos, 'g3', 'segundo').length, 0, 'sin 2.º no hay nada que intercambiar');
  equal(trainerSlotSwapOptions(grupos, 'g5', 'principal').length, 0, 'grupo sin entrenador');
});
