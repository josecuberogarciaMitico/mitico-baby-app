import React, { useEffect, useRef, useState } from 'react';
import { QuickHelp } from '../shell/QuickHelp';
import { diaCortoCurso, diaSemana, moverMes, type Momento, type PanelCurso } from './cursosIntensivoLogic';
import { calcularFechasCuatroSesionesIntensivo } from './intensiveOperations';
import type { PlantillaCuatroSesionesIntensivoState } from './intensiveTypes';
import type { EstadoDiaIntensivo, SiguientePasoIntensivo } from './intensivoPasos';
import { quedaIrANovedades } from './novedadesIntensivos';
import './cursosIntensivo.css';

// Intensivos (02/01/2027, Jose: «muy lioso»). Dos pantallas en vez de una larga:
// · La lista: mes, cursos y, en cada uno, lo siguiente que toca con su botón.
// · El curso: sus días arriba y cuatro apartados (Niños, Grupos, Faltas y Cierre).
// Aquí solo se pinta; los datos y los guardados siguen en IntensivosScreen y App.

const FILTROS = [
  ['todos', 'Todos'],
  ['activos', 'Abiertos'],
  ['cerrados', 'Cerrados'],
  ['sin_alumnos', 'Sin niños'],
  ['proximos', 'Próximos'],
] as const;
export type FiltroCursos = (typeof FILTROS)[number][0];

const TEXTO_DIA: Record<EstadoDiaIntensivo['estado'], string> = {
  sin_grupos: 'Sin grupos',
  borrador: 'Sin publicar',
  publicado: 'Publicado',
  hecho: 'Hecho',
};

