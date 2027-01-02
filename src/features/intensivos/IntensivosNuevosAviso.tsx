import { preguntarApp } from '../../components/dialogos';
import React, { useEffect, useRef, useState } from 'react';
import type { AltaNivelInicialApp } from '../../core/enrolment/enrolmentTypes';
import { altaDelNuevo, pasoDelNuevo, resumenLectura, textoAlta, type IntensivoNuevos, type NuevoIntensivo } from './intensivosNuevosLogic';
import { diaCorto } from './intensivosSinCrearLogic';
import { dejarEnElCurso, motivosAlta, refrescarNovedadesIntensivos, tomarIrANovedades, useNovedadesIntensivos } from './novedadesIntensivos';
import type { CanceladoIntensivo } from './novedadesIntensivosLogic';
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
  /** En la tarjeta del curso, en la lista: sin repetir su nombre y solo si hay algo que hacer. */
  enTarjeta?: boolean;
  /** En el aviso de arriba: los cursos que ya se ven lo llevan en su tarjeta. */
  ocultarIds?: string[];
  altas: AltaNivelInicialApp[];
  onCargarAltas: () => Promise<void> | void;
  onEnviarAlta: (alta: AltaNivelInicialApp) => Promise<void>;
  onValidarAlta: (alta: AltaNivelInicialApp) => Promise<void>;
  onAnadirAlta: (alta: AltaNivelInicialApp, intensivoId: string) => Promise<void>;
  onAnadirFicha: (intensivoId: string, alumnoId: string) => Promise<void>;
  onQuitar: (c: CanceladoIntensivo) => Promise<void>;
  onVerAltas: () => void;
};

export function IntensivosNuevosAviso(props: Props) {
  const { soloLectura, puedeValidar, soloIntensivoId, enTarjeta, ocultarIds, altas } = props;
  const { nuevos: lista, cancelados } = useNovedadesIntensivos();
  const caja = useRef<HTMLDivElement | null>(null);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const cargarAltasRef = useRef(props.onCargarAltas);
  cargarAltasRef.current = props.onCargarAltas;

  // Al entrar se mira otra vez, por si ha pasado un rato desde que se abrió la app.
  useEffect(() => {
    if (!soloLectura && !soloIntensivoId) void refrescarNovedadesIntensivos();
  }, [soloLectura, soloIntensivoId]);

  // Las altas se tienen a mano antes de pulsar: el iPhone solo abre WhatsApp en el mismo toque.
  const firmaNuevos = lista.flatMap((i) => i.nuevos.filter((n) => n.alta).map((n) => `${i.intensivoId}${n.nombre}${n.alta}`)).join();
  useEffect(() => {
    if (firmaNuevos && !soloLectura && !soloIntensivoId) void cargarAltasRef.current();
  }, [firmaNuevos, soloLectura, soloIntensivoId]);

  const nombreCurso = new Map([...cancelados.map((c) => [c.intensivoId, c.intensivo] as const), ...lista.map((i) => [i.intensivoId, i.intensivo] as const)]);
  const visibles = [...nombreCurso]
    .map(([intensivoId, intensivo]) => ({
      intensivoId,
      intensivo,
      lectura: lista.find((i) => i.intensivoId === intensivoId) || null,
      nuevos: lista.find((i) => i.intensivoId === intensivoId)?.nuevos || [],
      fuera: cancelados.filter((c) => c.intensivoId === intensivoId),
    }))
    .filter((i) => ((!soloIntensivoId || i.intensivoId === soloIntensivoId) && (i.nuevos.length + i.fuera.length > 0 || (Boolean(soloIntensivoId) && !enTarjeta)) && !ocultarIds?.includes(i.intensivoId)));

  const hayAlgo = visibles.length > 0;
  useEffect(() => {
    if (!hayAlgo || (soloIntensivoId && !enTarjeta) || !tomarIrANovedades()) return;
    // Después del desplazamiento que hace la app al cambiar de pantalla.
    const t = window.setTimeout(() => caja.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 450);
    return () => window.clearTimeout(t);
  }, [hayAlgo, soloIntensivoId, enTarjeta]);

  if (!hayAlgo) return null;

  async function hacer(clave: string, accion: () => Promise<void>) {
    setOcupado(clave);
    setError('');
    try {
      await accion();
      await refrescarNovedadesIntensivos();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo hacer.');
    } finally {
      setOcupado('');
    }
  }

  function boton(i: Pick<IntensivoNuevos, 'intensivoId' | 'intensivo'>, n: NuevoIntensivo) {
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
    <div ref={caja} className={`inv${visibles.every((i) => !i.nuevos.length && !i.fuera.length) ? ' inv-bien' : ''}`}>
      {visibles.map((i) => (
        <section key={i.intensivoId}>
          <strong>
            {soloIntensivoId && !enTarjeta && i.lectura
              ? resumenLectura(i.lectura, i.fuera.length)
              : `${enTarjeta ? '' : `${i.intensivo}: `}${[
                  i.nuevos.length ? `${i.nuevos.length} ${i.nuevos.length === 1 ? 'niño' : 'niños'} de AimHarder sin añadir` : '',
                  i.fuera.length ? `${i.fuera.length} ${i.fuera.length === 1 ? 'ha cancelado' : 'han cancelado'}` : '',
                ].filter(Boolean).join(' · ')}`}
          </strong>
          {i.nuevos.length + i.fuera.length > 0 && (
            <ul>
              {i.nuevos.map((n) => (
                <li key={n.nombre}>
                  <span>
                    <b>{n.nombre}</b>
                    {n.invitado ? ' (invitado)' : ''}
                    <small>{textoAlta(n, motivosAlta.get(n.nombre.trim().toUpperCase()))}</small>
                  </span>
                  {!soloLectura && <div className="inv-botones">{boton(i, n)}</div>}
                </li>
              ))}
              {i.fuera.map((c) => (
                <li key={c.alumnoId}>
                  <span>
                    <b>{c.alumno}</b>
                    <small>Ha cancelado en AimHarder: {c.fechas.map(diaCorto).join(', ')}</small>
                  </span>
                  {!soloLectura && (
                    <div className="inv-botones">
                      <button type="button" disabled={Boolean(ocupado)} onClick={() => void hacer(`q${c.alumnoId}`, () => props.onQuitar(c))}>
                        Quitar del curso
                      </button>
                      <button type="button" className="inv-suave" disabled={Boolean(ocupado)} onClick={() => dejarEnElCurso(c)}>
                        Se queda
                      </button>
                    </div>
                  )}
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
