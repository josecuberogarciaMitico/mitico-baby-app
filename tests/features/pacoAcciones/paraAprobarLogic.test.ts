import {
  TODOS,
  esReciente,
  limpiarLectura,
  mismosCambios,
  prepararPlan,
  turnoParaFamilia,
  type DatosOcio,
  type DiaIntensivoNino,
  type EntradaPlan,
} from '../../../src/features/pacoAcciones/paraAprobarLogic';
import type { OcioCambioPuntualApp } from '../../../src/features/ocio/ocioRelocation';
import type { TurnoBaby } from '../../../src/features/pacoAcciones/pacoAccionesLogic';
import type { AgendaAlumnoSesionApp, AgendaGrupoSesionApp } from '../../../src/features/agenda/agendaTypes';

function equal<T>(actual: T, expected: T, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, recibido ${a}`);
}
function ok(valor: unknown, label: string) {
  if (!valor) throw new Error(`${label}: se esperaba verdadero`);
}
function test(name: string, run: () => void) {
  run();
  console.log(`OK  ${name}`);
}

type NinoTurno = [id: string, nombre: string, nivel: string | null, estado?: string];

function turno(id: string, fecha: string, ini: string, ninos: NinoTurno[], grupos: [string, string, string, string[], number?][], modalidad = 'BABY'): TurnoBaby {
  const roster = ninos.map(
    ([alumno_id, alumno, nivel_usado, estado], i): AgendaAlumnoSesionApp => ({
      sesion_alumno_id: `${id}-${alumno_id}`, sesion_id: id, alumno_id, alumno, orden: i, estado_en_listado: estado || 'CONOCIDO',
      nivel_usado, orden_nivel: null, pista_recomendada: null, origen_nivel: null, estado_ficha: 'completa', observacion: null,
    })
  );
  return {
    sesion: {
      sesion_id: id, fecha, hora_inicio: `${ini}:00`, hora_fin: '23:00:00', lugar: 'Snozone', tipo_sesion: '', estado_sesion: '',
      modalidad_codigo: modalidad, modalidad, semana: '', semana_inicio: '', semana_fin: '', total_alumnos: ninos.length, total_nuevos: 0,
      total_conocidos: 0, total_grupos: grupos.length, grupos_publicados: 0, alumnos_en_grupos: 0, alumnos_sin_grupo: 0,
    },
    roster,
    grupos: grupos.map(
      ([grupo_id, nivel, pista, lista, total]): AgendaGrupoSesionApp => ({
        sesion_id: id, grupo_id, nombre_grupo: `Grupo ${grupo_id}`, nivel_grupo: nivel, pista, punto_encuentro: null, estado_grupo: '',
        publicado: true, trabajo_diario: null, observaciones_importantes: null, entrenador_id: 'e1', entrenador: 'Ana', estado_confirmacion: null,
        total_alumnos: total ?? lista.length, alumnos_lista: lista.map((n) => `${n} · ${nivel} · ${pista}`).join(' || '),
      })
    ),
  };
}

// Semana del 11 al 17 de enero de 2027 (nombres inventados).
const HUGO = { id: 'hugo', nombre: 'HUGO PRUEBA UNO', seccion: 'BABY_INTENSIVOS' };
const VEGA = { id: 'vega', nombre: 'VEGA PRUEBA UNO', seccion: 'BABY_INTENSIVOS' };
const hugo: NinoTurno = ['hugo', HUGO.nombre, 'B'];
const vega: NinoTurno = ['vega', VEGA.nombre, 'A'];
const sab = turno('sab', '2027-01-16', '09:45', [hugo], [['s3', 'B', 'Grande', [HUGO.nombre, 'X Y']]]);
const dom = turno('dom', '2027-01-17', '12:00', [], [['d2', 'A', 'Pequeña', ['A A', 'B B']], ['d4', 'B', 'Grande', ['C C', 'D D', 'E E', 'F F']]]);
const domTarde = turno('domT', '2027-01-17', '16:00', [], [['t1', 'B', 'Grande', ['G G']]]);
const domLleno = turno('domL', '2027-01-17', '12:00', [], [['l1', 'B', 'Grande', [], 7]]);
const domSinGrupos = turno('domS', '2027-01-17', '12:00', [], []);

const plan = (lectura: Record<string, unknown>, extra: Partial<EntradaPlan> = {}) =>
  prepararPlan({
    lectura: limpiarLectura(lectura), ninos: [HUGO], turnos: [sab, dom], niveles: { hugo: 'B', vega: 'A' },
    ahora: { fecha: '2027-01-13', hora: '10:00' }, textos: { enfermo: 'Que se mejore {nino}', ausencia: 'Gracias por avisar' }, ...extra,
  });
const cambio = { tipo: 'cambio_dia', ninos: ['Hugo'], dia_destino: 'domingo', dia_origen: 'sabado' };

test('limpia lo que devuelve la IA', () => {
  equal(limpiarLectura({ tipo: 'borrar_todo', ninos: 'Hugo', enfermo: 'si' }).tipo, 'otro', 'tipo raro');
  equal(limpiarLectura(null).ninos, [], 'nulo');
  equal(limpiarLectura({ tipo: 'cambio_dia', dia_destino: 'sábado', hora_destino: '9:45' }).hora_destino, '09:45', 'hora');
});

test('cambio de día: mete en el grupo que encaja y quita del turno de antes', () => {
  const p = plan(cambio);
  equal(p.cambios.length, 1, 'un cambio');
  equal(p.cambios[0].quitar?.sesion_alumno_id, 'sab-hugo', 'quita del sábado');
  equal([p.cambios[0].meter?.sesion_id, p.cambios[0].meter?.grupo_id], ['dom', 'd4'], 'mete en el grupo B');
  equal(p.respuesta, '¡Muy buenas familia! Sin problema, cambiamos a Hugo al domingo 17 a las 12:00. ¡Nos vemos en pista!', 'respuesta');
  ok(p.lineas[1].includes('serían 5 de 7'), 'cuenta de niños');
  ok(p.avisos.some((a) => a.includes('AimHarder')), 'avisa de AimHarder');
});

test('cambio de día sin decir de cuál viene: lo saca del turno de esa semana', () => {
  equal(plan({ ...cambio, dia_origen: null }).cambios[0].quitar?.sesion_id, 'sab', 'origen');
});

test('cambio de día: no salta a otra semana', () => {
  const sigSab = turno('sig', '2027-01-23', '09:45', [hugo], []);
  const p = plan({ ...cambio, dia_origen: null }, { turnos: [sab, dom, sigSab] });
  equal(p.cambios[0].quitar?.sesion_id, 'sab', 'misma semana');
  const sinDom = plan(cambio, { turnos: [sab, turno('d2s', '2027-01-24', '12:00', [], [])] });
  equal(sinDom.cambios, [], 'el domingo de otra semana no vale');
});

test('grupo lleno: no propone cambio, ofrece otra hora y no promete nada', () => {
  const p = plan(cambio, { turnos: [sab, domLleno, domTarde] });
  equal(p.cambios[0]?.meter?.sesion_id, 'domT', 'sin hora concreta, va al turno con hueco');
  const conHora = plan({ ...cambio, hora_destino: '12:00' }, { turnos: [sab, domLleno, domTarde] });
  equal(conHora.cambios, [], 'sin cambio');
  equal(conHora.respuesta, null, 'sin respuesta cerrada');
  ok(conHora.instruccion?.includes('No prometas'), 'no promete');
  equal(conHora.alternativas.map((a) => a.sesion_id), ['domT'], 'alternativa');
  const elegida = plan({ ...cambio, hora_destino: '12:00' }, { turnos: [sab, domLleno, domTarde], elegido: { sesionId: 'domT' } });
  equal(elegida.cambios[0].meter?.sesion_id, 'domT', 'la que elige Jose');
  ok(elegida.respuesta?.includes('16:00'), 'la respuesta cambia de hora');
});

test('turno sin grupos: entra solo en el turno', () => {
  equal(plan(cambio, { turnos: [sab, domSinGrupos] }).cambios[0].meter?.grupo_id, null, 'sin grupo');
});

test('sin turno creado, sin nivel o pendiente de test: no toca nada', () => {
  equal(plan(cambio, { turnos: [sab] }).cambios, [], 'sin turno');
  const sinNivel = turno('sab', '2027-01-16', '09:45', [['hugo', HUGO.nombre, null]], []);
  equal(plan(cambio, { turnos: [sinNivel, dom], niveles: {} }).cambios, [], 'sin nivel');
  const test_ = turno('sab', '2027-01-16', '09:45', [['hugo', HUGO.nombre, 'B', 'PENDIENTE_TEST']], []);
  equal(plan(cambio, { turnos: [test_, dom] }).cambios, [], 'pendiente de test');
});

test('ya está hecho el cambio: solo contesta (o solo quita)', () => {
  const domCon = turno('dom', '2027-01-17', '12:00', [hugo], [['d4', 'B', 'Grande', [HUGO.nombre]]]);
  const sabSin = turno('sab', '2027-01-16', '09:45', [], []);
  equal(plan(cambio, { turnos: [sabSin, domCon] }).cambios, [], 'nada que hacer');
  const p = plan(cambio, { turnos: [sab, domCon] });
  equal([p.cambios[0].quitar?.sesion_id, p.cambios[0].meter], ['sab', null], 'solo quitar');
});

test('no sale en la lista: lo mete, o dice que ya está', () => {
  const p = plan({ tipo: 'falta_en_lista', ninos: ['Vega'], dia_destino: 'domingo' }, { ninos: [HUGO, VEGA] });
  equal([p.cambios[0].quitar, p.cambios[0].meter?.grupo_id], [null, 'd2'], 'entra en el grupo A');
  const ya = plan({ tipo: 'falta_en_lista', ninos: ['Hugo'], dia_destino: 'sabado' });
  equal(ya.cambios, [], 'ya estaba');
  ok(ya.respuesta?.includes('está en el listado del sábado 16'), 'se lo dice');
});

test('en el turno pero sin grupo: lo coloca', () => {
  const domSuelto = { ...dom, roster: turno('dom', '2027-01-17', '12:00', [vega], []).roster };
  const p = plan({ tipo: 'falta_en_lista', ninos: ['Vega'], dia_destino: 'domingo' }, { ninos: [VEGA], turnos: [domSuelto] });
  equal(p.cambios[0].meter?.grupo_id, 'd2', 'grupo');
});

test('apuntarse avisa si ya va otro día esa semana', () => {
  const p = plan({ tipo: 'apuntar', dia_destino: 'domingo' });
  equal(p.cambios[0].quitar, null, 'no lo quita');
  ok(p.avisos.some((a) => a.includes('también está')), 'avisa');
});

test('falta: quita del turno con el texto de Jose', () => {
  const p = plan({ tipo: 'ausencia', dia_origen: 'sabado', enfermo: true });
  equal([p.cambios[0].quitar?.sesion_id, p.cambios[0].meter], ['sab', null], 'quita');
  equal(p.respuesta, 'Que se mejore Hugo', 'texto');
  equal(plan({ tipo: 'ausencia', dia_origen: 'jueves' }).cambios, [], 'otro día: no toca');
  equal(plan({ tipo: 'ausencia', dia_origen: 'sabado', pide_mas: true }).respuesta, null, 'pide más: redacta Paco');
});

test('hermanos: pregunta de quién hablan y no mezcla', () => {
  const p = plan({ ...cambio, ninos: [], dia_origen: null }, { ninos: [HUGO, VEGA] });
  equal([p.cambios.length, p.elegirNino.length], [0, 2], 'pregunta');
  const solo = plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { ninos: [HUGO, VEGA] });
  equal(solo.cambios.map((c) => c.alumno_id), ['hugo'], 'solo uno tiene plaza ese día');
  ok(solo.avisos[0].includes('solo está Hugo'), 'y lo avisa');
  const sabDos = turno('sab', '2027-01-16', '09:45', [hugo, vega], []);
  equal(plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { ninos: [HUGO, VEGA], turnos: [sabDos] }).elegirNino.length, 2, 'los dos tienen plaza: pregunta');
  equal(plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { ninos: [HUGO, VEGA], turnos: [sabDos], elegido: { alumnoId: TODOS } }).cambios.length, 2, 'todos');
  equal(plan({ ...cambio, ninos: [] }, { ninos: [HUGO, VEGA], elegido: { alumnoId: 'hugo' } }).cambios[0].alumno_id, 'hugo', 'elegido');
  equal(plan({ ...cambio, ninos: ['Leire'] }).cambios, [], 'nombre que no es de este teléfono');
});

// Casos sacados de los mensajes reales de diciembre (con nombres inventados).
test('uno es de otra ficha: prepara el que sí y no promete nada del otro', () => {
  const p = plan({ tipo: 'falta_en_lista', ninos: ['Vega', 'Leire'], dia_destino: 'domingo' }, { ninos: [HUGO, VEGA] });
  equal([p.cambios.map((c) => c.alumno_id), p.respuesta], [['vega'], null], 'solo Vega');
  ok(p.avisos[0].includes('Leire') && p.instruccion?.includes('De Leire di que lo miras'), 'avisa del otro');
});

test('un hermano ya está dentro: solo mete al que falta', () => {
  const conVega = turno('dom', '2027-01-17', '12:00', [vega], [['d2', 'A', 'Pequeña', [VEGA.nombre]], ['d4', 'B', 'Grande', []]]);
  const p = plan({ tipo: 'apuntar', ninos: ['Hugo', 'Vega'], dia_destino: 'domingo' }, { ninos: [HUGO, VEGA], turnos: [conVega] });
  equal(p.cambios.map((c) => c.alumno_id), ['hugo'], 'solo Hugo');
  ok(p.respuesta?.includes('Hugo y Vega'), 'contesta por los dos');
});

test('sin hora y con sitio a varias horas: elige Jose', () => {
  const p = plan({ tipo: 'apuntar', dia_destino: 'domingo' }, { turnos: [dom, domTarde] });
  equal([p.cambios.length, p.respuesta, p.alternativas.map((a) => a.sesion_id).sort()], [0, null, ['dom', 'domT']], 'ofrece los dos');
  equal(plan({ tipo: 'apuntar', dia_destino: 'domingo' }, { turnos: [dom, domTarde], elegido: { sesionId: 'domT' } }).cambios[0].meter?.sesion_id, 'domT', 'elegido');
});

test('no sale en la lista sin decir el día: hoy, si hoy hay clase', () => {
  const p = plan({ tipo: 'falta_en_lista' }, { turnos: [dom], ahora: { fecha: '2027-01-17', hora: '08:50' } });
  equal(p.cambios[0]?.meter?.sesion_id, 'dom', 'hoy');
  ok(p.avisos[0].includes('hoy'), 'avisa');
  equal(plan({ tipo: 'falta_en_lista' }, { turnos: [dom] }).cambios, [], 'otro día: pregunta');
});

test('no vienen sin decir el día: solo si esta semana hay un único turno', () => {
  const sig = turno('sig', '2027-01-23', '09:45', [hugo], []);
  equal(plan({ tipo: 'ausencia' }, { turnos: [sab, sig] }).cambios[0]?.quitar?.sesion_id, 'sab', 'el de esta semana');
  const domHugo = turno('dom', '2027-01-17', '12:00', [hugo], []);
  equal(plan({ tipo: 'ausencia' }, { turnos: [sab, domHugo] }).cambios, [], 'dos esta semana: no toca');
});

test('una clase particular no es un hueco', () => {
  const p = turno('dom', '2027-01-17', '12:00', [], [['p1', 'B', 'Grande', ['X Y']]]);
  p.grupos[0].nombre_grupo = 'PARTICULAR · X';
  equal(plan({ tipo: 'apuntar', dia_destino: 'domingo' }, { turnos: [p] }).cambios, [], 'no entra');
});

test('hermanos juntos: solo si caben los dos', () => {
  const unaPlaza = turno('dom', '2027-01-17', '12:00', [], [['d4', 'B', 'Grande', [], 6]]);
  const dos = { ninos: [HUGO, { ...VEGA }], niveles: { hugo: 'B', vega: 'B' } };
  const pide = { tipo: 'apuntar', ninos: ['Hugo', 'Vega'], dia_destino: 'domingo' };
  equal(plan(pide, { ...dos, turnos: [unaPlaza] }).cambios, [], 'no caben los dos');
  equal(plan(pide, { ...dos, turnos: [dom] }).cambios.length, 2, 'caben los dos');
});

test('quejas y recuperaciones: nunca propone cambio', () => {
  equal(plan({ ...cambio, delicado: true }).cambios, [], 'delicado');
  equal(plan({ tipo: 'recuperar' }).cambios, [], 'recuperar');
  equal(plan({ tipo: 'otro' }).cambios, [], 'otro');
});

// ---- Ocio ----
const LEO = { id: 'leo', nombre: 'LEO PRUEBA UNO', seccion: 'OCIO' };
const leo: NinoTurno = ['leo', LEO.nombre, 'C'];
const ocioSab = turno('oSab', '2027-01-16', '09:45', [leo], [['OCIO SÁBADO · Grupo 2', 'C', 'Grande', [LEO.nombre]]], 'OCIO');
const ocioDom = turno('oDom', '2027-01-17', '12:00', [], [['OCIO DOMINGO · Grupo 1', 'B', 'Grande', ['A A']], ['OCIO DOMINGO · Grupo 2', 'C', 'Grande', ['B B']]], 'OCIO');
const ocioDe = (extra: Partial<DatosOcio> = {}): DatosOcio => ({
  grupos: [['fs1', 'Grupo 1', 'Sábado', '09:45', 'D'], ['fs2', 'Grupo 2', 'Sábado', '09:45', 'C'], ['fd1', 'Grupo 1', 'Domingo', '12:00', 'B'], ['fd2', 'Grupo 2', 'Domingo', '12:00', 'C']].map(
    ([grupo_id, nombre_grupo, dia_semana, h, nivel_grupo]) => ({
      grupo_id, nombre_grupo, dia_semana, hora_inicio: `${h}:00`, hora_fin: '14:00:00', nivel_grupo, pista: 'Grande', punto_encuentro: null,
      observaciones: null, activo: true, temporada: null, total_alumnos: 1, alumnos_lista: null,
    })
  ),
  alumnos: [{
    alumno_id: 'leo', alumno: LEO.nombre, telefono: null, nivel: 'C', nivel_usado: 'C', fuente_nivel: null, fecha_nacimiento: null, estado_ficha: null,
    origen_nivel_estimado: null, dia_fijo: 'Sábado', hora_inicio_fija: null, hora_fin_fija: null, observaciones: null, grupo_id: 'fs2',
    grupo_estable: 'Grupo 2', grupo_dia: 'Sábado', grupo_hora_inicio: null, grupo_hora_fin: null, grupo_nivel: 'C', grupo_pista: null, grupo_punto: null,
    total_reportes: 0, ultimo_reporte_fecha: null,
  }],
  cambios: [], ...extra,
});
const deLeo = { ninos: [LEO], niveles: { leo: 'C' }, ocio: ocioDe() };
const cambioLeo = { ...cambio, ninos: ['Leo'] };

test('Ocio con la semana creada: cambia de turno dentro de Ocio y no toca los grupos fijos', () => {
  const p = plan(cambioLeo, { ...deLeo, turnos: [sab, dom, ocioSab, ocioDom] });
  equal([p.cambios[0].quitar?.sesion_id, p.cambios[0].meter?.grupo_id, p.cambios[0].reubicar], ['oSab', 'OCIO DOMINGO · Grupo 2', undefined], 'quita y mete');
});

test('Ocio sin la semana creada: apunta el cambio puntual', () => {
  const p = plan(cambioLeo, { ...deLeo, turnos: [sab, dom] });
  equal(p.cambios[0], { alumno_id: 'leo', nombre: 'Leo Prueba Uno', quitar: null, meter: null, reubicar: { fecha: '2027-01-17', grupo_id: 'fd2' } }, 'reubicación');
  ok(p.respuesta?.includes('domingo 17 a las 12:00'), 'respuesta');
});

test('Ocio con solo un día creado: hace las dos cosas', () => {
  const a = plan(cambioLeo, { ...deLeo, turnos: [ocioDom] }).cambios[0];
  equal([a.quitar, a.meter?.grupo_id, a.reubicar?.grupo_id], [null, 'OCIO DOMINGO · Grupo 2', 'fd2'], 'solo el domingo');
  const b = plan(cambioLeo, { ...deLeo, turnos: [ocioSab] }).cambios[0];
  equal([b.quitar?.sesion_id, b.meter, b.reubicar?.grupo_id], ['oSab', null, 'fd2'], 'solo el sábado');
});

test('Ocio: con otro cambio puntual esa semana, o de otra semana, no toca nada', () => {
  const c: OcioCambioPuntualApp = {
    reubicacion_id: 'r', alumno_id: 'leo', alumno: LEO.nombre, nivel_usado: 'C', fecha: '2027-01-14', grupo_origen_id: 'fs2', grupo_origen: null, origen_dia_semana: null,
    origen_hora_inicio: null, origen_hora_fin: null, grupo_destino_id: 'jueves', grupo_destino: '', destino_dia_semana: null, destino_hora_inicio: null, destino_hora_fin: null,
    destino_punto: null, motivo: null, estado: 'confirmada', created_at: null, updated_at: null,
  };
  equal(plan(cambioLeo, { ...deLeo, ocio: ocioDe({ cambios: [c] }), turnos: [] }).cambios, [], 'ya cambiado');
  equal(plan({ ...cambioLeo, dia_destino: null, fecha_destino: '2027-01-24' }, { ...deLeo, turnos: [] }).cambios, [], 'otra semana');
});

test('Ocio y Baby no se cruzan', () => {
  equal(plan(cambioLeo, { ...deLeo, ocio: undefined, turnos: [ocioSab, dom] }).cambios, [], 'Ocio no va a Baby');
  equal(plan(cambio, { turnos: [sab, ocioDom], ocio: ocioDe() }).cambios, [], 'Baby no va a Ocio');
  equal(plan({ tipo: 'apuntar', ninos: ['Hugo', 'Leo'], dia_destino: 'domingo' }, { ninos: [HUGO, LEO] }).cambios, [], 'hermanos de distinta sección');
});

test('Ocio: no sale en la lista, primero su grupo de siempre', () => {
  const dos = turno('oSab', '2027-01-16', '09:45', [], [['OCIO SÁBADO · Grupo 3', 'C', 'Grande', ['A A', 'B B']], ['OCIO SÁBADO · Grupo 2', 'C', 'Grande', []]], 'OCIO');
  equal(plan({ tipo: 'falta_en_lista', dia_destino: 'sabado' }, { ...deLeo, turnos: [dos] }).cambios[0].meter?.grupo_id, 'OCIO SÁBADO · Grupo 2', 'su grupo');
  const p = plan({ tipo: 'falta_en_lista', dia_destino: 'sabado' }, { ...deLeo, turnos: [] });
  equal([p.cambios, p.respuesta], [[], null], 'sin crear: solo contesta');
});

test('Ocio: falta', () => {
  equal(plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { ...deLeo, turnos: [ocioSab] }).cambios[0].quitar?.sesion_id, 'oSab', 'quita');
  const p = plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { ...deLeo, turnos: [] });
  equal(p.cambios, [], 'sin crear no hay nada que quitar');
  ok(p.avisos[0].includes('no están creados'), 'avisa');
});

// ---- Intensivos ----
const dia = (id: string, fecha: string, numero_dia: number, estado = 'SIN_CONFIRMAR'): DiaIntensivoNino => ({
  intensivo_id: 'iS', intensivo_dia_id: id, intensivo: 'INTENSIVO SABADO', numero_dia, fecha, hora_inicio: '12:00:00', hora_fin: '14:00:00', alumno_id: 'hugo', estado,
});
const intensivos = [dia('i1', '2027-01-16', 1), dia('i2', '2027-01-23', 2)];
const intDom = turno('iDom', '2027-01-17', '12:00', [], [['iG', 'B', 'Grande', ['A A']]], 'INTENSIVOS');

test('intensivo: no viene → «No viene» con recuperación, sin quitarlo', () => {
  const c = plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { turnos: [], intensivos }).cambios;
  equal(c.map((x) => [x.quitar, x.falta?.intensivo_dia_id, x.falta?.recuperar]), [[null, 'i1', null]], 'falta');
  equal(plan({ tipo: 'ausencia' }, { turnos: [], intensivos }).cambios, [], 'sin decir el día y con varios: no toca');
  equal(plan({ tipo: 'ausencia', dia_origen: 'sabado' }, { turnos: [sab], intensivos }).cambios, [], 'turno e intensivo el mismo día: no toca');
  equal(plan({ tipo: 'ausencia', fecha_origen: '2027-01-16' }, { turnos: [], intensivos: [dia('i1', '2027-01-16', 1, 'BAJA_AVISADA')] }).cambios, [], 'ya marcada');
});

test('intensivo: cambio de día → falta y recuperación en otro intensivo', () => {
  const p = plan(cambio, { turnos: [intDom, dom], intensivos });
  equal(p.cambios[0].falta?.recuperar?.grupo_id, 'iG', 'grupo');
  ok(p.respuesta?.includes('recupera el domingo 17'), 'respuesta');
  const sinGrupo = plan(cambio, { turnos: [dom], intensivos });
  equal([sinGrupo.cambios[0].falta?.recuperar, sinGrupo.respuesta], [null, null], 'sin grupo no promete');
  const antes = plan({ ...cambio, dia_destino: 'jueves' }, { turnos: [turno('iJ', '2027-01-14', '12:00', [], [['iG', 'B', 'Grande', []]], 'INTENSIVOS')], intensivos });
  equal(antes.cambios[0].falta?.recuperar, null, 'no recupera antes de faltar');
});

test('no usa turnos que ya han empezado', () => {
  equal(plan(cambio, { ahora: { fecha: '2027-01-17', hora: '12:30' } }).cambios, [], 'pasado');
});

test('detecta si el cambio ya no es el que vio Jose', () => {
  const a = plan(cambio).cambios;
  ok(mismosCambios(a, plan(cambio).cambios), 'igual');
  ok(!mismosCambios(a, plan(cambio, { turnos: [sab, domTarde] }).cambios), 'distinto');
});

test('fechas', () => {
  equal(turnoParaFamilia({ fecha: '2027-01-03', hora_inicio: '12:00:00' }), 'domingo 3 a las 12:00', 'para la familia');
  const ahora = new Date('2027-01-13T10:00:00Z').getTime();
  ok(esReciente('2027-01-11T10:00:00Z', ahora) && !esReciente('2027-01-09T10:00:00Z', ahora) && !esReciente('x', ahora), 'reciente');
});
