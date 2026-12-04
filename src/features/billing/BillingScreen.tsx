// Tanda 6 (04/12/2026): pantalla «Cobros» (Dirección) sacada de App.tsx tal
// cual, sin cambiar lo que hace. Los datos y acciones siguen viviendo en
// App.tsx y llegan por «ctx», como en DailySummaryScreen.
import type { Dispatch, SetStateAction } from 'react';
import {
  agendaBloqueBlanco,
  agendaCabeceraLinea,
  agendaHero,
  avisoCompleto,
  avisoPendiente,
  bloqueTexto,
  botonMenu,
  botonMini,
  botonPeligroMini,
  botonPrincipal,
  botonSecundario,
  buscador,
  formatearEuros,
  formatearFecha,
  gridFormulario,
  inputCampo,
  labelCampo,
  miniTarjetaBlanca,
  nombreMes,
  selectCampo,
  tarjeta,
  textareaCampo,
} from '../../lib/appHelpers';
import { cobroManualInicial } from './billingOperations';
import type { CobroDetalleMensual, CobroManualFormState, CobroMensual } from './billingTypes';

type FiltroCobros = 'todos' | 'pendiente' | 'cerrado' | 'incidencias' | 'este_mes';

export type BillingScreenCtx = {
  abrirEntrenoManualCobro: (cobro: CobroMensual) => void;
  abrirPdfCobroEntrenador: (cobro: CobroMensual) => void;
  abrirPdfCobrosConjunto: () => void;
  anioCobros: number;
  aniosCobrosOpciones: number[];
  busquedaCobros: string;
  cambiarEstadoCobro: (cobro: CobroMensual, estado: string) => Promise<void>;
  cargando: boolean;
  cargarCobros: (periodo?: { anio: number; mes: number }) => Promise<void>;
  cargarCobrosDesdeSemanaActiva: () => Promise<void>;
  cobrosFiltrados: CobroMensual[];
  crearAjusteCobro: (cobro: CobroMensual) => Promise<void>;
  crearEntrenoManualCobro: () => Promise<void>;
  detallesDeCobro: (entrenadorId: string) => CobroDetalleMensual[];
  eliminarEntrenoManualCobro: (detalleCobro: CobroDetalleMensual) => Promise<void>;
  entrenoManualCobroAbiertoId: string;
  error: string;
  filtroCobros: FiltroCobros;
  formCobroManual: CobroManualFormState;
  guardarTarifaCobro: (cobro: CobroMensual) => Promise<void>;
  horaCorta: (valor: string) => string;
  limpiarAjustesCobro: (cobro: CobroMensual) => Promise<void>;
  mesCobros: number;
  renderAyudaRapidaPantallaApp: () => JSX.Element;
  setAnioCobros: Dispatch<SetStateAction<number>>;
  setBusquedaCobros: Dispatch<SetStateAction<string>>;
  setEntrenoManualCobroAbiertoId: Dispatch<SetStateAction<string>>;
  setFiltroCobros: Dispatch<SetStateAction<FiltroCobros>>;
  setFormCobroManual: Dispatch<SetStateAction<CobroManualFormState>>;
  setMesCobros: Dispatch<SetStateAction<number>>;
  setTarifasEditadasCobros: Dispatch<SetStateAction<Record<string, string>>>;
  tarifasEditadasCobros: Record<string, string>;
  totalBabyCobrosMes: number;
  totalGeneralCobrosMes: number;
  totalIntensivosCobrosMes: number;
  totalOcioCobrosMes: number;
  totalTurnosCobrosMes: number;
};

