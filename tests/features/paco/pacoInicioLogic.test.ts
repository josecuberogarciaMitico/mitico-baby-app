import { avisosVigentes, haceCuanto, idsLeidosCon, semanaDe, TEMAS_PACO } from '../../../src/features/paco/pacoInicioLogic';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`esperado ${JSON.stringify(expected)}, recibido ${JSON.stringify(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const aviso = (id: string, tipo: string, created_at: string) => ({ id, tipo, created_at });
const avisos = [
  aviso('ayer', 'PARTE_MANANA', '2026-12-29T07:30:00Z'),
  aviso('hoy', 'PARTE_MANANA', '2026-12-30T07:30:00Z'),
  aviso('s1', 'RESUMEN_SESION', '2026-12-30T08:00:00Z'),
  aviso('s2', 'RESUMEN_SESION', '2026-12-30T09:00:00Z'),
];

test('solo el último parte; los resúmenes de cada turno, todos', () => {
  equal(avisosVigentes(avisos).map((a) => a.id), ['s2', 's1', 'hoy']);
});
test('abrir uno marca leídos los anteriores que ya no se ven, y nada más', () => {
  equal(idsLeidosCon(avisos[1], avisos), ['hoy', 'ayer']);
  equal(idsLeidosCon(avisos[3], avisos), ['s2']);
});
test('semana de lunes a domingo, también en domingo y con cambio de año', () => {
  equal(semanaDe('2026-12-30'), { lunes: '2026-12-28', domingo: '2027-01-03' });
  equal(semanaDe('2027-01-03'), { lunes: '2026-12-28', domingo: '2027-01-03' });
});
test('hace cuánto', () => {
  const t = Date.parse('2026-12-30T10:00:00Z');
  equal([haceCuanto('2026-12-30T09:55:00Z', t), haceCuanto('2026-12-30T07:00:00Z', t), haceCuanto('2026-12-29T09:00:00Z', t)], ['hace 5 min', 'hace 3 h', 'ayer']);
});
test('los textos caben en lo que admite la consulta (300) y no hay temas vacíos', () => {
  for (const tema of TEMAS_PACO) {
    if (!tema.acciones.length) throw new Error(tema.id);
    for (const a of tema.acciones) if ('texto' in a && a.texto.length > 300) throw new Error(a.titulo);
  }
});
