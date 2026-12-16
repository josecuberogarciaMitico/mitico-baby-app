import { useEffect, useRef, useState } from 'react';
import { totalPorHacerAltas, type PrepararAltasResultado } from '../../core/enrolment/altasEnvio';
import './AltasTestAviso.css';

// 16/12/2026 (Jose): un único aviso de Altas / Test en Entrenamientos.
// Al aparecer, el servidor crea solo el alta de los niños nuevos de los
// listados (Baby y Ocio) con los datos de AimHarder. Aquí no se crea ni se
// envía nada: solo se avisa y se lleva a Altas / Test.
type Props = {
  ejecutarFuncionAuthJson: <T>(name: string, body?: Record<string, unknown>) => Promise<T>;
  /** Cambia cuando se carga / refresca / pega un listado: vuelve a mirar. */
  refrescoClave?: unknown;
  onIr: () => void;
};

const CADA_MS = 3 * 60 * 1000;

export function AltasTestAviso({ ejecutarFuncionAuthJson, refrescoClave, onIr }: Props) {
  const [resultado, setResultado] = useState<PrepararAltasResultado | null>(null);
  const enCurso = useRef(false);

  async function mirar() {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      setResultado(await ejecutarFuncionAuthJson<PrepararAltasResultado>('preparar_altas_test_app', {}));
    } catch {
      // Si el servidor aún no tiene la función, no se enseña nada (como antes).
    } finally {
      enCurso.current = false;
    }
  }

  useEffect(() => {
    void mirar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refrescoClave]);

  useEffect(() => {
    const t = window.setInterval(() => void mirar(), CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === 'visible') void mirar();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 16/12 (bandeja): solo un número; los nombres están en Altas / Test.
  // La ✕ lo esconde hasta mañana o hasta que haya más cosas por hacer.
  const total = totalPorHacerAltas(resultado);
  const [cerrado, setCerrado] = useState(leerCerrado);
  if (total === 0 || (cerrado && cerrado.dia === hoy() && total <= cerrado.total)) return null;
  function cerrar() {
    const valor = { dia: hoy(), total };
    try {
      window.localStorage.setItem(CLAVE_CERRADO, JSON.stringify(valor));
    } catch {
      // Sin almacenamiento: se cierra solo hasta recargar.
    }
    setCerrado(valor);
  }
  return (
    <span className="altas-test-aviso">
      <button type="button" className="altas-test-aviso__abrir" onClick={onIr}>
        <span className="altas-test-aviso__titulo">Altas test</span>
        <span className="altas-test-aviso__linea">{total} por hacer</span>
        <span className="altas-test-aviso__ir">Abrir →</span>
      </button>
      <button type="button" className="altas-test-aviso__cerrar" onClick={cerrar} aria-label="Cerrar aviso de Altas test">
        ✕
      </button>
    </span>
  );
}

const CLAVE_CERRADO = 'mitico.altasTestAviso.cerrado';
type Cerrado = { dia: string; total: number };
function hoy(): string {
  return new Date().toISOString().slice(0, 10);
}
function leerCerrado(): Cerrado | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(CLAVE_CERRADO) || 'null');
    return v && typeof v.dia === 'string' && typeof v.total === 'number' ? v : null;
  } catch {
    return null;
  }
}