export function BillingScreen({ ctx }: { ctx: BillingScreenCtx }) {
  const {
    abrirEntrenoManualCobro,
    abrirPdfCobroEntrenador,
    abrirPdfCobrosConjunto,
    anioCobros,
    aniosCobrosOpciones,
    busquedaCobros,
    cambiarEstadoCobro,
    cargando,
    cargarCobros,
    cargarCobrosDesdeSemanaActiva,
    cobrosFiltrados,
    crearAjusteCobro,
    crearEntrenoManualCobro,
    detallesDeCobro,
    eliminarEntrenoManualCobro,
    entrenoManualCobroAbiertoId,
    error,
    filtroCobros,
    formCobroManual,
    guardarTarifaCobro,
    horaCorta,
    limpiarAjustesCobro,
    mesCobros,
    renderAyudaRapidaPantallaApp,
    setAnioCobros,
    setBusquedaCobros,
    setEntrenoManualCobroAbiertoId,
    setFiltroCobros,
    setFormCobroManual,
    setMesCobros,
    setTarifasEditadasCobros,
    tarifasEditadasCobros,
    totalBabyCobrosMes,
    totalGeneralCobrosMes,
    totalIntensivosCobrosMes,
    totalOcioCobrosMes,
    totalTurnosCobrosMes,
  } = ctx;

  return (
    <section
      style={{
        display: 'grid',
        gap: 16,
        minWidth: 0,
      }}
    >
      <article
        style={{
          ...agendaHero,
          border: '1px solid rgba(16,185,129,0.28)',
          background:
            'linear-gradient(135deg, #062d3f 0%, #083b4d 58%, #0b5d4f 100%)',
          boxShadow: '0 18px 44px rgba(15,23,42,0.16)',
          color: '#ffffff',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 440px' }}>
          <p
            style={{
              margin: '0 0 5px',
              color: '#86efac',
              fontWeight: 950,
              fontSize: 11,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
            }}
          >
            Dirección · control mensual
          </p>
          <h2 style={{ margin: 0, color: '#ffffff', fontSize: 30 }}>
            Cobros entrenadores
          </h2>
          {renderAyudaRapidaPantallaApp()}
          <p
            style={{
              margin: '8px 0 0',
              color: '#cbd5e1',
              lineHeight: 1.45,
              maxWidth: 760,
            }}
          >
            Resumen mensual unificado de Baby, Intensivos y Ocio. Turnos,
            tarifas, ajustes y cierre del mes en una sola vista.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            onClick={() => void cargarCobrosDesdeSemanaActiva()}
            style={{
              ...botonSecundario,
              background: 'rgba(255,255,255,0.10)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
            title="Vuelve al mes correspondiente a la semana de trabajo activa"
          >
            Actualizar
          </button>
          <button
            onClick={abrirPdfCobrosConjunto}
            style={{
              ...botonPrincipal,
              background: '#ffffff',
              color: '#064e3b',
              boxShadow: 'none',
            }}
          >
            PDF conjunto dirección
          </button>
        </div>
      </article>

      <article
        style={{
          ...agendaBloqueBlanco,
          border: '1px solid #dbeafe',
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.99), rgba(248,250,252,0.98))',
          boxShadow: '0 10px 28px rgba(15, 23, 42, 0.05)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div>
            <p
              style={{
                margin: '0 0 3px',
                color: '#64748b',
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              Periodo
            </p>
            <h3 style={{ margin: 0, color: '#172033' }}>Mes a revisar</h3>
          </div>
          <span
            style={{
              padding: '7px 11px',
              borderRadius: 999,
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1d4ed8',
              fontSize: 12,
              fontWeight: 900,
            }}
          >
            {nombreMes(mesCobros)} {anioCobros}
          </span>
        </div>

        <div style={gridFormulario}>
          <label style={labelCampo}>
            Año
            <select
              value={anioCobros}
              onChange={(e) => setAnioCobros(Number(e.target.value))}
              style={selectCampo}
            >
              {aniosCobrosOpciones.map((anio) => (
                <option key={anio} value={anio}>
                  {anio}
                </option>
              ))}
            </select>
          </label>
          <label style={labelCampo}>
            Mes
            <select
              value={mesCobros}
              onChange={(e) => setMesCobros(Number(e.target.value))}
              style={selectCampo}
            >
              {Array.from({ length: 12 }, (_, indice) => indice + 1).map(
                (mes) => (
                  <option key={mes} value={mes}>
                    {nombreMes(mes)}
                  </option>
                )
              )}
            </select>
          </label>
          <div style={{ ...labelCampo, justifyContent: 'flex-end' }}>
            <button onClick={() => cargarCobros()} style={botonPrincipal}>
              Ver mes
            </button>
          </div>
        </div>
      </article>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 10,
        }}
      >
        <article
          style={{
            ...miniTarjetaBlanca,
            border: '1px solid #bfdbfe',
            background:
              'linear-gradient(135deg, #eff6ff, rgba(255,255,255,0.98))',
          }}
        >
          <strong style={{ color: '#1d4ed8' }}>Total mes</strong>
          <p
            style={{
              fontSize: 26,
              fontWeight: 950,
              margin: '8px 0 0',
              color: '#172033',
            }}
          >
            {formatearEuros(totalGeneralCobrosMes)}
          </p>
        </article>
        <article
          style={{
            ...miniTarjetaBlanca,
            border: '1px solid #cbd5e1',
            background:
              'linear-gradient(135deg, #f8fafc, rgba(255,255,255,0.98))',
          }}
        >
          <strong style={{ color: '#475569' }}>Turnos</strong>
          <p
            style={{
              fontSize: 26,
              fontWeight: 950,
              margin: '8px 0 0',
              color: '#172033',
            }}
          >
            {totalTurnosCobrosMes}
          </p>
        </article>
        <article
          style={{
            ...miniTarjetaBlanca,
            border: '1px solid #bfdbfe',
            background:
              'linear-gradient(135deg, #eff6ff, rgba(255,255,255,0.98))',
          }}
        >
          <strong style={{ color: '#2563eb' }}>Baby</strong>
          <p
            style={{
              fontSize: 26,
              fontWeight: 950,
              margin: '8px 0 0',
              color: '#172033',
            }}
          >
            {totalBabyCobrosMes}
          </p>
        </article>
        <article
          style={{
            ...miniTarjetaBlanca,
            border: '1px solid #fed7aa',
            background:
              'linear-gradient(135deg, #fff7ed, rgba(255,255,255,0.98))',
          }}
        >
          <strong style={{ color: '#ea580c' }}>Intensivos</strong>
          <p
            style={{
              fontSize: 26,
              fontWeight: 950,
              margin: '8px 0 0',
              color: '#172033',
            }}
          >
            {totalIntensivosCobrosMes}
          </p>
        </article>
        <article
          style={{
            ...miniTarjetaBlanca,
            border: '1px solid #bbf7d0',
            background:
              'linear-gradient(135deg, #f0fdf4, rgba(255,255,255,0.98))',
          }}
        >
          <strong style={{ color: '#16a34a' }}>Ocio</strong>
          <p
            style={{
              fontSize: 26,
              fontWeight: 950,
              margin: '8px 0 0',
              color: '#172033',
            }}
          >
            {totalOcioCobrosMes}
          </p>
        </article>
      </section>

      <article
        style={{
          ...agendaBloqueBlanco,
          padding: 12,
          border: '1px solid #e2e8f0',
          boxShadow: '0 8px 22px rgba(15, 23, 42, 0.04)',
        }}
      >
        <input
          value={busquedaCobros}
          onChange={(e) => setBusquedaCobros(e.target.value)}
          placeholder="Buscar entrenador, temporada, mes, modalidad o estado..."
          style={{ ...buscador, marginBottom: 10 }}
        />

        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            overflowX: 'auto',
            overscrollBehaviorX: 'contain',
            paddingBottom: 2,
          }}
        >
          <button
            onClick={() => setFiltroCobros('todos')}
            style={botonMenu(filtroCobros === 'todos')}
          >
            Todos
          </button>
          <button
            onClick={() => setFiltroCobros('pendiente')}
            style={botonMenu(filtroCobros === 'pendiente')}
          >
            Pendiente
          </button>
          <button
            onClick={() => setFiltroCobros('cerrado')}
            style={botonMenu(filtroCobros === 'cerrado')}
          >
            Cerrado / pagado
          </button>
          <button
            onClick={() => setFiltroCobros('incidencias')}
            style={botonMenu(filtroCobros === 'incidencias')}
          >
            Con incidencias
          </button>
          <button
            onClick={() => setFiltroCobros('este_mes')}
            style={botonMenu(filtroCobros === 'este_mes')}
          >
            Este mes
          </button>
        </div>
      </article>

      {cargando && (
        <article
          style={{
            ...agendaBloqueBlanco,
            border: '1px solid #dbeafe',
            color: '#1d4ed8',
            fontWeight: 800,
          }}
        >
          Cargando cobros...
        </article>
      )}

      {!cargando && cobrosFiltrados.length === 0 && !error && (
        <article
          style={{
            ...tarjeta,
            border: '1px solid #cbd5e1',
            background:
              'linear-gradient(135deg, #f8fafc, rgba(255,255,255,0.98))',
          }}
        >
          <p
            style={{
              margin: '0 0 4px',
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#64748b',
            }}
          >
            Resultado del mes
          </p>
          <h3 style={{ margin: 0 }}>Sin cobros</h3>
          <p style={{ margin: '7px 0 0', color: '#64748b' }}>
            No hay turnos con entrenador asignado para este mes. Cuando
            prepares o publiques grupos de Baby, Intensivos u Ocio,
            aparecerán aquí.
          </p>
        </article>
      )}

      <section style={{ display: 'grid', gap: 14, minWidth: 0 }}>
        {cobrosFiltrados.map((cobro) => {
          const detalles = detallesDeCobro(cobro.entrenador_id);
          const estadoCobro = String(cobro.estado_mes || 'abierto').toLowerCase();
          const colorEstado =
            estadoCobro === 'pagado'
              ? '#16a34a'
              : estadoCobro === 'cerrado'
              ? '#2563eb'
              : estadoCobro === 'revisado'
              ? '#7c3aed'
              : '#f59e0b';
          const fondoEstado =
            estadoCobro === 'pagado'
              ? '#f0fdf4'
              : estadoCobro === 'cerrado'
              ? '#eff6ff'
              : estadoCobro === 'revisado'
              ? '#f5f3ff'
              : '#fffbeb';

          return (
            <article
              key={`${cobro.entrenador_id}-${cobro.anio}-${cobro.mes}`}
              style={{
                ...tarjeta,
                minWidth: 0,
                border: '1px solid #e2e8f0',
                borderLeft: `5px solid ${colorEstado}`,
                boxShadow: '0 12px 30px rgba(15, 23, 42, 0.06)',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.99), rgba(248,250,252,0.96))',
              }}
            >
              <div
                style={{
                  ...agendaCabeceraLinea,
                  gap: 14,
                  alignItems: 'flex-start',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    <h3 style={{ margin: 0, color: '#172033' }}>
                      {cobro.entrenador}
                    </h3>
                    <span
                      style={{
                        padding: '5px 9px',
                        borderRadius: 999,
                        background: fondoEstado,
                        border: `1px solid ${colorEstado}33`,
                        color: colorEstado,
                        fontSize: 11,
                        fontWeight: 950,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {cobro.estado_mes}
                    </span>
                  </div>
                  <p style={{ margin: '6px 0 0', color: '#64748b' }}>
                    {nombreMes(cobro.mes)} {cobro.anio} · {cobro.temporada}
                  </p>
                </div>
                <div style={{ textAlign: 'right', flex: '0 0 auto' }}>
                  <p
                    style={{
                      fontSize: 28,
                      fontWeight: 950,
                      margin: 0,
                      color: '#172033',
                    }}
                  >
                    {formatearEuros(cobro.total_mes)}
                  </p>
                  <p style={{ margin: '4px 0 0', color: '#64748b' }}>
                    {cobro.total_turnos_computables} turnos
                  </p>
                </div>
              </div>

              <section
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    'repeat(auto-fit, minmax(125px, 1fr))',
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <div
                  style={{
                    ...miniTarjetaBlanca,
                    background: '#eff6ff',
                    border: '1px solid #dbeafe',
                  }}
                >
                  <strong style={{ color: '#2563eb' }}>Baby</strong>
                  <br />
                  {cobro.total_turnos_baby || 0} turnos
                </div>
                <div
                  style={{
                    ...miniTarjetaBlanca,
                    background: '#fff7ed',
                    border: '1px solid #ffedd5',
                  }}
                >
                  <strong style={{ color: '#ea580c' }}>Intensivos</strong>
                  <br />
                  {cobro.total_turnos_intensivos || 0} turnos
                </div>
                <div
                  style={{
                    ...miniTarjetaBlanca,
                    background: '#f0fdf4',
                    border: '1px solid #dcfce7',
                  }}
                >
                  <strong style={{ color: '#16a34a' }}>Ocio</strong>
                  <br />
                  {cobro.total_turnos_ocio || 0} turnos
                </div>
                <div
                  style={{
                    ...miniTarjetaBlanca,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <strong>Subtotal</strong>
                  <br />
                  {formatearEuros(cobro.subtotal_sesiones)}
                </div>
                <div
                  style={{
                    ...miniTarjetaBlanca,
                    background:
                      Number(cobro.ajustes_total || 0) !== 0
                        ? '#fefce8'
                        : '#f8fafc',
                    border:
                      Number(cobro.ajustes_total || 0) !== 0
                        ? '1px solid #fde68a'
                        : '1px solid #e2e8f0',
                  }}
                >
                  <strong>Ajustes</strong>
                  <br />
                  {formatearEuros(cobro.ajustes_total)}
                </div>
              </section>

              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 14,
                  background: 'rgba(248, 250, 252, 0.92)',
                  border: '1px solid #e2e8f0',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(180px, 1fr) auto',
                    gap: 8,
                    alignItems: 'end',
                  }}
                >
                  <label style={labelCampo}>
                    Tarifa por sesión
                    <input
                      type="number"
                      value={
                        tarifasEditadasCobros[cobro.entrenador_id] ??
                        String(cobro.tarifa_por_turno ?? 0)
                      }
                      onChange={(e) =>
                        setTarifasEditadasCobros({
                          ...tarifasEditadasCobros,
                          [cobro.entrenador_id]: e.target.value,
                        })
                      }
                      style={inputCampo}
                    />
                  </label>
                  <button
                    onClick={() => guardarTarifaCobro(cobro)}
                    style={botonSecundario}
                  >
                    Guardar tarifa
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <button
                    onClick={() => abrirEntrenoManualCobro(cobro)}
                    style={
                      entrenoManualCobroAbiertoId === cobro.entrenador_id
                        ? botonPrincipal
                        : botonSecundario
                    }
                  >
                    + Añadir entrenamiento
                  </button>
                  <button
                    onClick={() => crearAjusteCobro(cobro)}
                    style={botonSecundario}
                  >
                    + Ajuste manual
                  </button>
                  <button
                    onClick={() => abrirPdfCobroEntrenador(cobro)}
                    style={botonPrincipal}
                  >
                    PDF individual
                  </button>
                </div>

                {entrenoManualCobroAbiertoId === cobro.entrenador_id && (
                  <section
                    style={{
                      marginTop: 2,
                      paddingTop: 12,
                      borderTop: '1px solid #e2e8f0',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div>
                      <strong>Añadir entrenamiento a {cobro.entrenador}</strong>
                      <p
                        style={{
                          margin: '4px 0 0',
                          color: '#64748b',
                          fontSize: 12,
                          lineHeight: 1.4,
                        }}
                      >
                        Solo para una sesión que no esté registrada ya en Baby,
                        Intensivos u Ocio. Contará como un turno normal del mes.
                      </p>
                    </div>

                    <div style={gridFormulario}>
                      <label style={labelCampo}>
                        Fecha
                        <input
                          type="date"
                          value={formCobroManual.fecha}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              fecha: e.target.value,
                            })
                          }
                          style={inputCampo}
                        />
                      </label>
                      <label style={labelCampo}>
                        Inicio
                        <input
                          type="time"
                          value={formCobroManual.horaInicio}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              horaInicio: e.target.value,
                            })
                          }
                          style={inputCampo}
                        />
                      </label>
                      <label style={labelCampo}>
                        Fin
                        <input
                          type="time"
                          value={formCobroManual.horaFin}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              horaFin: e.target.value,
                            })
                          }
                          style={inputCampo}
                        />
                      </label>
                      <label style={labelCampo}>
                        Modalidad
                        <select
                          value={formCobroManual.modalidad}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              modalidad: e.target.value,
                            })
                          }
                          style={selectCampo}
                        >
                          <option value="BABY">Baby</option>
                          <option value="INTENSIVOS">Intensivos</option>
                          <option value="OCIO">Ocio</option>
                        </select>
                      </label>
                      <label style={labelCampo}>
                        Nombre / motivo
                        <input
                          value={formCobroManual.nombreGrupo}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              nombreGrupo: e.target.value,
                            })
                          }
                          placeholder="Apoyo pista / sustitución / entrenamiento..."
                          style={inputCampo}
                        />
                      </label>
                      <label style={labelCampo}>
                        Niños
                        <input
                          type="number"
                          value={formCobroManual.totalAlumnos}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              totalAlumnos: e.target.value,
                            })
                          }
                          style={inputCampo}
                        />
                      </label>
                      <label style={labelCampo}>
                        Importe especial opcional
                        <input
                          value={formCobroManual.importeOverride}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              importeOverride: e.target.value,
                            })
                          }
                          placeholder="Vacío = tarifa del entrenador"
                          style={inputCampo}
                        />
                      </label>
                      <label style={{ ...labelCampo, gridColumn: '1 / -1' }}>
                        Observaciones
                        <textarea
                          value={formCobroManual.observaciones}
                          onChange={(e) =>
                            setFormCobroManual({
                              ...formCobroManual,
                              observaciones: e.target.value,
                            })
                          }
                          rows={2}
                          placeholder="Nota para dirección si hace falta..."
                          style={textareaCampo}
                        />
                      </label>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <button
                        onClick={crearEntrenoManualCobro}
                        style={botonPrincipal}
                      >
                        Añadir entrenamiento
                      </button>
                      <button
                        onClick={() => {
                          setFormCobroManual(cobroManualInicial());
                          setEntrenoManualCobroAbiertoId('');
                        }}
                        style={botonSecundario}
                      >
                        Cancelar
                      </button>
                    </div>
                  </section>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <button
                  onClick={() => cambiarEstadoCobro(cobro, 'abierto')}
                  style={botonMenu(cobro.estado_mes === 'abierto')}
                >
                  Abierto
                </button>
                <button
                  onClick={() => cambiarEstadoCobro(cobro, 'revisado')}
                  style={botonMenu(cobro.estado_mes === 'revisado')}
                >
                  Revisado
                </button>
                <button
                  onClick={() => cambiarEstadoCobro(cobro, 'cerrado')}
                  style={botonMenu(cobro.estado_mes === 'cerrado')}
                >
                  Cerrado
                </button>
                <button
                  onClick={() => cambiarEstadoCobro(cobro, 'pagado')}
                  style={botonMenu(cobro.estado_mes === 'pagado')}
                >
                  Pagado
                </button>
                {Number(cobro.ajustes_total || 0) !== 0 && (
                  <button
                    onClick={() => limpiarAjustesCobro(cobro)}
                    style={botonPeligroMini}
                  >
                    Limpiar ajustes
                  </button>
                )}
              </div>

              {cobro.nota_direccion && (
                <div style={{ ...avisoCompleto, marginTop: 10 }}>
                  <strong>Nota dirección:</strong> {cobro.nota_direccion}
                </div>
              )}

              {cobro.pendientes_revisar > 0 && (
                <div style={{ ...avisoPendiente, marginTop: 10 }}>
                  Hay {cobro.pendientes_revisar} turno(s) pendiente(s) de
                  revisar/publicar antes de cerrar el mes.
                </div>
              )}

              <details
                style={{
                  marginTop: 12,
                  border: '1px solid #e2e8f0',
                  borderRadius: 14,
                  background: '#fff',
                  overflow: 'hidden',
                }}
              >
                <summary
                  style={{
                    cursor: 'pointer',
                    fontWeight: 900,
                    padding: '11px 13px',
                    color: '#334155',
                    background: '#f8fafc',
                  }}
                >
                  Ver detalle de turnos ({detalles.length})
                </summary>
                <div
                  style={{
                    display: 'grid',
                    gap: 8,
                    padding: 10,
                    maxHeight: 360,
                    overflowY: 'auto',
                    overscrollBehavior: 'contain',
                    WebkitOverflowScrolling: 'touch',
                    scrollbarGutter: 'stable',
                  }}
                >
                  {detalles.map((detalleCobro) => (
                    <div
                      key={`${detalleCobro.entrenador_id}-${detalleCobro.grupo_id}-${detalleCobro.fecha}-${detalleCobro.hora_inicio}`}
                      style={{
                        ...miniTarjetaBlanca,
                        border: '1px solid #e2e8f0',
                        background: '#fff',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                          alignItems: 'flex-start',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <strong>
                            {formatearFecha(detalleCobro.fecha)} ·{' '}
                            {horaCorta(detalleCobro.hora_inicio)}-
                            {horaCorta(detalleCobro.hora_fin)} ·{' '}
                            {detalleCobro.modalidad}
                          </strong>
                          <p style={{ margin: '5px 0 0' }}>
                            {detalleCobro.origen_cobro === 'MANUAL' &&
                            detalleCobro.nombre_grupo === 'Entreno manual'
                              ? 'Entrenamiento'
                              : detalleCobro.nombre_grupo}{' '}
                            ·{' '}
                            {detalleCobro.total_alumnos} niños ·{' '}
                            {formatearEuros(detalleCobro.importe_turno)}
                          </p>
                          {detalleCobro.observaciones && (
                            <p
                              style={{
                                margin: '5px 0 0',
                                color: '#64748b',
                              }}
                            >
                              {detalleCobro.observaciones}
                            </p>
                          )}
                        </div>
                        {detalleCobro.origen_cobro === 'MANUAL' && (
                          <button
                            onClick={() =>
                              eliminarEntrenoManualCobro(detalleCobro)
                            }
                            style={{
                              ...botonMini,
                              background: '#ffffff',
                              color: '#64748b',
                              border: '1px solid #cbd5e1',
                            }}
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </details>

              {cobro.detalle_ajustes && (
                <details
                  style={{
                    marginTop: 10,
                    border: '1px solid #fde68a',
                    borderRadius: 14,
                    background: '#fff',
                    overflow: 'hidden',
                  }}
                >
                  <summary
                    style={{
                      cursor: 'pointer',
                      fontWeight: 900,
                      padding: '11px 13px',
                      color: '#854d0e',
                      background: '#fefce8',
                    }}
                  >
                    Ver ajustes manuales
                  </summary>
                  <div
                    style={{
                      maxHeight: 280,
                      overflowY: 'auto',
                      overscrollBehavior: 'contain',
                      WebkitOverflowScrolling: 'touch',
                      scrollbarGutter: 'stable',
                      padding: 10,
                    }}
                  >
                    <pre style={{ ...bloqueTexto, margin: 0 }}>
                      {cobro.detalle_ajustes}
                    </pre>
                  </div>
                </details>
              )}
            </article>
          );
        })}
      </section>
    </section>
  );
}
