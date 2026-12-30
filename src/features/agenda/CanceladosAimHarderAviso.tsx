import { useCallback, useEffect, useState } from 'react';
import {
  agruparCancelados,
  canceladosPendientes,
  etiquetaTurno,
  horasRepaso,
  textoCancelo,
  textoHace,
  textoResumenCancelados,
  turnosSinRepasoFiable,
  type CanceladoAimHarder,
  type RepasoTurno,
} from './canceladosAimHarderLogic';
import {
  cargarCanceladosAimHarder,
  cargarRepasoCanceladosAimHarder,
  dejarCanceladoAimHarder,
  quitarCanceladoAimHarder,
} from '../../services/aimharder/canceladosAimHarderService';

// Cancelados en AimHarder (03/11; desde el 30/12 en la pantalla de Paco): aviso con los niños que han
// cancelado en AimHarder y siguen en una sesión (y quizá en un grupo) de la
// app. «Quitar» los saca de la sesión y del grupo; «Dejar» lo mantiene y deja
// de avisar. Si la función aún no existe en Supabase, no enseña nada.

type Props = {
  hoyIso: string;
  /** Cambia al pulsar «Actualizar» en la Agenda: vuelve a consultar. */
  refresco?: number;
  soloLectura?: boolean;
  onCambios: () => Promise<void> | void;
};

export function CanceladosAimHarderAviso({ hoyIso, refresco, soloLectura, onCambios }: Props) {
  const [filas, setFilas] = useState<CanceladoAimHarder[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  // 05/11: hace cuánto se comprobó cada turno (para saber si fiarse).
  const [repaso, setRepaso] = useState<RepasoTurno[] | null>(null);
  const [verRepaso, setVerRepaso] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setFilas(canceladosPendientes(await cargarCanceladosAimHarder(hoyIso), hoyIso));
    } catch {
      // Sin la función en Supabase (o sin permiso) el aviso no aparece.
      setFilas([]);
    }
    try {
      setRepaso(await cargarRepasoCanceladosAimHarder(hoyIso));
    } catch {
      setRepaso(null);
    }
  }, [hoyIso]);

  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => void cargar(), 5 * 60000);
    const alVolver = () => document.visibilityState === 'visible' && void cargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);

  useEffect(() => {
    if (refresco) void cargar();
  }, [refresco, cargar]);

  const ahoraMs = Date.now();
  const turnosRepaso = (repaso || []).filter((t) => t.ninos > 0);
  const flojos = turnosSinRepasoFiable(turnosRepaso, hoyIso, ahoraMs);

  // Línea de repaso: dice si la comprobación es reciente o si no conviene fiarse.
  const lineaRepaso = turnosRepaso.length ? (
    <div className="pp-tarjeta">
      <p className={flojos.length ? 'pp-ojo' : 'pp-hecho'}>
        {flojos.length
          ? `Repaso de AimHarder sin terminar en ${flojos.length === 1 ? '1 turno' : `${flojos.length} turnos`} de hoy/mañana: no te fíes todavía de que nadie cancelara.`
          : filas.length
          ? 'Turnos de hoy y mañana comprobados hace menos de 6 h.'
          : 'Nadie ha cancelado. Turnos de hoy y mañana comprobados hace menos de 6 h.'}
      </p>
      <button type="button" aria-expanded={verRepaso} onClick={() => setVerRepaso((x) => !x)}>
        {verRepaso ? 'Plegar' : 'Ver repaso'}
      </button>
      {verRepaso && (
        <ul>
          {turnosRepaso.map((t) => (
            <li key={t.sesion_id} className={flojos.includes(t) ? 'pp-ojo' : undefined}>
              {etiquetaTurno(t.fecha, t.hora_inicio, t.modalidad)} · {t.ninos} niños · comprobado {textoHace(horasRepaso(t, ahoraMs))}
              {t.sin_vincular ? ` · ${t.sin_vincular} sin enlazar con AimHarder (no se pueden comprobar)` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null;

  if (!filas.length && !mensaje) return lineaRepaso;

  const turnos = agruparCancelados(filas);
  const quitables = filas.filter((f) => !f.protegido);

  async function quitar(lista: CanceladoAimHarder[]) {
    const fallos: string[] = [];
    const hechos: string[] = [];
    for (const f of lista) {
      setOcupado(f.sesion_alumno_id);
      try {
        await quitarCanceladoAimHarder(f.sesion_alumno_id);
        hechos.push(f.alumno);
      } catch (e) {
        fallos.push(`${f.alumno}: ${e instanceof Error ? e.message : 'no se pudo quitar'}`);
      }
    }
    setOcupado(null);
    setMensaje(
      [
        hechos.length ? `Quitado${hechos.length === 1 ? '' : 's'}: ${hechos.join(', ')}.` : '',
        fallos.length ? `No se pudo: ${fallos.join(' · ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    await cargar();
    await onCambios();
  }

  async function dejar(f: CanceladoAimHarder) {
    setOcupado(f.sesion_alumno_id);
    try {
      await dejarCanceladoAimHarder(f.sesion_id, f.alumno_id);
      setMensaje(`${f.alumno} se queda en la sesión; no volveré a avisar de él en este turno.`);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
    setOcupado(null);
    await cargar();
  }

  return (
    <>
      {turnos.map((t) => (
        <div key={t.clave} className="pp-tarjeta">
          <strong>{etiquetaTurno(t.fecha, t.hora, t.modalidad)}</strong>
          <ul>
            {t.filas.map((f) => (
              <li key={f.sesion_alumno_id}>
                <b>{f.alumno}</b>
                <small>
                  {f.grupo ? `${f.grupo}${f.grupo_publicado ? ' (publicado)' : ''}` : 'Sin grupo'} · {textoCancelo(f.cancelada_at)}
                  {f.protegido ? ' · tiene asistencia o reporte: no se puede quitar' : ''}
                </small>
                {!soloLectura && (
                  <div className="pp-botones">
                    {!f.protegido && (
                      <button type="button" className="pp-quitar" disabled={Boolean(ocupado)} onClick={() => void quitar([f])}>
                        {ocupado === f.sesion_alumno_id ? 'Quitando…' : 'Quitar del turno'}
                      </button>
                    )}
                    <button type="button" disabled={Boolean(ocupado)} title="Viene igualmente: se queda y no vuelvo a avisar" onClick={() => void dejar(f)}>
                      Dejar, viene igualmente
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!soloLectura && quitables.length > 1 && (
        <button
          type="button"
          className="pp-quitar"
          disabled={Boolean(ocupado)}
          onClick={() => {
            if (window.confirm(`¿Quitar a los ${quitables.length} niños que han cancelado de sus sesiones y grupos?`)) {
              void quitar(quitables);
            }
          }}
        >
          Quitar a los {quitables.length}
        </button>
      )}
      {mensaje && <p className="pp-aviso" role="status">{mensaje}</p>}
      {lineaRepaso}
    </>
  );
}
