import React, { useCallback, useEffect, useState } from 'react';
import { pedirTextoApp } from '../../components/dialogos';
import { cargarIntensivosNuevos, cargarListaAutomatica } from '../../services/aimharder/listaAutomaticaService';
import type { TurnoLista } from '../agenda/listaAutomaticaLogic';
import { diaCorto, diaLargo, horaFinIntensivo, intensivosSinCrear, nombreSugerido, preguntaCrear, type DiaCurso, type IntensivoSinCrear } from './intensivosSinCrearLogic';
import './IntensivosNuevosAviso.css';

// 31/12 (Jose): avisar de un intensivo que tiene niños en AimHarder y no está creado en la app.
// Solo se crea si Jose lo confirma, con las mismas funciones que «Crear intensivo» y «Fechas».
type Props = {
  soloLectura?: boolean;
  cursos: { intensivo_id: string; intensivo: string }[];
  dias: DiaCurso[];
  lugar: string;
  crearCurso: (nombre: string, lugar: string) => Promise<string>;
  crearDia: (intensivoId: string, fecha: string, inicio: string, fin: string) => Promise<unknown>;
  anadirNino: (intensivoId: string, alumnoId: string) => Promise<unknown>;
  alTerminar: (primerDia: string) => Promise<void>;
};

const CADA_MS = 5 * 60 * 1000;
const DIAS_LEIDOS = 13;
const fechaMadrid = (mas: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date(Date.now() + mas * 864e5));

export function IntensivosSinCrear(p: Props) {
  const [turnos, setTurnos] = useState<TurnoLista[]>([]);
  const [creando, setCreando] = useState('');
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setTurnos((await cargarListaAutomatica(fechaMadrid(0), fechaMadrid(DIAS_LEIDOS)))?.turnos || []);
    } catch {
      // Sin lectura no se avisa: crear a mano sigue igual.
    }
  }, []);
  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void cargar(), CADA_MS);
    return () => window.clearInterval(t);
  }, [cargar]);

  const { sinCrear, revisar } = intensivosSinCrear(turnos, p.dias);
  if (!sinCrear.length && !revisar.length && !error) return null;

  async function crear(i: IntensivoSinCrear) {
    const nombre = (await pedirTextoApp(preguntaCrear(i), nombreSugerido(i)))?.trim();
    if (!nombre) return;
    setCreando(i.clave);
    setError('');
    let paso = 'No he podido crear el curso';
    try {
      const id = await p.crearCurso(nombre, p.lugar);
      paso = 'El curso está creado, pero faltan días: complétalos en Fechas';
      for (const f of [...i.vistos, ...i.supuestos]) await p.crearDia(id, f, i.hora, horaFinIntensivo(i.hora));
      paso = 'El curso y sus días están creados, pero falta algún niño: añádelo desde el aviso de arriba';
      const suyo = ((await cargarIntensivosNuevos()) || []).find((x) => x.intensivoId === id);
      for (const n of suyo?.nuevos || []) if (n.alumnoId) await p.anadirNino(id, n.alumnoId);
    } catch (e) {
      setError(`${paso}. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      await p.alTerminar(i.vistos[0]);
      setCreando('');
    }
  }

  return (
    <div className="inv">
      {sinCrear.map((i) => (
        <section key={i.clave}>
          <strong>Hay un intensivo el {i.vistos.map(diaLargo).join(' y el ')} sin crear</strong>
          <ul>
            <li>
              <span>
                {i.hora} · {i.ninos.length} {i.ninos.length === 1 ? 'niño apuntado' : 'niños apuntados'} en AimHarder
              </span>
              {!p.soloLectura && (
                <button type="button" disabled={Boolean(creando)} onClick={() => void crear(i)}>
                  {creando === i.clave ? 'Creando…' : 'Crear el curso'}
                </button>
              )}
            </li>
          </ul>
        </section>
      ))}
      {revisar.map((r) => {
        const curso = p.cursos.find((c) => c.intensivo_id === r.intensivoId)?.intensivo || 'un curso';
        return (
          <section key={r.clave}>
            <strong>{curso}: revisa sus fechas</strong>
            <small>
              {r.horaCurso
                ? `El ${diaCorto(r.fecha)} empieza a las ${r.horaCurso} en la app y a las ${r.hora} en AimHarder. Pon la misma hora para que se enlacen.`
                : `En AimHarder también hay clase el ${diaCorto(r.fecha)} a las ${r.hora}, y ese día no está en el curso.`}
            </small>
          </section>
        );
      })}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
