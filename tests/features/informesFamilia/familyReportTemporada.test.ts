import { writeFileSync } from 'node:fs';
import { EDICION_VACIA } from '../../../src/core/evaluations/familyReport';
import {
  avisosTemporada,
  nivelContradice,
  nivelesEnTexto,
  datosParaIATemporada,
  informeFamiliaTemporada,
  periodoTemporada,
  reportesDeTemporada,
  tipoSugerido,
} from '../../../src/core/evaluations/familyReportTemporada';
import type { HistorialReporteAlumnoFichaApp } from '../../../src/core/reports/reportTypes';
import { habilidadesDelNivel } from '../../../src/lib/adaptiveReport';
import { generarPdfInformeFamilia } from '../../../src/features/informesFamilia/informeFamiliaPdf';
import { mensajeFamiliaCurso } from '../../../src/features/intensivos/envioInformesLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) {
  run();
  console.log(`OK  ${name}`);
}

const habs = habilidadesDelNivel('C');
const temporada = { id: 't1', nombre: '2026/2027', fecha_inicio: '2026-09-01', fecha_fin: '2027-06-30' };
const rep = (fecha: string, modalidad: string, nivel: string, valores: string[], extra: Partial<HistorialReporteAlumnoFichaApp> = {}) =>
  ({
    reporte_id: fecha,
    fecha,
    modalidad,
    grupo: 'G1',
    entrenador: 'NO DEBE SALIR',
    nivel_reportado: nivel,
    actitud: 'Muy buena',
    tecnica: 'Paralelo elemental',
    pista: 'Grande',
    remontes: null,
    autonomia: 'Autónomo en pista grande',
    ritmo_grupo: null,
    mejora_hoy: null,
    incidencia: 'Caída leve',
    recomendacion: 'Revisar nivel',
    observaciones_generales: 'Muy concentrado hoy',
    trabajo_diario: null,
    enviado_at: null,
    evaluacion_tecnica: Object.fromEntries(habs.slice(0, valores.length).map((h, i) => [h.id, valores[i]])),
    ...extra,
  }) as HistorialReporteAlumnoFichaApp;

const reportes = [
  rep('2026-09-12', 'Ocio', 'C', ['Consolidado', 'En desarrollo']),
  rep('2026-09-19', 'Ocio', 'C', ['Consolidado', 'En desarrollo']),
  rep('2026-10-03', 'Ocio', 'C', ['Consolidado', 'Consolidado'], { tecnica: 'Paralelo consolidado' }),
  rep('2026-10-10', 'Baby', 'B', ['Consolidado']),
  rep('2026-05-01', 'Ocio', 'B', ['Consolidado']), // temporada anterior
];

test('temporada: solo reportes de Ocio y de esta temporada, en orden', () => {
  const r = reportesDeTemporada(reportes, 'OCIO', temporada);
  equal(r.map((x) => x.fecha).join(','), '2026-09-12,2026-09-19,2026-10-03', 'filtrados');
  equal(periodoTemporada('2026/2027', r.map((x) => x.fecha)), 'Temporada 2026/2027 · de septiembre a octubre', 'periodo');
});

test('temporada: KPIs, objetivos reales y sin tira de asistencia', () => {
  const inf = informeFamiliaTemporada({ alumno: 'MATIAS PEREZ', modalidad: 'OCIO', tipo: 'NAVIDAD', temporada, reportes, edicion: EDICION_VACIA });
  equal(inf.nombre, 'Matias Perez', 'nombre');
  equal(inf.modalidad, 'Mítico Ocio · Navidad', 'modalidad');
  equal(inf.dias.length, 0, 'sin asistencia por jornada');
  equal(inf.kpis.some((k) => /sesi/i.test(k.etiqueta)), false, 'nunca el nº de sesiones');
  // 11/12 (Jose): Nivel, Técnica actual, Pista y remontes y Objetivos (21/12: «Objetivos del nivel»).
  equal(inf.kpis.map((k) => k.etiqueta).join('|'), 'Nivel|Técnica actual|Pista y remontes|Objetivos del nivel', 'recuadros');
  equal(inf.kpis[0].valor, 'C', 'nivel actual');
  equal(inf.kpis.some((k) => /empez/i.test(k.etiqueta)), false, 'sin «Empezó en»');
  equal(inf.kpis[1].valor, 'Paralelo consolidado', 'técnica actual');
  equal(inf.kpis[2].valor, 'Grande', 'pista (sin remontes en los reportes)');
  const logrados = inf.objetivos.filter((o) => o.estado === 'conseguido').length;
  equal(
    inf.kpis[3].valor,
    logrados ? `${logrados} ${logrados === 1 ? 'conseguido' : 'conseguidos'}` : `${inf.objetivos.length} en progreso`,
    'objetivos de la lista, en positivo'
  );
  equal(inf.objetivos.length > 0, true, 'objetivos de habilidades');
  equal(inf.faseTecnica, 'Paralelo consolidado', 'última técnica');
  equal(inf.promo, 'ocio', 'promo de Ocio');
  equal(inf.nivel, 'C', 'nivel para el título y la escala');
  equal(inf.escala, true, 'Ocio lleva escala de niveles');
  equal(avisosTemporada(inf, 3).length, 0, 'sin avisos');
});

