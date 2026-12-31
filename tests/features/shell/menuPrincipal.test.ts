import { apartadoActivo, gruposDelMenu } from '../../../src/features/shell/menuPrincipalLogic';

function equal(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual); const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, recibido ${a}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }
const textos = (p: Parameters<typeof gruposDelMenu>[0]) => gruposDelMenu(p).map((g) => [g.titulo, ...g.apartados.map((a) => a.texto)]);

const OPERATIVA = ['Operativa', 'Inicio', 'Trabajo en pista', 'Entrenamientos', 'Ocio', 'Intensivos'];
const EQUIPO = ['Equipo', 'Entrenadores', 'Disponibilidad', 'Vista entrenador', 'Cierre semanal', 'Mensajes internos'];
const DIRECCION = ['Dirección', 'Cobros', 'Análisis', 'Informes y listados', 'Temporadas', 'Accesos equipo', 'WhatsApp'];

test('Menú: el jefe ve los 20 apartados de siempre', () => {
  equal(textos({ esAdministracion: false, esJefe: true, veAltas: true, veDireccion: true }), [
    OPERATIVA, [...EQUIPO, 'Bandeja WhatsApp', 'Salud de la app'], ['Gestión', 'Fichas', 'Altas / Test'], DIRECCION,
  ], 'jefe');
});
test('Menú: sin permisos no salen WhatsApp, Salud, Altas ni Dirección', () => {
  equal(textos({ esAdministracion: false, esJefe: false, veAltas: false, veDireccion: false }), [OPERATIVA, EQUIPO, ['Gestión', 'Fichas']], 'coordinación');
});
test('Menú: administración solo ve Altas', () => {
  equal(textos({ esAdministracion: true, esJefe: false, veAltas: true, veDireccion: false }), [['Administración', 'Altas / Test de nivel']], 'administración');
});
test('Menú: las pantallas de Ocio marcan Ocio', () => {
  equal(['ocioGrupos', 'ocioCambios', 'ocioSemana', 'ocioEvaluaciones', 'agenda'].map((p) => apartadoActivo('ocioGrupos', p)), [true, true, true, true, false], 'ocio');
});