const Flecha = ({ izquierda }: { izquierda?: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={izquierda ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
);

export function CabeceraIntensivos(p: {
  mes: string;
  meses: { valor: string; etiqueta: string }[];
  ponerMes: (mes: string) => void;
  filtro: FiltroCursos;
  ponerFiltro: (f: FiltroCursos) => void;
  busqueda: string;
  ponerBusqueda: (t: string) => void;
  creando: boolean;
  alternarCrear: () => void;
  soloLectura: boolean;
}) {
  const filtrando = p.filtro !== 'todos' || Boolean(p.busqueda);
  const [abierto, setAbierto] = useState(filtrando);
  return (
    <header className="iv-cab">
      <div className="iv-cab-fila">
        <h2>Intensivos</h2>
        {!p.soloLectura && (
          <button type="button" className="iv-crear" aria-expanded={p.creando} onClick={p.alternarCrear}>
            {p.creando ? 'Cancelar' : '+ Crear curso'}
          </button>
        )}
      </div>
      <div className="iv-cab-fila">
        <div className="iv-mes">
          <button type="button" aria-label="Mes anterior" onClick={() => p.ponerMes(moverMes(p.mes, -1))}><Flecha izquierda /></button>
          {/* Desplegable en vez de <input type="month">: Safari no lo soporta. */}
          <select aria-label="Mes" value={p.mes} onChange={(e) => p.ponerMes(e.target.value)}>
            <option value="">Todos los meses</option>
            {p.meses.map((m) => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
          </select>
          <button type="button" aria-label="Mes siguiente" onClick={() => p.ponerMes(moverMes(p.mes, 1))}><Flecha /></button>
        </div>
        <button type="button" className={`iv-buscar${filtrando ? ' is-puesto' : ''}`} aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          <span>Buscar</span>
        </button>
      </div>
      {abierto && (
        <div className="iv-filtros">
          <input type="search" aria-label="Buscar un curso" value={p.busqueda} onChange={(e) => p.ponerBusqueda(e.target.value)} placeholder="Nombre, temporada o lugar" />
          <div role="group" aria-label="Qué cursos se ven">
            {FILTROS.map(([valor, texto]) => (
              <button key={valor} type="button" aria-pressed={p.filtro === valor} onClick={() => p.ponerFiltro(valor)}>{texto}</button>
            ))}
          </div>
          <QuickHelp pantalla="intensivos" />
        </div>
      )}
    </header>
  );
}

type Ritmo = PlantillaCuatroSesionesIntensivoState['tipo'];

/** Nombre, fechas y hora en un solo paso. Sin fecha, se crea el curso y los días se ponen luego. */
export function NuevoCurso(p: {
  temporada: string;
  lugar: string;
  horas: { inicio: string; fin: string };
  crearCurso: (nombre: string, lugar: string) => Promise<string>;
  crearDia: (intensivoId: string, fecha: string, inicio: string, fin: string) => Promise<unknown>;
  alTerminar: (intensivoId: string, primerDia: string) => Promise<void>;
  alFallar: (texto: string) => void;
}) {
  const [nombre, setNombre] = useState('');
  const [lugar, setLugar] = useState(p.lugar);
  const [ritmo, setRitmo] = useState<Ritmo>('cuatro_dias');
  const [fecha, setFecha] = useState('');
  const [inicio, setInicio] = useState(p.horas.inicio);
  const [fin, setFin] = useState(p.horas.fin);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const fechas = calcularFechasCuatroSesionesIntensivo(fecha, ritmo);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!nombre.trim() || !lugar.trim()) return setError('Pon el nombre y el lugar.');
    if (fecha && inicio >= fin) return setError('La hora de fin tiene que ser después de la de inicio.');
    setGuardando(true);
    setError('');
    let id = '';
    let fallo = '';
    try {
      id = await p.crearCurso(nombre.trim(), lugar.trim());
      if (!id) throw new Error('El servidor no ha confirmado el curso.');
      for (const f of fechas) await p.crearDia(id, f, inicio, fin);
    } catch (err) {
      const motivo = err instanceof Error ? err.message : '';
      if (!id) {
        setError(`No he podido crear el curso. ${motivo}`.trim());
        setGuardando(false);
        return;
      }
      fallo = `El curso está creado, pero faltan días: complétalos en «Cambiar fechas». ${motivo}`.trim();
    }
    await p.alTerminar(id, fechas[0] || '');
    if (fallo) p.alFallar(fallo); // Después de recargar, que limpia los errores.
  }

  return (
    <form className="iv-caja iv-nuevo" onSubmit={(e) => void crear(e)}>
      <h3>Curso nuevo</h3>
      <label>Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Intensivo Navidad" /></label>
      <fieldset>
        <legend>Sus 4 días</legend>
        <div className="iv-opciones">
          {([['cuatro_dias', '4 días seguidos'], ['dos_fines_semana', '2 fines de semana'], ['cuatro_domingos', '1 día por semana']] as [Ritmo, string][]).map(([valor, texto]) => (
            <button key={valor} type="button" aria-pressed={ritmo === valor} onClick={() => setRitmo(valor)}>{texto}</button>
          ))}
        </div>
      </fieldset>
      <div className="iv-nuevo-fila">
        <label>Primer día<input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label>Empieza<input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
        <label>Termina<input type="time" value={fin} onChange={(e) => setFin(e.target.value)} /></label>
      </div>
      {fechas.length > 0 && (
        <p className="iv-previa">{fechas.map((f) => <span key={f}>{diaCortoCurso(f)}/{Number(f.slice(5, 7))}</span>)}</p>
      )}
      {ritmo === 'dos_fines_semana' && fecha && diaSemana(fecha) !== 'sábado' && (
        <p className="iv-ojo">El primer día elegido es {diaSemana(fecha)}. Para dos fines de semana, elige un sábado.</p>
      )}
      <label>Lugar<input value={lugar} onChange={(e) => setLugar(e.target.value)} /></label>
      {error && <p className="iv-ojo" role="alert">{error}</p>}
      <button type="submit" className="iv-principal" disabled={guardando}>
        {guardando ? 'Creando…' : fechas.length ? 'Crear el curso y sus 4 días' : 'Crear el curso sin fechas'}
      </button>
      <small>Entra en {p.temporada ? `la temporada ${p.temporada}` : 'la temporada activa'}.</small>
    </form>
  );
}

export function DiasCurso({ estados, abrirDia, verGrupos }: { estados: EstadoDiaIntensivo[]; abrirDia: (diaId: string) => void; verGrupos: () => void }) {
  if (!estados.length) return null;
  return (
    <div className="iv-dias">
      {estados.map((e) => (
        <button key={e.diaId} type="button" className={`is-${e.estado}`} aria-label={`Día ${e.numero}, ${diaCortoCurso(e.fecha)}: ${e.texto}`} onClick={() => (e.estado === 'sin_grupos' ? verGrupos() : abrirDia(e.diaId))}>
          <small>Día {e.numero}</small>
          <b>{diaCortoCurso(e.fecha)}</b>
          <span>{TEXTO_DIA[e.estado]}</span>
        </button>
      ))}
    </div>
  );
}

export function LoSiguiente({ paso, hacer }: { paso: SiguientePasoIntensivo; hacer: () => void }) {
  if (!paso.boton) return <p className="iv-aldia">{paso.texto}</p>;
  return (
    <button type="button" className="iv-siguiente" onClick={hacer}>
      <span><small>Lo siguiente</small><b>{paso.boton}</b>{paso.texto}</span>
      <i><Flecha /></i>
    </button>
  );
}

type Datos = { nombre: string; fechas: string; hora: string; momento: Momento; ninos: number };

export function TarjetaCurso(p: Datos & { id: string; estados: EstadoDiaIntensivo[]; paso: SiguientePasoIntensivo | null; abrir: () => void; abrirDia: (diaId: string) => void; verGrupos: () => void; hacerPaso: () => void; children?: React.ReactNode }) {
  return (
    <article id={p.id} className="iv-caja iv-tarjeta">
      <button type="button" className="iv-abrir" onClick={p.abrir}>
        <span>
          <span className="iv-linea"><em className={`iv-momento is-${p.momento.tipo}`}>{p.momento.texto}</em><em className="iv-ninos">{p.ninos === 1 ? '1 niño' : `${p.ninos} niños`}</em></span>
          <strong>{p.nombre}</strong>
          <small>{p.fechas}{p.hora && <><br />{p.hora}</>}</small>
        </span>
        <Flecha />
      </button>
      <DiasCurso estados={p.estados} abrirDia={p.abrirDia} verGrupos={p.verGrupos} />
      {p.children}
      {p.paso && <LoSiguiente paso={p.paso} hacer={p.hacerPaso} />}
    </article>
  );
}

export type Apartado = { panel: PanelCurso; titulo: string; aviso?: number; hecho?: boolean };

export function CabeceraCurso(p: Datos & { lugar: string; estados: EstadoDiaIntensivo[]; volver: () => void; abrirDia: (diaId: string) => void; verGrupos: () => void; cambiarFechas: () => void; eliminar: () => void; soloLectura: boolean }) {
  const menu = useRef<HTMLDetailsElement | null>(null);
  const elegir = (accion: () => void) => () => { if (menu.current) menu.current.open = false; accion(); };
  return (
    <header className="iv-cab iv-cab--curso">
      <div className="iv-cab-fila">
        <button type="button" className="iv-volver" onClick={p.volver}><Flecha izquierda />Todos los cursos</button>
        {!p.soloLectura && (
          <details ref={menu} className="iv-menu" onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false; }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false; }}>
            <summary aria-label="Más opciones del curso">⋯</summary>
            <div>
              <button type="button" onClick={elegir(p.cambiarFechas)}>Cambiar fechas</button>
              <button type="button" className="is-peligro" onClick={elegir(p.eliminar)}>Eliminar el curso</button>
            </div>
          </details>
        )}
      </div>
      <h2>{p.nombre}</h2>
      <p>{p.fechas}{p.hora && ` · ${p.hora}`}<br />{p.lugar} · {p.momento.texto}</p>
      <DiasCurso estados={p.estados} abrirDia={p.abrirDia} verGrupos={p.verGrupos} />
    </header>
  );
}