test('temporada: datos para la IA de Ocio (evolución, sin sesiones ni nada delicado)', () => {
  const muchos = [
    ...reportes,
    rep('2026-11-07', 'Ocio', 'C', ['Consolidado', 'Consolidado'], { mejoras_hoy: ['Canteo', 'Paralelismo'], observaciones_generales: 'Se cayó en la percha' }),
    rep('2026-11-14', 'Ocio', 'C', ['Consolidado', 'Consolidado'], { mejoras_hoy: ['Canteo'], actitud: 'Disperso', ritmo_grupo: 'Muy rápido · podría ir con nivel superior' }),
    rep('2026-11-21', 'Ocio', 'C', ['Consolidado', 'Consolidado'], { mejoras_hoy: ['Canteo'], remontes: ['Percha y silla'] }),
  ];
  const inf = informeFamiliaTemporada({ alumno: 'MATIAS PEREZ', modalidad: 'OCIO', tipo: 'FINAL', temporada, reportes: muchos, edicion: EDICION_VACIA });
  const datos = datosParaIATemporada({ alumno: 'MATIAS PEREZ', modalidad: 'OCIO', tipo: 'FINAL', temporada, reportes: muchos, informe: inf, grupo: { dia: 'Sábado' } });
  const texto = JSON.stringify(datos);
  equal(/sesion/i.test(texto), false, 'sin nº de sesiones');
  equal(datos.evolucion_por_tramos.length, 3, 'tres tramos');
  equal(datos.lo_que_mas_ha_trabajado[0], 'Canteo', 'lo más trabajado');
  equal(datos.grupo_estable, 'grupo estable de los sábados', 'grupo estable');
  equal(datos.encaje_en_su_grupo, 'va por delante de su grupo', 'encaje positivo');
  equal(datos.remontes, 'Percha y silla', 'remontes');
  equal(texto.includes('NO DEBE SALIR'), false, 'sin entrenador');
  equal(texto.includes('Caída') || texto.includes('cayó'), false, 'sin incidencias ni caídas');
  equal(texto.includes('Disperso'), false, 'sin actitudes negativas');
  equal(texto.includes('Revisar nivel'), false, 'sin «Revisar nivel»');
  equal(texto.includes('Muy concentrado hoy'), true, 'notas de los entrenadores');
});

test('temporada: Baby promo, mensaje y tipo sugerido', () => {
  const inf = informeFamiliaTemporada({ alumno: 'LUCIA GOMEZ', modalidad: 'BABY', tipo: 'PUNTUAL', temporada, reportes, edicion: EDICION_VACIA });
  equal(inf.modalidad, 'Mítico Baby', 'título Baby');
  equal(inf.kpis[0].valor, 'B', 'nivel Baby');
  equal(inf.promo, 'baby', 'promo Baby');
  equal(inf.escala, false, 'Baby sin escala de niveles');
  equal(
    mensajeFamiliaCurso('de Navidad', 'Mítico Ocio', [{ nombre: 'VALERIA SADORNIL', url: 'https://x/?informe=abc' }]).split('\n')[0],
    'Hola 👋 Os enviamos el informe de Navidad de Valeria en Mítico Ocio.',
    'mensaje'
  );
  equal(tipoSugerido('2026-12-03'), 'NAVIDAD', 'diciembre → Navidad');
  equal(tipoSugerido('2027-05-20'), 'FINAL', 'mayo → final');
});

