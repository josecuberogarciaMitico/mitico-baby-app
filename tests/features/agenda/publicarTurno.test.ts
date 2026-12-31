import { gruposListosParaPublicar, preguntaPublicarTurno, publicarGruposTurno, type GrupoParaPublicar } from '../../../src/features/agenda/publicarTurno';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
const g = (id: string, extra: Partial<GrupoParaPublicar> = {}): GrupoParaPublicar => ({
  id, titulo: `Grupo ${id}`, entrenadores: `Entrenador ${id}`, publicado: false, listo: true, falta: null, aviso: null, ...extra,
});
const turno = [
  g('1', { publicado: true }),
  g('2'),
  g('3', { aviso: 'Ratio alto' }),
  g('4', { listo: false, falta: 'Falta entrenador' }),
];

async function main() {
  equal(gruposListosParaPublicar(turno).map((x) => x.id).join(), '2,3', 'solo los listos sin publicar');
  console.log('OK  publicar turno: solo los listos que faltan');

  const texto = preguntaPublicarTurno(turno);
  equal(texto.includes('los 2 grupos listos'), true, 'cuántos');
  equal(texto.includes('Grupo 1'), false, 'el ya publicado no sale');
  equal(texto.includes('• Grupo 3 · Entrenador 3 (⚠️ Ratio alto)'), true, 'aviso a la vista');
  equal(texto.includes('• Grupo 4: Falta entrenador'), true, 'dice cuál no se publica');
  equal(preguntaPublicarTurno([g('1'), g('2')]).includes('No se publican'), false, 'sin pendientes no lo menciona');
  console.log('OK  publicar turno: la pregunta dice qué se publica y qué no');

  const llamados: string[] = [];
  const fallos = await publicarGruposTurno(turno, async (id) => {
    llamados.push(id);
    if (id === '2') throw new Error('rechazado');
  });
  equal(llamados.join(), '2,3', 'sigue aunque uno falle');
  equal(fallos.join(), 'Grupo 2: rechazado', 'dice cuál falló');
  console.log('OK  publicar turno: un fallo no para a los demás');
}
void main().catch((e) => { console.error(e); process.exit(1); });
