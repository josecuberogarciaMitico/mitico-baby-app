import { useCallback, useEffect, useState } from 'react';
import { cargarPreparadosGrandeSemana } from '../../services/agenda/pistaGrandeService';
import type { PreparadoGrande } from '../baby/pistaGrandeCache';

// A+ preparados para la pista grande, dentro de la pantalla de Paco. El aviso de
// Entrenamientos es PreparadosGrandeAviso.

type Props = { semanaInicio: string };

function diaSemana(f: string) {
  return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][new Date(`${f.slice(0, 10)}T12:00:00Z`).getUTCDay()];
}

function fechaCorta(f: string | null) {
  const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}` : '';
}

export function PacoPreparados({ semanaInicio }: Props) {
  const [filas, setFilas] = useState<PreparadoGrande[]>([]);

  // 11/11: solo los apuntados en la semana que se está viendo.
  const cargar = useCallback(async () => {
    if (!semanaInicio) return setFilas([]);
    const fin = new Date(`${semanaInicio.slice(0, 10)}T12:00:00Z`);
    fin.setUTCDate(fin.getUTCDate() + 6);
    try {
      setFilas(await cargarPreparadosGrandeSemana(semanaInicio.slice(0, 10), fin.toISOString().slice(0, 10)));
    } catch {
      setFilas([]);
    }
  }, [semanaInicio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const listos = filas.filter((f) => f.estado === 'listo');
  const casi = filas.filter((f) => f.estado === 'casi');
  if (!filas.length) return <p className="pp-vacio">Esta semana no hay niños de A+ preparados.</p>;

  return (
    <>
      {[...listos, ...casi].map((f) => (
        <div key={f.alumno_id} className="pp-tarjeta">
          <strong>{f.alumno}{f.estado === 'listo' ? '' : ' · casi'}</strong>
          {(f.turnos || []).map((t) => (
            <p key={`${t.fecha}${t.hora}`}>
              {diaSemana(t.fecha)} {fechaCorta(t.fecha)} · {t.hora} · {t.modalidad} · {t.grupo || 'sin grupo todavía'}
            </p>
          ))}
          <p>
            {f.motivo}
            {f.fecha ? ` (dato del ${fechaCorta(f.fecha)})` : ''}
          </p>
        </div>
      ))}
      <p>Al recomendar grupos, si hay 2 o más en el turno van juntos en «A+ · listos para la grande».</p>
    </>
  );
}
