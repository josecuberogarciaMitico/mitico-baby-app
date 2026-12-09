import { writeFileSync } from 'node:fs';
import {
  EDICION_VACIA,
  avisosIntensivo,
  completarReportesIntensivo,
  datosParaIA,
  etiquetaDia,
  guardarEdicion,
  informeFamiliaIntensivo,
  leerEdicion,
  modalidadIntensivo,
  nombreArchivoFamilia,
  textoPeriodo,
} from '../../../src/core/evaluations/familyReport';
import type { ReporteDetalleIntensivoApp, ResumenFinalIntensivoApp } from '../../../src/core/evaluations/evaluationTypes';
import type { HistorialReporteAlumnoFichaApp } from '../../../src/core/reports/reportTypes';
import { habilidadesDelNivel } from '../../../src/lib/adaptiveReport';
import { generarPdfInformeFamilia } from '../../../src/features/informesFamilia/informeFamiliaPdf';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) {
  run();
  console.log(`OK  ${name}`);
}

test('informe familia: periodo y etiquetas de días', () => {
  equal(textoPeriodo(['2026-11-29', '2026-11-08', '2026-11-15', '2026-11-22']), 'Domingos 8, 15, 22 y 29 de noviembre de 2026', 'domingos');
  equal(textoPeriodo(['2026-12-05', '2026-12-06']), '5 y 6 de diciembre de 2026', 'mismo mes, días distintos');
  equal(textoPeriodo(['2026-12-28', '2027-01-03']), 'Del 28 de diciembre de 2026 al 3 de enero de 2027', 'dos meses');
  equal(textoPeriodo(['2026-12-05', '2026-12-12']), 'Sábados 5 y 12 de diciembre de 2026', 'sábados');
  equal(etiquetaDia('2026-11-08'), 'Dom 08/11', 'etiqueta');
  equal(modalidadIntensivo('INTENSIVO NOV DOMINGOS'), 'Intensivo Nov Domingos', 'modalidad');
  equal(nombreArchivoFamilia('Ainhoa Montero Calzadilla', 'Intensivo Nov Domingos'), 'Informe Ainhoa Montero Calzadilla - Intensivo Nov Domingos.pdf', 'archivo');
});

test('informe familia: la revisión se guarda y se lee igual', () => {
  const e = {
    valoracion: 'Texto de la valoración.',
    faseTecnica: 'Viraje fundamental',
    reto: { titulo: 'Pasar al paralelo', texto: 'Unir los giros en paralelo.' },
    objetivos: { 'Giro en cuña': 'conseguido' as const },
    lista: [{ texto: 'Viraje fundamental', estado: 'conseguido' as const }, { texto: 'Apoyo exterior', estado: 'en_progreso' as const }],
    aprobado: true,
  };
  const g = guardarEdicion(e);
  const l = leerEdicion(g.texto, g.mensaje);
  equal(l.valoracion, e.valoracion, 'valoracion');
  equal(l.faseTecnica, e.faseTecnica, 'fase');
  equal(l.reto?.titulo, 'Pasar al paralelo', 'reto');
  equal(l.objetivos['Giro en cuña'], 'conseguido', 'objetivo');
  equal(l.aprobado, true, 'aprobado');
  equal(l.lista.map((o) => `${o.texto}:${o.estado}`).join('|'), 'Viraje fundamental:conseguido|Apoyo exterior:en_progreso', 'objetivos de la IA');
  // Mensaje antiguo (WhatsApp de la IA del 10/11): no es JSON, se ignora.
  const viejo = leerEdicion('Algo', 'Hola familia, os envío…');
  equal(viejo.aprobado, false, 'texto antiguo no cuenta como aprobado');
  equal(viejo.reto, null, 'sin reto');
  // Sin valoración no puede estar aprobado.
  equal(leerEdicion('', guardarEdicion({ ...EDICION_VACIA, aprobado: true }).mensaje).aprobado, false, 'vacío no aprobado');
});

const habs = habilidadesDelNivel('B+').slice(0, 4);
const registro = {
  intensivo_alumno_id: 'ia1',
  intensivo_id: 'i1',
  intensivo: 'INTENSIVO NOV DOMINGOS',
  alumno_id: 'a1',
  alumno: 'AINHOA MONTERO CALZADILLA',
  total_dias_intensivo: 4,
  dias_presente: 3,
  total_reportes: 3,
  nivel_ultimo_reporte: 'B+',
  nivel_final_confirmado: 'B+',
  nivel_final_confirmado_id: 'n1',
  autonomia_ultimo_reporte: 'Pista grande',
  estado_diploma: 'Revisado',
} as unknown as ResumenFinalIntensivoApp;
const rep = (dia: string, fecha: string, estados: string[]): ReporteDetalleIntensivoApp =>
  ({
    intensivo_dia_id: dia,
    numero_dia: Number(dia.slice(1)),
    fecha,
    alumno_id: 'a1',
    nivel_reportado: 'B+',
    autonomia: 'Pista grande',
    actitud: 'Muy buena',
    evaluacion_tecnica: Object.fromEntries(habs.map((h, i) => [h.id, estados[i] || 'En desarrollo'])),
  }) as unknown as ReporteDetalleIntensivoApp;
