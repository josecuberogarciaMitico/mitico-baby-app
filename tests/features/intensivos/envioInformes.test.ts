import {
  agruparFamilias,
  mensajeFamilia,
  ninoDeArchivo,
  nombrePila,
  telefonoWhatsapp,
  tituloIntensivo,
} from '../../../src/features/intensivos/envioInformesLogic';

function equal<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) throw new Error(`${label}: esperado ${String(expected)}, recibido ${String(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const ninos = [
  { intensivoAlumnoId: 'a', alumnoId: '1', nombre: 'OLIVIA VAZQUEZ GARCIA', telefono: '659 190 618' },
  { intensivoAlumnoId: 'b', alumnoId: '2', nombre: 'VALERIA VAZQUEZ GARCIA', telefono: '659190618' },
  { intensivoAlumnoId: 'c', alumnoId: '3', nombre: 'VALERIA SADORNIL SANCHEZ', telefono: '+34 606 928 167' },
  { intensivoAlumnoId: 'd', alumnoId: '4', nombre: 'ANA GARCIA', telefono: null },
  { intensivoAlumnoId: 'e', alumnoId: '5', nombre: 'ANA GARCIA LOPEZ', telefono: '0034600111222' },
];

test('informes: empareja el PDF con su niño por el nombre del archivo', () => {
  equal(ninoDeArchivo('Informe_Olivia_Vázquez_García_Intensivo_Nov.pdf', ninos)?.alumnoId, '1', 'olivia');
  equal(ninoDeArchivo('Informe_Valeria_Sadornil_Sánchez_Intensivo_Nov.pdf', ninos)?.alumnoId, '3', 'valeria s');
  equal(ninoDeArchivo('informe valeria vazquez garcia.PDF', ninos)?.alumnoId, '2', 'valeria v, minúsculas');
  equal(ninoDeArchivo('Informe_Ana_Garcia_Lopez.pdf', ninos)?.alumnoId, '5', 'gana el nombre más largo');
  equal(ninoDeArchivo('Informe_Ana_Garcia.pdf', ninos)?.alumnoId, '4', 'nombre corto exacto');
  equal(ninoDeArchivo('Informe_Valeria.pdf', ninos), null, 'sin apellidos no empareja');
});

test('informes: teléfonos y familias', () => {
  equal(telefonoWhatsapp('659 190 618'), '34659190618', '9 cifras');
  equal(telefonoWhatsapp('+34 606 928 167'), '34606928167', 'con +34');
  equal(telefonoWhatsapp('0034600111222'), '34600111222', 'con 0034');
  equal(telefonoWhatsapp(''), '', 'vacío');
  const { familias, sinTelefono } = agruparFamilias(ninos);
  equal(familias.length, 3, 'tres familias');
  equal(sinTelefono.length, 1, 'uno sin teléfono');
  const vazquez = familias.find((f) => f.telefono === '34659190618');
  equal(vazquez?.ninos.length, 2, 'hermanas juntas');
});

test('informes: mensaje de WhatsApp', () => {
  equal(nombrePila('OLIVIA VAZQUEZ GARCIA'), 'Olivia', 'nombre de pila');
  equal(tituloIntensivo('INTENSIVO NOV DOMINGOS'), 'Intensivo Nov Domingos', 'título');
  equal(
    mensajeFamilia('INTENSIVO NOV DOMINGOS', [{ nombre: 'OLIVIA VAZQUEZ GARCIA', url: 'https://x/1' }]),
    'Hola 👋 Os enviamos el informe de Olivia del Intensivo Nov Domingos.\n\n📄 https://x/1\n\n¡Gracias por confiar en Mítico Club! 💚',
    'un niño'
  );
  equal(
    mensajeFamilia('INTENSIVO NOV DOMINGOS', [
      { nombre: 'ALEX GARCIA', url: 'u1' },
      { nombre: 'CLOE GARCIA', url: 'u2' },
      { nombre: 'EMMA GARCIA', url: 'u3' },
    ]).split('\n')[0],
    'Hola 👋 Os enviamos los informes de Alex, Cloe y Emma del Intensivo Nov Domingos.',
    'tres hermanos'
  );
});
