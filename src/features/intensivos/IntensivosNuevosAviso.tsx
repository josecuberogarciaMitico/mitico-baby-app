import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cargarIntensivosNuevos, prepararAltasIntensivo } from '../../services/aimharder/listaAutomaticaService';
import { altasPorPreparar, textoAlta, type IntensivoNuevos } from './intensivosNuevosLogic';
import './IntensivosNuevosAviso.css';

// 30/12 (Jose): decir quién es nuevo en Intensivos sin pegar el listado. Deja preparada
// su Alta/Test (como en Baby y Ocio); enviarla y añadir a un niño lo hace siempre Jose.
type Props = {
  /** En Entrenamientos no enseña nada: solo prepara las altas. */
  oculto?: boolean;
  soloLectura?: boolean;
  onAltas?: () => void;
  onAnadir?: (intensivoId: string, alumnoId: string) => Promise<void>;
  onIrAltas?: () => void;
};

const CADA_MS = 5 * 60 * 1000;
const hechos = new Set<string>();
const motivos = new Map<string, string>();

export function IntensivosNuevosAviso({ oculto, soloLectura, onAltas, onAnadir, onIrAltas }: Props) {
  const [lista, setLista] = useState<IntensivoNuevos[]>([]);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const enCurso = useRef(false);
  const onAltasRef = useRef(onAltas);
  onAltasRef.current = onAltas;

  const cargar = useCallback(async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      let datos = (await cargarIntensivosNuevos()) || [];
      const pendientes = soloLectura ? [] : altasPorPreparar(datos, hechos);
      for (const p of pendientes) {
        const r = await prepararAltasIntensivo(p.intensivoId, p.nombres);
        p.nombres.forEach((n) => hechos.add(`${p.intensivoId}|${n}`));
        [...(r?.falta_dato || []), ...(r?.revisar || [])].forEach((x) => motivos.set(x.nombre.trim().toUpperCase(), x.motivo));
      }
      if (pendientes.length) {
        datos = (await cargarIntensivosNuevos()) || [];
        onAltasRef.current?.();
      }
      setLista(datos);
    } catch {
      // Si el servidor aún no tiene la función, queda «Volcar listado» como siempre.
    } finally {
      enCurso.current = false;
    }
  }, [soloLectura]);

  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void cargar(), CADA_MS);
    return () => window.clearInterval(t);
  }, [cargar]);

  const conNuevos = lista.filter((i) => i.nuevos.length > 0);
  if (oculto || !conNuevos.length) return null;

  async function anadir(intensivo: IntensivoNuevos, alumnoId: string, nombre: string) {
    if (!onAnadir || !window.confirm(`¿Añadir a ${nombre} a ${intensivo.intensivo}?`)) return;
    setOcupado(alumnoId);
    setError('');
    try {
      await onAnadir(intensivo.intensivoId, alumnoId);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo añadir.');
    } finally {
      setOcupado('');
    }
  }

  return (
    <div className="inv">
      {conNuevos.map((i) => (
        <section key={i.intensivoId}>
          <strong>
            {i.intensivo}: {i.nuevos.length} {i.nuevos.length === 1 ? 'niño' : 'niños'} de AimHarder sin añadir
          </strong>
          <ul>
            {i.nuevos.map((n) => (
              <li key={n.nombre}>
                <span>
                  <b>{n.nombre}</b>
                  {n.invitado ? ' (invitado)' : ''}
                  <small>{textoAlta(n, motivos.get(n.nombre.trim().toUpperCase()))}</small>
                </span>
                {!soloLectura && n.alumnoId && onAnadir && (
                  <button type="button" disabled={Boolean(ocupado)} onClick={() => void anadir(i, n.alumnoId as string, n.nombre)}>
                    {ocupado === n.alumnoId ? 'Añadiendo…' : 'Añadir al intensivo'}
                  </button>
                )}
                {!soloLectura && !n.alumnoId && onIrAltas && (
                  <button type="button" onClick={onIrAltas}>Ir a Altas / Test</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
