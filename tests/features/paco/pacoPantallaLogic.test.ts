import { esperaDeSemana, esperaPorTurno, filasPaco, repartirAvisos, tituloPaco } from '../../../src/features/paco/pacoPantallaLogic';
import type { ListaAutomatica } from '../../../src/features/agenda/listaAutomaticaLogic';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`esperado ${JSON.stringify(expected)}, recibido ${JSON.stringify(actual)}`);
}
function test(name: string, run: () => void) { run(); console.log(`OK  ${name}`); }

const nino = (nombre: string, puesto = false) => ({
  nombre,
  invitado: false,
  desde: null,
  puestoEn: puesto ? { fecha: '2027-01-02', hora: '09:45', modalidad: 'BABY', mismo: false } : null,
});
const turno = (fecha: string, hora: string, modalidad: string, espera: ReturnType<typeof nino>[]) => ({
  fecha, hora, modalidad, sesionId: 's', leidoAt: null, error: null, apuntados: 10, espera,
});
const lista = (turnos: ReturnType<typeof turno>[]) => ({ modo: 'on', ultimoCambio: 0, turnos, cambios: [] }) as unknown as ListaAutomatica;
const NADA = { esperan: 0, turnosEspera: 0, cancelados: 0, repetidos: 0, altas: 0, intensivos: 0, testsContestados: 0 };

test('la lista de espera sale por día y turno, el más próximo primero', () => {
  const r = esperaPorTurno(lista([
    turno('2027-01-03', '11:45', 'OCIO', [nino('A'), nino('B')]),
    turno('2027-01-02', '09:45', 'BABY', [nino('C')]),
    turno('2027-01-02', '11:45', 'BABY', []),
  ]));
  equal(r.map((t) => `${t.titulo}: ${t.texto}`), ['Sábado 2/1 · 09:45 · Baby: 1 en espera', 'Domingo 3/1 · 11:45 · Ocio: 2 en espera']);
});

test('en Entrenamientos solo la lista de espera de la semana abierta', () => {
  const r = esperaPorTurno(lista([turno('2027-01-03', '11:45', 'OCIO', [nino('A')]), turno('2027-01-04', '17:00', 'BABY', [nino('B')])]));
  equal(esperaDeSemana(r, '2026-12-28').map((t) => t.turno.fecha), ['2027-01-03']);
  equal(esperaDeSemana(r, ''), []);
});

test('a quien ya ha puesto Jose no se le cuenta como en espera', () => {
  const [t] = esperaPorTurno(lista([turno('2027-01-03', '11:45', 'OCIO', [nino('A'), nino('B', true)])]));
  equal(t.esperan, 1);
  equal(t.texto, '1 en espera · 1 por confirmar en AimHarder');
  equal(esperaPorTurno(null), []);
});

test('solo salen las líneas con algo pendiente', () => {
  equal(filasPaco(NADA), []);
  const filas = filasPaco({ ...NADA, esperan: 3, turnosEspera: 2, cancelados: 1, repetidos: 2 });
  equal(filas.map((f) => [f.id, f.detalle, f.total]), [['espera', 'En 2 turnos', 3], ['bajas', '1 ha cancelado · 2 en varios turnos', 3]]);
  equal(tituloPaco(0), 'Todo al día');
  equal(tituloPaco(1), 'Te espera 1 cosa');
});

test('avisos: lo que pide algo, lo que solo informa y lo que sobra', () => {
  const a = (id: string, tipo: string, h: string) => ({ id, tipo, titulo: '', cuerpo: '', created_at: `2026-12-29T${h}:00Z` });
  const avisos = [a('1', 'PARTE_MANANA', '07:00'), a('2', 'PARTE_MANANA', '08:00'), a('3', 'CANCELACION_AIMHARDER', '09:00'), a('4', 'CAMBIO_TURNO_FAMILIA', '10:00'), a('5', 'CAMBIO_TURNO_FAMILIA', '11:00')];
  const ids = (x: { id: string }[]) => x.map((y) => y.id).sort();
  const r = repartirAvisos(avisos, true);
  equal([ids(r.piden), ids(r.saber), ids(r.sobran)], [['4', '5'], ['2'], ['1', '3']]);
  // Si no se han podido leer las bajas, el aviso de cancelación no se esconde.
  equal(ids(repartirAvisos(avisos, false).sobran), ['1']);
});