const reportes = [
  rep('d1', '2026-11-08', ['En desarrollo', 'En desarrollo', 'Necesita mejorar']),
  rep('d2', '2026-11-15', ['Consolidado', 'En desarrollo', 'En desarrollo']),
  rep('d4', '2026-11-29', ['Consolidado', 'Consolidado', 'En desarrollo']),
];
const dias = [
  { intensivo_dia_id: 'd1', numero_dia: 1, fecha: '2026-11-08' },
  { intensivo_dia_id: 'd2', numero_dia: 2, fecha: '2026-11-15' },
  { intensivo_dia_id: 'd3', numero_dia: 3, fecha: '2026-11-22' },
  { intensivo_dia_id: 'd4', numero_dia: 4, fecha: '2026-11-29' },
];

test('informe familia: intensivo con asistencia por jornada y objetivos de los reportes', () => {
  const inf = informeFamiliaIntensivo({
    registro,
    reportes,
    dias,
    asistencia: { d1: 'PRESENTE', d3: 'NO_PRESENTADO' },
    edicion: { ...EDICION_VACIA, objetivos: { [habs[2].nombre]: 'conseguido' } },
  });
  equal(inf.nombre, 'Ainhoa Montero Calzadilla', 'nombre');
  equal(inf.modalidad, 'Intensivo Nov Domingos', 'modalidad');
  equal(inf.dias.map((d) => String(d.asistio)).join(','), 'true,true,false,true', 'asistencia: d2 y d4 por reporte, d3 falta');
  equal(`${inf.kpis[0].valor}${inf.kpis[0].sufijo}`, '3/4', 'días');
  equal(inf.kpis[1].valor, '75', 'porcentaje');
  equal(inf.kpis[2].valor, 'B+', 'nivel');
  equal(inf.objetivos.find((o) => o.texto === habs[0].nombre)?.estado, 'conseguido', 'consolidado = conseguido');
  equal(inf.objetivos.find((o) => o.texto === habs[2].nombre)?.estado, 'conseguido', 'cambio manual manda');
  equal(avisosIntensivo(registro, inf).length, 0, 'sin avisos');
  const sinLista = informeFamiliaIntensivo({ registro, reportes: [], dias, asistencia: {}, edicion: EDICION_VACIA });
  equal(sinLista.dias.every((d) => d.asistio === null), true, 'sin lista ni reporte: pendiente');
  equal(inf.kpis[3].valor, 'Pista grande', 'autonomía corta');
});

test('informe familia: sin habilidades valoradas usa los objetivos de la IA y manda la técnica real a la IA', () => {
  const reps = [
    { intensivo_dia_id: 'd1', numero_dia: 1, fecha: '2026-11-08', alumno_id: 'a1', nivel_reportado: 'B', tecnica: 'Giros en cuña encadenados', autonomia: 'Autónomo en pista grande', recomendacion_proxima_sesion: 'Trabajar apoyo exterior', observaciones_generales: 'Gran cambio en la clase de hoy', entrenador: 'NO DEBE SALIR' },
    { intensivo_dia_id: 'd4', numero_dia: 4, fecha: '2026-11-29', alumno_id: 'a1', nivel_reportado: 'B+', tecnica: 'Fundamental', autonomia: 'Autónomo en pista grande', recomendacion_proxima_sesion: 'Revisar nivel' },
  ] as unknown as ReporteDetalleIntensivoApp[];
  const edicion = { ...EDICION_VACIA, lista: [{ texto: 'Viraje fundamental', estado: 'conseguido' as const }] };
  const inf = informeFamiliaIntensivo({ registro, reportes: reps, dias, asistencia: {}, edicion });
  equal(inf.objetivos.map((o) => o.texto).join('|'), 'Viraje fundamental', 'objetivos de la IA');
  equal(inf.faseTecnica, 'Viraje fundamental', 'fase por defecto: última técnica');
  const datos = datosParaIA(registro, reps, inf);
  const texto = JSON.stringify(datos);
  equal(datos.jornadas.length, 4, 'una entrada por jornada');
  equal(texto.includes('Gran cambio en la clase de hoy'), true, 'notas de los entrenadores');
  equal(texto.includes('Revisar nivel'), false, '«Revisar nivel» no va');
  equal(texto.includes('NO DEBE SALIR'), false, 'sin nombre de entrenador');
  equal(texto.includes('Viraje fundamental'), true, '«Fundamental» se traduce');
});

