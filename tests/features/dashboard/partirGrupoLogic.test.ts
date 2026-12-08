import { entrenadoresLibres, motivoNoPartir, pistaPorDefecto } from '../../../src/features/dashboard/partirGrupoLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

test('partir grupo: pista propuesta', () => {
  equal(pistaPorDefecto('Pequeña'), 'Grande', 'pequeña → grande');
  equal(pistaPorDefecto('Grande'), 'Grande', 'grande → grande');
  equal(pistaPorDefecto('Pequeña/Grande'), 'Pequeña/Grande', 'mixta');
});

test('partir grupo: entrenadores libres del turno', () => {
  const libres = entrenadoresLibres(
    [
      { entrenador_id: 'zoe', nombre_completo: 'ZOE' },
      { entrenador_id: 'andres', nombre_completo: 'ANDRES' },
      { entrenador_id: 'baja', nombre_completo: 'BAJA', activo: false },
      { entrenador_id: 'sara', nombre_completo: 'SARA' },
    ],
    [{ grupo_id: 'g1', entrenador_id: 'zoe', entrenador_apoyo_id: 'sara' }]
  );
  equal(libres.map((e) => e.entrenador_id).join(','), 'andres', 'solo Andrés libre');
});

test('partir grupo: qué falta', () => {
  equal(motivoNoPartir(6, 0, 'a'), 'Marca los niños que pasan al grupo nuevo.', 'sin niños');
  equal(motivoNoPartir(6, 6, 'a'), 'Deja al menos un niño en el grupo original.', 'todos');
  equal(motivoNoPartir(6, 3, ''), 'Elige el entrenador del grupo nuevo.', 'sin entrenador');
  equal(motivoNoPartir(6, 3, 'a'), null, 'listo');
});