export function ApartadosCurso({ id, apartados, abierto, abrir }: { id: string; apartados: Apartado[]; abierto: PanelCurso | ''; abrir: (panel: PanelCurso) => void }) {
  return (
    <nav id={id} className="iv-apartados" aria-label="Apartados del curso">
      {apartados.map((a) => (
        <button key={a.panel} type="button" aria-current={abierto === a.panel ? 'page' : undefined} onClick={() => abrir(a.panel)}>
          {a.titulo}
          {a.aviso ? <em>{a.aviso}</em> : a.hecho ? <i aria-label="hecho">✓</i> : null}
        </button>
      ))}
    </nav>
  );
}

/** Si se llega a un curso sin ningún apartado abierto, abre el que toca. Espera a que la ficha del niño elija el suyo. */
export function AbrirApartado({ abierto, abrir, volver }: { abierto: boolean; abrir: () => void; volver: () => void }) {
  const ref = useRef({ abrir, volver });
  ref.current = { abrir, volver };
  useEffect(() => {
    // Al tocar el número del menú se quiere ver el aviso, que está en la lista.
    if (quedaIrANovedades()) ref.current.volver();
  }, []);
  useEffect(() => {
    if (abierto) return;
    const t = window.setTimeout(() => ref.current.abrir(), 250);
    return () => window.clearTimeout(t);
  }, [abierto]);
  return null;
}

/** Antes de empezar no hay nada que cerrar: se dice, y queda a mano por si hace falta. */
export function CierrePlegado({ plegado, children }: { plegado: boolean; children: React.ReactNode }) {
  if (!plegado) return <>{children}</>;
  return (
    <>
      <p className="iv-nota">El curso no ha empezado. Al terminar, aquí confirmas los niveles, envías los informes a las familias y lo finalizas.</p>
      <details className="iv-mas"><summary>Ver el cierre ahora</summary><div>{children}</div></details>
    </>
  );
}

export type FilaAsistencia = { alumnoId: string; nombre: string; detalle: string; celdas: { diaId: string; estado: 'vino' | 'falto' | 'pendiente' | 'fuera' }[] };

export function TablaAsistencia({ dias, filas }: { dias: { id: string; numero: number; fecha: string }[]; filas: FilaAsistencia[] }) {
  const signo = { vino: ['✓', 'vino'], falto: ['✕', 'faltó'], pendiente: ['·', 'pendiente'], fuera: ['–', 'ya no está en el curso'] } as const;
  return (
    <div className="tc">
      <div className="tc-caja">
        <table>
          <thead><tr><th scope="col" aria-label="Niño" />{dias.map((d) => <th key={d.id} scope="col" className="iv-th">Día {d.numero}<small>{diaCortoCurso(d.fecha)}</small></th>)}</tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.alumnoId}>
                <th scope="row">{f.nombre}<small>{f.detalle}</small></th>
                {f.celdas.map((c) => <td key={c.diaId}><span className={`iv-asis is-${c.estado}`} role="img" aria-label={signo[c.estado][1]}>{signo[c.estado][0]}</span></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
