import { preguntarApp } from '../../components/dialogos';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AltaNivelInicialApp } from '../../core/enrolment/enrolmentTypes';
import { cargarIntensivosNuevos, prepararAltasIntensivo } from '../../services/aimharder/listaAutomaticaService';
import { altaDelNuevo, altasPorPreparar, pasoDelNuevo, resumenLectura, textoAlta, type IntensivoNuevos, type NuevoIntensivo } from './intensivosNuevosLogic';
import './IntensivosNuevosAviso.css';

// 30/12 (Jose): decir quién es nuevo en Intensivos sin pegar el listado, con su Alta/Test preparada.
// 31/12 (Jose): cada niño lleva su botón (enviar test, validar, añadir) aquí mismo y dentro del curso.
// Enviar, validar y añadir usan las mismas funciones que Altas / Test, con su pregunta de siempre.
type Props = {
  soloLectura?: boolean;
  /** Solo el jefe valida niveles y añade altas, como en Altas / Test. */
  puedeValidar?: boolean;
  /** Dentro de un curso: solo el suyo, y dice también cuántos hay en AimHarder. */
  soloIntensivoId?: string;
  /** En el aviso de arriba: el curso abierto ya lo enseña dentro. */
  ocultarIntensivoId?: string;
  altas: AltaNivelInicialApp[];
  onCargarAltas: () => Promise<void> | void;
  onEnviarAlta: (alta: AltaNivelInicialApp) => Promise<void>;
  onValidarAlta: (alta: AltaNivelInicialApp) => Promise<void>;
  onAnadirAlta: (alta: AltaNivelInicialApp, intensivoId: string) => Promise<void>;
  onAnadirFicha: (intensivoId: string, alumnoId: string) => Promise<void>;
  onVerAltas: () => void;
};

const CADA_MS = 5 * 60 * 1000;
const hechos = new Set<string>();
const motivos = new Map<string, string>();

// Una sola lectura a la vez aunque el aviso esté arriba y dentro del curso: así nunca se piden dos altas del mismo niño.
let lectura: Promise<IntensivoNuevos[]> | null = null;
function leer(preparar: boolean) {
  lectura ??= (async () => {
    let datos = (await cargarIntensivosNuevos()) || [];
    const pendientes = preparar ? altasPorPreparar(datos, hechos) : [];
    for (const p of pendientes) {
      const r = await prepararAltasIntensivo(p.intensivoId, p.nombres);
      p.nombres.forEach((n) => hechos.add(`${p.intensivoId}|${n}`));
      [...(r?.falta_dato || []), ...(r?.revisar || [])].forEach((x) => motivos.set(x.nombre.trim().toUpperCase(), x.motivo));
    }
    if (pendientes.length) datos = (await cargarIntensivosNuevos()) || [];
    return datos;
  })().finally(() => {
    lectura = null;
  });
  return lectura;
}

export function IntensivosNuevosAviso(props: Props) {
  const { soloLectura, puedeValidar, soloIntensivoId, ocultarIntensivoId, altas } = props;
  const [lista, setLista] = useState<IntensivoNuevos[]>([]);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const cargarAltasRef = useRef(props.onCargarAltas);
  cargarAltasRef.current = props.onCargarAltas;

  const cargar = useCallback(async () => {
    try {
      const datos = await leer(!soloLectura);
      setLista(datos);
      // Se tienen a mano antes de pulsar: el iPhone solo abre WhatsApp en el mismo toque.
      if (!soloLectura && !soloIntensivoId && datos.some((i) => i.nuevos.some((n) => n.alta))) void cargarAltasRef.current();
    } catch {
      // Si no se puede leer, queda «Pegar listado a mano».
    }
  }, [soloLectura, soloIntensivoId]);

  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void cargar(), CADA_MS);
    return () => window.clearInterval(t);
  }, [cargar]);

  // Tras enviar, validar o añadir cambian las altas: se vuelve a mirar el estado de cada niño.
  const firmaAltas = altas.map((a) => `${a.id}${a.estado}`).join();
  const primera = useRef(firmaAltas);
  useEffect(() => {
    if (primera.current === firmaAltas) return;
    primera.current = firmaAltas;
    void leer(false).then(setLista).catch(() => undefined);
  }, [firmaAltas]);

  const visibles = lista.filter((i) =>
    soloIntensivoId ? i.intensivoId === soloIntensivoId : i.nuevos.length > 0 && i.intensivoId !== ocultarIntensivoId
  );
  if (!visibles.length) return null;

  async function hacer(clave: string, accion: () => Promise<void>) {
    setOcupado(clave);
    setError('');
    try {
      await accion();
      setLista(await leer(false));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo hacer.');
    } finally {
      setOcupado('');
    }
  }

  function boton(i: IntensivoNuevos, n: NuevoIntensivo) {
    const alta = altaDelNuevo(n, i.intensivoId, altas);
    const paso = pasoDelNuevo(n, Boolean(alta));
    const clave = `${i.intensivoId}|${n.nombre}`;
    const b = (texto: string, accion: () => Promise<void>, suave = false) => (
      <button type="button" className={suave ? 'inv-suave' : undefined} disabled={Boolean(ocupado)} onClick={() => void hacer(clave, accion)}>
        {ocupado === clave && !suave ? 'Un momento…' : texto}
      </button>
    );
    const verAltas = (
      <button type="button" className="inv-suave" onClick={props.onVerAltas}>
        Ver en Altas / Test
      </button>
    );
    if (paso === 'anadir_ficha')
      return b('Añadir al intensivo', async () => {
        if (await preguntarApp(`¿Añadir a ${n.nombre} a ${i.intensivo}?`)) await props.onAnadirFicha(i.intensivoId, n.alumnoId as string);
      });
    if (alta && paso === 'enviar') return b('Enviar test por WhatsApp', () => props.onEnviarAlta(alta));
    if (alta && paso === 'reenviar') return b('Reenviar test', () => props.onEnviarAlta(alta), true);
    if (alta && paso === 'validar' && puedeValidar && alta.nivel_propuesto)
      return (
        <>
          {b(`Validar nivel ${alta.nivel_propuesto}`, () => props.onValidarAlta(alta))}
          {verAltas}
        </>
      );
    if (alta && paso === 'anadir_alta' && puedeValidar)
      return (
        <>
          {b('Añadir al intensivo', () => props.onAnadirAlta(alta, i.intensivoId))}
          {verAltas}
        </>
      );
    return verAltas;
  }

  return (
    <div className={`inv${visibles.every((i) => !i.nuevos.length) ? ' inv-bien' : ''}`}>
      {visibles.map((i) => (
        <section key={i.intensivoId}>
          <strong>
            {soloIntensivoId
              ? resumenLectura(i)
              : `${i.intensivo}: ${i.nuevos.length} ${i.nuevos.length === 1 ? 'niño' : 'niños'} de AimHarder sin añadir`}
          </strong>
          {i.nuevos.length > 0 && (
            <ul>
              {i.nuevos.map((n) => (
                <li key={n.nombre}>
                  <span>
                    <b>{n.nombre}</b>
                    {n.invitado ? ' (invitado)' : ''}
                    <small>{textoAlta(n, motivos.get(n.nombre.trim().toUpperCase()))}</small>
                  </span>
                  {!soloLectura && <div className="inv-botones">{boton(i, n)}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
