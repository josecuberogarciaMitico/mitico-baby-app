import { useEffect, useRef, useState } from 'react';
import { lineasAvisoAltas, type PrepararAltasResultado } from '../../core/enrolment/altasEnvio';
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

  const lineas = lineasAvisoAltas(resultado);
  if (lineas.length === 0) return null;
  return (
    <button type="button" className="altas-test-aviso" onClick={onIr}>
      <span className="altas-test-aviso__titulo">Altas / Test</span>
      {lineas.map((l) => (
        <span key={l} className="altas-test-aviso__linea">
          {l}
        </span>
      ))}
      <span className="altas-test-aviso__ir">Ir a Altas / Test →</span>
    </button>
  );
}