test('informe familia: habilidades y notas del historial llegan a la IA (caso Alma, 09/12)', () => {
  // La vista del intensivo no trae habilidades: solo «Paralelo consolidado» y la recomendación.
  const vista = [
    { intensivo_dia_id: 'd1', numero_dia: 1, fecha: '2026-11-08', alumno_id: 'a1', nivel_reportado: 'D', tecnica: 'Paralelo consolidado', recomendacion_proxima_sesion: 'Trabajar apoyo exterior' },
    { intensivo_dia_id: 'd4', numero_dia: 4, fecha: '2026-11-29', alumno_id: 'a1', nivel_reportado: 'D', tecnica: 'Paralelo consolidado', recomendacion_proxima_sesion: 'Consolidar lo trabajado' },
  ] as unknown as ReporteDetalleIntensivoApp[];
  const historial = [
    { fecha: '2026-11-29', modalidad: 'Intensivos', evaluacion_tecnica: { apoyo_exterior_presion: 'Consolidado', angulacion_inclinacion: 'En desarrollo', paralelismo: 'Consolidado' }, notas_habilidades: { angulacion_inclinacion: 'El siguiente paso es angular desde la entrada del viraje' }, mejoras_hoy: ['Angulación / inclinación'], prioridades_proxima_sesion: ['Angulación / inclinación'] },
    { fecha: '2026-11-29', modalidad: 'Ocio', evaluacion_tecnica: { canteo: 'Necesita mejorar' } },
    { fecha: '2026-11-08', modalidad: 'Ocio', evaluacion_tecnica: { canteo: 'Necesita mejorar' } },
  ] as unknown as HistorialReporteAlumnoFichaApp[];
  const completos = completarReportesIntensivo(vista, historial);
  equal(completos[0].evaluacion_tecnica, undefined, 'un reporte de Ocio del mismo día no se mezcla');
  equal(completos[1].evaluacion_tecnica?.angulacion_inclinacion, 'En desarrollo', 'habilidades del día 4');
  equal(completarReportesIntensivo(vista, []), vista, 'sin historial no cambia nada');
  const inf = informeFamiliaIntensivo({ registro, reportes: completos, dias, asistencia: {}, edicion: EDICION_VACIA });
  equal(inf.objetivos.some((o) => o.estado === 'en_progreso' && /Angulaci/.test(o.texto)), true, 'objetivo en progreso: angulación');
  const texto = JSON.stringify(datosParaIA(registro, completos, inf));
  equal(texto.includes('angular desde la entrada del viraje'), true, 'nota por habilidad');
  equal(texto.includes('"habilidades_valoradas"'), true, 'habilidades valoradas');
  equal(texto.includes('prioridades_siguiente_sesion'), true, 'prioridades');
});

test('informe familia: alta tardía (caso Javier) no cuenta los días de antes', () => {
  const inf = informeFamiliaIntensivo({ registro, reportes: [], dias, asistencia: { d2: 'PRESENTE', d3: 'NO_PRESENTADO', d4: 'PRESENTE' }, edicion: EDICION_VACIA });
  equal(inf.dias.map((d) => d.jornada).join(','), '2,3,4', 'solo sus días');
  equal(`${inf.kpis[0].valor}${inf.kpis[0].sufijo}`, '2/3', 'días');
  equal(avisosIntensivo(registro, inf).some((a) => a.startsWith('Asistencia sin marcar')), false, 'sin aviso de asistencia');
  const hueco = informeFamiliaIntensivo({ registro, reportes: [], dias, asistencia: { d1: 'PRESENTE', d3: 'PRESENTE' }, edicion: EDICION_VACIA });
  equal(hueco.dias.length, 4, 'un hueco en medio sí cuenta');
});

test('informe familia: PDF de una página con el enlace a Raquel', () => {
  const inf = informeFamiliaIntensivo({
    registro,
    reportes,
    dias,
    asistencia: { d1: 'PRESENTE', d3: 'NO_PRESENTADO' },
    edicion: {
      valoracion:
        'Ainhoa ha completado tres de las cuatro jornadas. Empezó encadenando giros en cuña y desde el segundo domingo trabajó ya el viraje fundamental con autonomía en pista grande. Ha trabajado con muy buena actitud y sus entrenadores la sitúan en B+.',
      faseTecnica: 'Viraje fundamental',
      reto: { titulo: 'Pasar al paralelo', texto: 'El siguiente paso es unir los giros en paralelo, apoyándose en el esquí exterior. Es lo que le falta para dar el salto a C.' },
      objetivos: {},
      lista: [],
      aprobado: true,
    },
  });
  const pdf = generarPdfInformeFamilia(inf, null);
  const texto = Buffer.from(pdf).toString('latin1');
  equal(texto.startsWith('%PDF-1.4'), true, 'cabecera PDF');
  equal((texto.match(/\/Type \/Page\b/g) || []).length, 1, 'una sola página');
  equal(texto.includes('https://wa.me/34680826481?text='), true, 'enlace a Raquel');
  equal(texto.includes('Equipo M\\355tico Club'), true, 'firma del equipo');
  // Texto muy largo: sigue en una página.
  const largo = generarPdfInformeFamilia({ ...inf, valoracion: inf.valoracion.repeat(4) }, null);
  equal((Buffer.from(largo).toString('latin1').match(/\/Type \/Page\b/g) || []).length, 1, 'texto largo: una página');
  if (process.env.INFORME_PDF_SALIDA) writeFileSync(process.env.INFORME_PDF_SALIDA, pdf);
});