test('temporada: PDF de una página', () => {
  const inf = informeFamiliaTemporada({
    alumno: 'MATIAS PEREZ',
    modalidad: 'OCIO',
    tipo: 'NAVIDAD',
    temporada,
    reportes,
    edicion: {
      ...EDICION_VACIA,
      valoracion:
        'Matias lleva 12 sesiones en el curso y está en C+, después de empezar en C. Empezó trabajando el paralelo elemental, con el apoyo en el esquí exterior y la flexo-extensión como ejes, y ahora ya está en el paralelo consolidado. Se mueve con autonomía total en pista grande. Sus entrenadores destacan su trabajo constante y su muy buena actitud en las sesiones. El siguiente paso es trabajar los cantos y la conducción para llevar el giro paralelo con más precisión.',
      reto: { titulo: 'Cantos y conducción', texto: 'Usar los cantos de los esquís para conducir el giro paralelo con más control.' },
      aprobado: true,
    },
  });
  const pdf = generarPdfInformeFamilia(inf, null);
  const texto = Buffer.from(pdf).toString('latin1');
  // 11/12: el informe en una hoja y la escala de niveles en la segunda.
  equal((texto.match(/\/Type \/Page\b/g) || []).length, 2, 'informe + escala de niveles');
  equal(texto.includes('ASISTENCIA POR JORNADA'), false, 'sin tira de asistencia');
  // 11/12 (Jose): en Ocio, invitación al equipo de competición y sin intensivos.
  equal(texto.includes('(competici\\363n)'), true, 'invitación al equipo de competición');
  equal(texto.includes('equipo%20de%20competici'), true, 'WhatsApp a Raquel sobre competición');
  equal(texto.includes('(intensivos)'), false, 'sin intensivos en Ocio');
  equal(/Navidad|NAVIDAD/.test(texto), false, 'sin «Navidad» en cabecera ni pie');
  equal(texto.includes('ASISTENCIA'), false, 'sin asistencia');
  if (process.env.INFORME_PDF_SALIDA) writeFileSync(process.env.INFORME_PDF_SALIDA.replace(/\.pdf$/, '-ocio.pdf'), pdf);
});

test('D+ con todos los focos conseguidos: objetivos de perfeccionamiento (21/12)', () => {
  const dmas = habilidadesDelNivel('D+');
  const focosOk = Object.fromEntries(dmas.filter((h) => h.foco).map((h) => [h.id, 'Consolidado']));
  const r = (fecha: string, extra: Record<string, string>) =>
    rep(fecha, 'Ocio', 'D+', [], { evaluacion_tecnica: { ...focosOk, ...extra } as never });
  const lista = [
    r('2026-11-07', {}),
    r('2026-11-14', { perf_giro_corto_conducido: 'Consolidado', perf_centrado_velocidad: 'En desarrollo' }),
    r('2026-11-21', { perf_giro_corto_conducido: 'Consolidado', perf_disociacion: 'Necesita mejorar' }),
  ];
  const inf = informeFamiliaTemporada({ alumno: 'LUCIA GOMEZ', modalidad: 'OCIO', tipo: 'NAVIDAD', temporada, reportes: lista, edicion: EDICION_VACIA });
  equal(inf.perfeccionamiento, true, 'en perfeccionamiento');
  equal(inf.objetivos.map((o) => o.texto).join('|'), 'Giro corto conducido|Disociación tronco-piernas|Posición centrada en velocidad', 'solo los de perfeccionamiento valorados');
  equal(inf.objetivos[0].estado, 'conseguido', 'conseguido');
  equal(inf.kpis[3].etiqueta, 'Perfeccionamiento', 'recuadro');
  const pdf = generarPdfInformeFamilia(inf, null);
  const texto = Buffer.from(pdf).toString('latin1');
  equal(texto.includes('OBJETIVOS DE PERFECCIONAMIENTO'), true, 'título en el PDF');
  if (process.env.INFORME_PDF_SALIDA) writeFileSync(process.env.INFORME_PDF_SALIDA.replace(/\.pdf$/, '-perfeccionamiento.pdf'), pdf);

  // Si falta algún foco, siguen los objetivos del nivel y el perfeccionamiento no se mezcla.
  const falta = [r('2026-11-07', {}), r('2026-11-14', { transicion: 'En desarrollo', perf_disociacion: 'En desarrollo' })];
  const inf2 = informeFamiliaTemporada({ alumno: 'LUCIA GOMEZ', modalidad: 'OCIO', tipo: 'NAVIDAD', temporada, reportes: falta, edicion: EDICION_VACIA });
  equal(inf2.perfeccionamiento, undefined, 'sin perfeccionamiento');
  equal(inf2.objetivos.some((o) => o.texto === 'Disociación tronco-piernas'), false, 'no se mezcla');
  equal(inf2.kpis[3].etiqueta, 'Objetivos del nivel', 'recuadro de siempre');
});

test('temporada: avisa si el texto dice un nivel distinto del actual (21/12)', () => {
  equal(nivelesEnTexto('Empezó la temporada en C y ya trabaja en C+. A final de mes, de B+ a C.').join('|'), 'C|C+|B+', 'niveles nombrados');
  equal(nivelContradice('Victoria empezó la temporada en C y ya trabaja en C+ dentro de su grupo.', 'D'), 'C+', 'Victoria: dice C+ y es D');
  equal(nivelContradice('Llegó en nivel C y hoy esquía en D.', 'D'), '', 'nombra el actual');
  equal(nivelContradice('Enlaza virajes con ritmo propio. A final de temporada irá a más.', 'C'), '', 'sin niveles: no avisa');
  equal(nivelContradice('Trabaja en C.', 'Iniciación'), '', 'nivel fuera de la escala: no avisa');
});
