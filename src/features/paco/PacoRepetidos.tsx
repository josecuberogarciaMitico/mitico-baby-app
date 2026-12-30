import { useCallback, useEffect, useState } from 'react';
import { etiquetaTurno } from '../agenda/canceladosAimHarderLogic';
import { agruparRepetidos, consejoRepetido, type NinoRepetido, type TurnoRepetido } from '../agenda/repetidosSemanaLogic';
import { cargarRepetidosSemana, dejarRepetidoSemana, quitarRepetidoSemana } from '../../services/aimharder/canceladosAimHarderService';

// Niños en varios turnos la misma semana (11/11; desde el 30/12 en la pantalla de Paco). Suele pasar cuando oficina
// apunta al niño como invitado el día al que se cambia y no le quita la
// reserva del día de siempre. A veces es real: «Es correcto» deja de avisar.
// Si la función aún no existe en Supabase, no enseña nada.

type Props = {
  hoyIso: string;
  refresco?: number;
  soloLectura?: boolean;
  onCambios: () => Promise<void> | void;
};

export function PacoRepetidos({ hoyIso, refresco, soloLectura, onCambios }: Props) {
  const [ninos, setNinos] = useState<NinoRepetido[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setNinos(agruparRepetidos(await cargarRepetidosSemana(hoyIso)));
    } catch {
      setNinos([]);
    }
  }, [hoyIso]);

  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => void cargar(), 5 * 60000);
    return () => window.clearInterval(t);
  }, [cargar]);

  useEffect(() => {
    if (refresco) void cargar();
  }, [refresco, cargar]);

  if (!ninos.length && !mensaje) return null;

  async function quitar(n: NinoRepetido, t: TurnoRepetido) {
    if (!window.confirm(`¿Quitar a ${n.alumno} de ${etiquetaTurno(t.fecha, t.hora_inicio, t.modalidad)}${t.grupo ? ` (y de ${t.grupo})` : ''}?\n\nAcuérdate de quitarle también esa reserva en AimHarder: si no, volverá a salir al actualizar el listado.`)) return;
    setOcupado(t.sesion_alumno_id);
    try {
      await quitarRepetidoSemana(t.sesion_alumno_id);
      setMensaje(`${n.alumno} quitado de ${etiquetaTurno(t.fecha, t.hora_inicio, t.modalidad)}. Quítale también esa reserva en AimHarder.`);
      await cargar();
      await onCambios();
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : 'No se pudo quitar.');
    }
    setOcupado(null);
  }

  async function esCorrecto(n: NinoRepetido) {
    setOcupado(n.clave);
    try {
      await dejarRepetidoSemana(n.alumno_id, n.semana_inicio);
      setMensaje(`${n.alumno}: anotado que viene varios días; no vuelvo a avisar esta semana.`);
      await cargar();
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
    setOcupado(null);
  }

  return (
    <>
      {ninos.map((n) => (
        <div key={n.clave} className="pp-tarjeta">
          <strong>{n.alumno}</strong>
          <p>{consejoRepetido(n)}</p>
          <ul>
            {n.turnos.map((t) => (
              <li key={t.sesion_alumno_id}>
                <b>{etiquetaTurno(t.fecha, t.hora_inicio, t.modalidad)}</b>
                <small>
                  {[
                    t.grupo ? `${t.grupo}${t.grupo_publicado ? ' (publicado)' : ''}` : 'Sin grupo',
                    t.invitado ? 'invitado' : '',
                    t.sobraProbable ? 'parece que sobra' : '',
                    t.protegido ? 'tiene asistencia o reporte: no se puede quitar' : '',
                  ].filter(Boolean).join(' · ')}
                </small>
                {!soloLectura && !t.protegido && (
                  <button type="button" className={t.sobraProbable ? 'pp-quitar' : ''} disabled={Boolean(ocupado)} onClick={() => void quitar(n, t)}>
                    {ocupado === t.sesion_alumno_id ? 'Quitando…' : 'Quitar de este turno'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!soloLectura && (
            <button type="button" disabled={Boolean(ocupado)} title="Viene de verdad varios días: no vuelvo a avisar esta semana" onClick={() => void esCorrecto(n)}>
              {ocupado === n.clave ? 'Guardando…' : 'Es correcto, viene varios días'}
            </button>
          )}
        </div>
      ))}
      {mensaje && <p className="pp-aviso" role="status">{mensaje}</p>}
    </>
  );
}
