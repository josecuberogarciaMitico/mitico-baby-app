import { useEffect, useState } from 'react';
import { activarAvisosPush, estadoAvisosPush, probarAvisoPush, type EstadoAvisosPush } from '../../lib/avisosPacoClient';

// Avisos de Paco en este móvil. Antes ocupaba siempre la cabecera del chat.
const TEXTO: Record<EstadoAvisosPush, string> = {
  activo: 'Los avisos de Paco llegan a este móvil.',
  inactivo: 'Actívalos para que Paco te avise en este móvil.',
  bloqueado: 'Las notificaciones están bloqueadas. Actívalas en los Ajustes del móvil.',
  no_soportado: 'Para recibirlos, instala Mítico Baby en la pantalla de inicio y ábrela desde su icono.',
  error: 'No he podido comprobar los avisos en este móvil.',
};

export function PacoAjustesAvisos() {
  const [estado, setEstado] = useState<EstadoAvisosPush | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState('');

  const hacer = async (tarea: () => Promise<void>) => {
    setOcupado(true);
    setNota('');
    try {
      await tarea();
    } catch (e) {
      setNota(e instanceof Error ? e.message : 'No se ha podido completar.');
    } finally {
      setOcupado(false);
    }
  };
  const comprobar = () =>
    hacer(async () => {
      try {
        setEstado(await estadoAvisosPush());
      } catch (e) {
        setEstado('error');
        throw e;
      }
    });

  useEffect(() => {
    void comprobar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="pp-tarjeta">
      <strong>Avisos en este móvil</strong>
      <p>{estado ? TEXTO[estado] : 'Comprobando…'}</p>
      {estado === 'inactivo' && (
        <button type="button" className="pp-si" disabled={ocupado} onClick={() => void hacer(async () => setEstado(await activarAvisosPush()))}>
          Activar avisos
        </button>
      )}
      {estado === 'activo' && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => void hacer(async () => setNota((await probarAvisoPush()) ? 'Prueba enviada: te llegará en unos segundos.' : 'No se pudo enviar la prueba.'))}
        >
          Enviar una prueba
        </button>
      )}
      {estado === 'error' && <button type="button" disabled={ocupado} onClick={() => void comprobar()}>Reintentar</button>}
      {nota && <p role="status">{nota}</p>}
    </div>
  );
}
