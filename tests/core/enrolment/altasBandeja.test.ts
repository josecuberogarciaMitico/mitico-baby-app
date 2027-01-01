import { agruparPorModalidad, construirBandejaAltas, mensajeParaOficina, fechaCorta, gruposBandeja, modalidadInicial, nombreBonito, respuestasAlta, seccionesModalidad } from '../../../src/core/enrolment/altasBandeja';
import { totalPorHacerAltas } from '../../../src/core/enrolment/altasEnvio';
import type { AltaNivelInicialApp } from '../../../src/core/enrolment/enrolmentTypes';

function equal<T>(actual: T, expected: T, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, recibido ${a}`);
}
function test(name: string, run: () => void) {
  run();
  console.log(`OK  ${name}`);
}

const AHORA = Date.parse('2026-12-16T12:00:00Z');
const alta = (id: string, estado: AltaNivelInicialApp['estado'], extra: Partial<AltaNivelInicialApp> = {}): AltaNivelInicialApp =>
  ({
    id,
    nombre_completo: id.toUpperCase(),
    estado,
    modalidad: 'BABY',
    creado_at: '2026-12-01T09:50:00Z',
    enviado_at: null,
    ...extra,
  } as AltaNivelInicialApp);

test('cada alta va a su pestaña con su único botón', () => {
  const b = construirBandejaAltas(
    [
      alta('ana ruiz', 'PENDIENTE_ENVIO'),
      alta('irene fuentes', 'RESPONDIDO', { nivel_propuesto: 'B' }),
      alta('candela ledo', 'ENVIADO', { enviado_at: '2026-12-09T10:00:00Z' }),
      alta('mencia van', 'ENVIADO', { enviado_at: '2026-12-15T10:00:00Z' }),
      alta('alejandra corral', 'VALIDADO', { modalidad: 'INTENSIVOS', nivel_validado: 'C' }),
      alta('lucas gil', 'ANADIDO', { modalidad: 'OCIO', nivel_validado: 'A', validado_at: '2026-12-10T10:00:00Z' }),
    ],
    [{ nombre: 'FELIX CAMARA', modalidad: 'BABY', motivo: 'no está en AimHarder con ese nombre' }],
    AHORA
  );
  equal(
    b.por_hacer.map((f) => [f.nombre, f.accion]),
    [
      ['Alejandra Corral', 'anadir'],
      ['Irene Fuentes', 'revisar'],
      ['Ana Ruiz', 'enviar'],
      ['Candela Ledo', 'recordar'],
    ],
    'por hacer'
  );
  equal(b.esperando.map((f) => [f.nombre, f.detalle]), [['Mencia Van', 'Test enviado ayer']], 'esperando');
  equal(b.hechos.map((f) => f.detalle), ['Cerrado 10/12 · Ya añadido a Ocio · nivel A'], 'hechos');
  equal(b.por_hacer.find((f) => f.accion === 'recordar')?.detalle, 'Sin contestar desde hace 7 días', 'recordar');
});

test('el niño que ya tiene ficha activa no sale (caso Elisa)', () => {
  const b = construirBandejaAltas([alta('elisa gerez', 'ENVIADO', { enviado_at: '2026-12-01T10:00:00Z', tiene_ficha_activa: true })], [], AHORA);
  equal(b.por_hacer.length + b.esperando.length + b.hechos.length, 0, 'oculta');
});

test('borrar: solo en lo que no está hecho; añadir no se borra desde la fila', () => {
  const b = construirBandejaAltas(
    [alta('a b', 'PENDIENTE_ENVIO'), alta('c d', 'VALIDADO'), alta('e f', 'ENVIADO', { enviado_at: '2026-12-15T10:00:00Z' })],
    [],
    AHORA
  );
  equal(b.por_hacer.map((f) => f.borrable), [false, true], 'por hacer');
  equal(b.esperando.map((f) => f.borrable), [true], 'esperando');
});

test('más de 30 días sin contestar: a «Esperando», ya no se recuerda', () => {
  const b = construirBandejaAltas([alta('x y', 'ENVIADO', { enviado_at: '2026-11-01T10:00:00Z' })], [], AHORA);
  equal(b.por_hacer.length, 0, 'no recordar');
  equal(b.esperando[0].detalle, 'Sin contestar desde hace 45 días · ya no se recuerda', 'detalle');
});

test('hechos: lo descartado sale como borrado y lo viejo no sale', () => {
  const b = construirBandejaAltas(
    [
      alta('a b', 'DESCARTADO', { validado_at: '2026-12-16T10:00:00Z' }),
      alta('c d', 'ANADIDO', { validado_at: '2026-09-01T10:00:00Z', creado_at: '2026-09-01T10:00:00Z' }),
    ],
    [],
    AHORA
  );
  equal(b.hechos.map((f) => f.detalle), ['Cerrado 16/12 · Borrado de la lista'], 'hechos');
});

test('grupos en orden Intensivos, Ocio, Baby y solo los que tienen niños', () => {
  const b = construirBandejaAltas(
    [alta('a b', 'PENDIENTE_ENVIO'), alta('c d', 'PENDIENTE_ENVIO', { modalidad: 'INTENSIVOS' })],
    [],
    AHORA
  );
  equal(agruparPorModalidad(b.por_hacer).map((g) => g.modalidad), ['INTENSIVOS', 'BABY'], 'grupos');
});

test('fecha de alta y nombres', () => {
  equal(fechaCorta('2026-12-01T09:50:15.479285+00'), '01/12', 'fecha');
  equal(fechaCorta(null), '', 'sin fecha');
  equal(nombreBonito('  LUCÍA  GARCÍA LÓPEZ '), 'Lucía García López', 'nombre');
});

test('aviso de Entrenamientos: un solo número', () => {
  equal(totalPorHacerAltas(null), 0, 'nada');
  equal(
    totalPorHacerAltas({
      para_enviar: [{ nombre: 'A' }],
      para_recordar: [{ nombre: 'B' }, { nombre: 'C' }],
      falta_dato: [{ nombre: 'D' }],
      revisar: [{ nombre: 'E' }],
      respondidas: 1,
      validadas: 1,
    }),
    5,
    'total (sin «revisar»: ya tienen ficha; sin lo que arregla la oficina)'
  );
});

test('por hacer: un bloque por tarea, sin mezclar enviar con recordar', () => {
  const b = construirBandejaAltas(
    [
      alta('a b', 'PENDIENTE_ENVIO', { modalidad: 'OCIO' }),
      alta('c d', 'ENVIADO', { enviado_at: '2026-12-09T10:00:00Z' }),
      alta('e f', 'PENDIENTE_ENVIO', { modalidad: 'INTENSIVOS' }),
      alta('g h', 'RESPONDIDO'),
    ],
    [],
    AHORA
  );
  const g = gruposBandeja('por_hacer', b.por_hacer);
  equal(g.map((x) => [x.clave, x.filas.map((f) => f.nombre)]), [
    ['revisar', ['G H']],
    ['enviar', ['E F', 'A B']],
    ['recordar', ['C D']],
  ], 'bloques');
});

test('hechos: añadidos por modalidad y los borrados aparte al final', () => {
  const b = construirBandejaAltas(
    [
      alta('a b', 'DESCARTADO', { validado_at: '2026-12-16T10:00:00Z' }),
      alta('c d', 'ANADIDO', { validado_at: '2026-12-16T09:00:00Z' }),
    ],
    [],
    AHORA
  );
  const g = gruposBandeja('hechos', b.hechos);
  equal(g.map((x) => [x.clave, !!x.secundario]), [['BABY', false], ['borrados', true]], 'grupos');
});

test('lo que contestó la familia, solo lo contestado', () => {
  const a = alta('x y', 'ANADIDO', { respuesta_experiencia: 'A', respuesta_pista: 'B' });
  equal(respuestasAlta(a, (t, r) => `${t}:${r}`), [['Experiencia', 'Experiencia:A'], ['Pista', 'Pista:B']], 'respuestas');
  equal(respuestasAlta(undefined, () => ''), [], 'sin alta');
});

test('por modalidad: cada pestaña con lo suyo; cerrados del más reciente al más antiguo', () => {
  const b = construirBandejaAltas(
    [
      alta('a b', 'PENDIENTE_ENVIO', { modalidad: 'OCIO' }),
      alta('c d', 'ANADIDO', { validado_at: '2026-12-10T10:00:00Z' }),
      alta('e f', 'ANADIDO', { validado_at: '2026-12-15T10:00:00Z' }),
      alta('g h', 'ENVIADO', { enviado_at: '2026-12-15T10:00:00Z' }),
    ],
    [],
    AHORA
  );
  equal(modalidadInicial(b), 'OCIO', 'abre en la que tiene cosas por hacer');
  const baby = seccionesModalidad(b, 'BABY');
  equal(baby.porHacer.length, 0, 'baby sin por hacer');
  equal(baby.esperando.map((f) => f.nombre), ['G H'], 'esperando');
  equal(baby.cerrados.map((f) => f.nombre), ['E F', 'C D'], 'cerrados recientes primero');
  equal(seccionesModalidad(b, 'OCIO').porHacer.map((g) => g.clave), ['enviar'], 'ocio');
});

test('lo que arregla la oficina no está por hacer: va aparte y no cambia la pestaña con la que se abre', () => {
  const b = construirBandejaAltas(
    [alta('ana ruiz', 'PENDIENTE_ENVIO', { modalidad: 'OCIO' })],
    [
      { nombre: 'ZOE PRUEBA', modalidad: 'BABY', motivo: 'falta el teléfono en AimHarder' },
      { nombre: 'ANA Y LUIS PRUEBA', modalidad: 'BABY', motivo: 'no está en AimHarder con ese nombre' },
    ],
    AHORA
  );
  equal(b.por_hacer.map((f) => f.nombre), ['Ana Ruiz'], 'por hacer');
  equal(modalidadInicial(b), 'OCIO', 'pestaña');
  const baby = seccionesModalidad(b, 'BABY');
  equal(baby.porHacer.length, 0, 'baby sin tareas');
  equal(
    baby.oficina.map((f) => [f.nombre, f.accion, f.detalle]),
    [
      ['Ana Y Luis Prueba', 'completar', 'no está en AimHarder con ese nombre'],
      ['Zoe Prueba', 'completar', 'falta el teléfono en AimHarder'],
    ],
    'para la oficina'
  );
  equal(seccionesModalidad(b, 'OCIO').oficina.length, 0, 'cada uno en su modalidad');
});

test('mensaje para la oficina: por día, con lo que hay que corregir', () => {
  const b = construirBandejaAltas(
    [],
    [
      { nombre: 'ZOE PRUEBA', modalidad: 'BABY', motivo: 'motivo nuevo' },
      { nombre: 'ANA PRUEBA', modalidad: 'BABY', motivo: 'falta la fecha de nacimiento en AimHarder', fecha: '2027-01-10' },
      { nombre: 'LUIS PRUEBA', modalidad: 'BABY', motivo: 'falta el teléfono en AimHarder', fecha: '2027-01-09' },
      { nombre: 'ROI Y NOA PRUEBA', modalidad: 'BABY', motivo: 'no está en AimHarder con ese nombre', fecha: '2027-01-08' },
    ],
    AHORA
  );
  equal(
    mensajeParaOficina(b.oficina).split('\n').filter((l) => l.startsWith('- ')),
    [
      '- Roi Y Noa Prueba (Baby, viernes 8/1): parecen dos niños en una sola reserva. ¿Es una clase particular para los dos? Si no lo es, poned una reserva por niño, con el nombre y los apellidos de su ficha.',
      '- Luis Prueba (Baby, sábado 9/1): falta en su ficha el teléfono, o no tiene 9 cifras.',
      '- Ana Prueba (Baby, domingo 10/1): falta en su ficha la fecha de nacimiento.',
      '- Zoe Prueba (Baby): motivo nuevo.',
    ],
    'líneas'
  );
});
