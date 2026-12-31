import { preguntarApp } from '../components/dialogos';
import React from 'react';
import { InformesFamiliaIntensivo } from '../features/informesFamilia/InformesFamiliaIntensivo';
import { TablaCursoIntensivo } from '../features/intensivos/TablaCursoIntensivo';
import { IntensivosNuevosAviso } from '../features/intensivos/IntensivosNuevosAviso';
import { IntensivosSinCrear } from '../features/intensivos/IntensivosSinCrear';
import { CampoSelect } from '../lib/appHelpers';
import { PropuestaGruposIntensivo } from '../features/intensivos/PropuestaGruposIntensivo';
import type { IntensivoDiaApp } from '../features/intensivos/intensiveTypes';
import { estadosDiasIntensivo, siguientePasoIntensivo } from '../features/intensivos/intensivoPasos';

// Meses para el filtro: 6 meses atrás y 12 adelante desde hoy (formato 'YYYY-MM',
// el mismo que ya usa el filtro). Si el valor elegido queda fuera, se añade.
function opcionesMesIntensivos(mesActual: string) {
  const hoy = new Date();
  const opciones: { valor: string; etiqueta: string }[] = [];
  for (let desplazamiento = -6; desplazamiento <= 12; desplazamiento += 1) {
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth() + desplazamiento, 1);
    const valor = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
    const etiqueta = fecha.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    opciones.push({ valor, etiqueta: etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1) });
  }
  if (/^\d{4}-\d{2}$/.test(mesActual) && !opciones.some((o) => o.valor === mesActual)) {
    const [anio, mes] = mesActual.split('-').map(Number);
    const etiqueta = new Date(anio, mes - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    opciones.unshift({ valor: mesActual, etiqueta: etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1) });
  }
  return opciones;
}
export function PantallaIntensivos(ctx: any) {
  const { abrirFichaMaestraAlumnoApp, abrirPanelIntensivo, actualizarDiaIntensivoDesdeApp, actualizarDiplomaIntensivo,
    actualizarNivelAlumnoIntensivo, actualizarRecuperacionIntensivo, agendaBadgeModalidad,
    alumnoSeleccionadoIntensivoId, alumnosDelIntensivo,
    alumnosDisponiblesParaIntensivo, asistenciasDelIntensivoDia, autoproponerNivelesDiploma,
    avisoCompleto, avisoDisponibilidadDiaIntensivo, avisoNeutral, avisoPendiente,
    ayudaDesplegableCompacta, añadirAlumnoAIntensivo, barraPasosIntensivo,
    borrarDiaIntensivoDesdeApp, borrarGrupoIntensivo, borrarIntensivoCompleto, botonMenu,
    botonPasoIntensivo, botonPeligro, botonPeligroMini, botonPrincipal, botonSecundario, buscador,
    busquedaAlumnoIntensivo, busquedaIntensivos, cabeceraPantalla,
    calcularFechasCuatroSesionesIntensivo, cargando, cargarIntensivos, cambiarEstadoIntensivoCurso, cerrarPanelesIntensivo,
    chipResumenCursoIntensivo, claveGrupoRecomendado, codigoNivelPorId,
    crearCuatroSesionesIntensivo, crearGrupoDesdeRecomendacion,
    crearTodosGruposDesdeRecomendacionIntensivo, crearGrupoNormalIntensivo,
    generarPlantillaCuatroDiasIntensivo,
    crearPlantillaCuatroDiasIntensivo,
    abrirGestionOperativaIntensivoDia,
    abrirIntensivoDiaEnEntrenamientosApp, ejecutarFuncionConRespuesta, recomendacionesGrupoIntensivo, setError,
    crearIntensivoDesdeApp, destinoAlumnoRecomendado, diaActivoIntensivoId,
    diaAsistenciaSeleccionadoId, diaEditandoIntensivoId,
    diaIntensivoInicial, diasDelIntensivo, eliminarRecuperacionIntensivo, entrenadores,
    entrenadoresApoyoPorGrupoRecomendado, entrenadoresDisponiblesDiaIntensivo,
    entrenadoresPorGrupoRecomendado, error, esVistaMovilApp,
    enfocarElementoApp, estiloBadgePistaApp, estiloGrupoPorPistaApp,
    etiquetaPistaVisualApp, etiquetaSuperior, filtroIntensivos,
    formDiaIntensivo, formGrupoIntensivo, formIntensivo, temporadaActivaCierre, formatearAlumnoListadoOperativo, formatearFecha, formatearObservaciones,
    formularioCaja, generarMásDesdeAsistencias,
    generarTrabajoDiarioAutomaticoGrupo, gestionarAlumnosIntensivoId,
    gestionarAsistenciaIntensivoId, gestionarDiplomasIntensivoId, gestionarGruposIntensivoId,
    gestionarMásIntensivoId, gestionarPanelControlIntensivoId, gridFormulario,
    gruposDestinoRecuperacion, gruposNormalesDelDiaIntensivo, guardarDiaIntensivo, inputCampo,
    intensivoCursoAbiertoId, intensivoInicial, intensivos, intensivosFiltrados, labelCampo,
    marcarAsistenciaIntensivo, mesIntensivos, miniTarjetaBlanca, mostrarFormularioIntensivo,
    mostrarPlantillaCuatroSesionesIntensivoId, mostrarVolcadoIntensivoId,
    necesitaDosEntrenadoresGrupoApp, nivelesDiplomaIntensivo, nombreGrupoVisualApp,
    observacionesAutomaticasGrupoIntensivo,
    observacionesAutomaticasGrupoIntensivoManual, observacionesPorGrupoRecomendado,
    opcionesEstadoDiplomaIntensivo, opcionesEstadoRecuperacionIntensivo, opcionesNivel,
    opcionesOrigenNivelAlumno, opcionesPistaGrupoIntensivo, opcionesRecomendacionIntensivo,
    panelControlDelIntensivo, perfilOperativoAlumnoApp, plantillaCuatroSesionesInicial, plantillaCuatroSesionesIntensivo,
    prepararEdicionDiaIntensivo, cursoIntensivoAgenda, volverCursoIntensivo, quitarAlumnoDeIntensivo,
    recuperacionesDelIntensivo, recomendacionesRecuperacion, recomendacionesDeRecuperacion, aprobarRecuperacionInteligente, reportesDetalleAlumnoIntensivo, responsableReporteRecomendadoApp,
    responsablesReportePorGrupoRecomendado, resultadoVolcadoIntensivo, resumenAlumnoIntensivo,
    resumenFinalDelIntensivo, selectCampo,
    setAlumnoSeleccionadoIntensivoId, setBusquedaAlumnoIntensivo, setBusquedaIntensivos,
    setDestinoAlumnoRecomendado, setDiaEditandoIntensivoId,
    setEntrenadoresApoyoPorGrupoRecomendado, setEntrenadoresPorGrupoRecomendado,
    setFiltroIntensivos, setMesIntensivos, setFormDiaIntensivo, setFormGrupoIntensivo, setFormIntensivo,
    setGestionarAlumnosIntensivoId, setGestionarDiplomasIntensivoId, setGestionarMásIntensivoId,
    setIntensivoCursoAbiertoId, setMostrarFormularioIntensivo,
    setMostrarPlantillaCuatroSesionesIntensivoId, setMostrarVolcadoIntensivoId,
    setObservacionesPorGrupoRecomendado, setPlantillaCuatroSesionesIntensivo,
    setRecomendacionesGrupoIntensivo, setResponsablesReportePorGrupoRecomendado,
    setResultadoVolcadoIntensivo, setTextoVolcadoIntensivo, setTrabajoDiarioPorGrupoRecomendado,
    tarjeta, tarjetaIntensivoCurso, textoBaseDiplomaIntensivo, textoNecesidadDosEntrenadoresApp,
    textoValidacionPedagogicaGrupoApp, textoVolcadoIntensivo, trabajoDiarioPorGrupoRecomendado,
    volcarListadoAlumnosIntensivo,
    contactosAimHarderIntensivo, altasTestIntensivo, nombresSinFichaVolcado,
    puedeCrearAltaTestIntensivo, crearAltasTestIntensivo, reiniciarAltasTestIntensivo, altasTestIntensivoAutoNoDisponible } = ctx;

  // 31/12 (Jose): los niños nuevos de AimHarder, arriba y dentro de cada curso, con las funciones de Altas / Test.
  const avisoNuevos = {
    soloLectura: Boolean(ctx.esSoloConsultaUsuarioApp),
    puedeValidar: Boolean(ctx.esCoordinadorJefeApp),
    altas: ctx.altasNivelInicial,
    onCargarAltas: ctx.cargarAltasNivelInicial,
    onEnviarAlta: ctx.enviarAltaNivelWhatsapp,
    onValidarAlta: ctx.validarAltaNivelInicial,
    onAnadirAlta: async (alta: any, intensivoId: string) => {
      await ctx.anadirAltaNivelAListados(alta, intensivoId);
      await cargarIntensivos();
    },
    onAnadirFicha: async (intensivoId: string, alumnoId: string) => {
      await ejecutarFuncionConRespuesta('añadir_alumno_intensivo_app', { p_intensivo_id: intensivoId, p_alumno_id: alumnoId });
      await cargarIntensivos();
    },
    onQuitar: (c: any) => quitarAlumnoDeIntensivo({ intensivo_id: c.intensivoId, alumno_id: c.alumnoId, alumno: c.alumno }),
    onVerAltas: ctx.irAAltasTestApp,
  };

  function formatearAlumnoIntensivoVisible(valor: string | null | undefined) {
    const partes = String(valor || '')
      .split('·')
      .map((parte) => parte.trim())
      .filter(Boolean);

    if (partes.length === 0) return '-';

    const esPrefijoTest = (parte: string) =>
      /^(ZZZS|TEST(?:\s+NUEVO)?|\[TEST[^\]]*\])$/i.test(parte);
    const esNivel = (parte: string) =>
      /^(?:Nivel\s*:?\s*)?(INICIACI[ÓO]N|DEBUT|A\+?|B\+?|C\+?|D\+?)$/i.test(parte);

    let indiceNombre = 0;
    if (partes.length > 1 && esPrefijoTest(partes[0]) && !esNivel(partes[1])) {
      indiceNombre = 1;
    }

    const nombre = partes[indiceNombre]
      .replace(/^\d+[.)-]?\s*/, '')
      .trim();
    const prefijo = indiceNombre === 1 ? `${partes[0]} · ` : '';
    const nivelParte = partes.find((parte, indice) =>
      indice !== indiceNombre && esNivel(parte)
    );
    const nivel = nivelParte
      ? nivelParte.replace(/^Nivel\s*:?\s*/i, '').toUpperCase()
      : '';

    return `${prefijo}${nombre}${nivel ? ` · ${nivel}` : ''}`;
  }

  function tarjetaRecuperacionInteligente(registro: any, compacta = false) {
    const propuestas = recomendacionesDeRecuperacion(registro.recuperacion_id).slice(
      0,
      compacta ? 1 : 3
    );
    const aprobada = registro.estado === 'Aprobada' && registro.grupo_destino_id;

    return (
      <div
        key={`${compacta ? 'compacta' : 'gestion'}-${registro.recuperacion_id}`}
        style={{
          ...miniTarjetaBlanca,
          border: aprobada
            ? '1px solid rgba(22,163,74,.32)'
            : '1px solid rgba(249,115,22,.42)',
          background: aprobada
            ? 'rgba(240,253,244,.78)'
            : 'rgba(255,247,237,.88)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            alignItems: 'flex-start',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <strong>{registro.alumno}</strong>
            <p style={{ margin: '5px 0 0', color: '#64748b' }}>
              {registro.numero_dia_origen
                ? `Falta · Día ${registro.numero_dia_origen}`
                : 'Falta recuperable'}
              {registro.fecha_falta
                ? ` · ${formatearFecha(registro.fecha_falta)}`
                : ''}
              {registro.nivel_alumno ? ` · Nivel ${registro.nivel_alumno}` : ''}
            </p>
          </div>
          <span style={agendaBadgeModalidad}>
            {aprobada ? 'APROBADA' : registro.estado || 'Pendiente valorar'}
          </span>
        </div>

        {aprobada ? (
          <div style={{ ...avisoCompleto, marginTop: 10 }}>
            <strong>Recuperación asignada</strong>
            <p style={{ margin: '5px 0 0' }}>
              {registro.intensivo_destino || 'Intensivo destino'}
              {registro.grupo_destino ? ` · ${registro.grupo_destino}` : ''}
              {registro.fecha_destino
                ? ` · ${formatearFecha(registro.fecha_destino)}`
                : ''}
              {registro.hora_inicio_destino
                ? ` · ${registro.hora_inicio_destino.slice(0, 5)}`
                : ''}
            </p>
            <p style={{ margin: '5px 0 0', color: '#166534' }}>
              Se marcará como resuelta automáticamente cuando conste como presente en ese grupo.
            </p>
          </div>
        ) : propuestas.length > 0 ? (
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {!compacta && (
              <strong>Propuestas seguras · mejor opción primero</strong>
            )}
            {propuestas.map((propuesta: any) => (
              <div
                key={`${registro.recuperacion_id}-${propuesta.grupo_id}`}
                style={{
                  border: propuesta.categoria === 'IDEAL'
                    ? '1px solid rgba(22,163,74,.30)'
                    : '1px solid rgba(59,130,246,.28)',
                  borderRadius: 12,
                  padding: 10,
                  background: '#fff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <strong>
                    {propuesta.intensivo_destino} · {propuesta.nombre_grupo}
                  </strong>
                  <span
                    style={{
                      ...agendaBadgeModalidad,
                      background:
                        propuesta.categoria === 'IDEAL' ? '#ecfdf5' : '#eff6ff',
                      color:
                        propuesta.categoria === 'IDEAL' ? '#047857' : '#1d4ed8',
                    }}
                  >
                    {propuesta.categoria}
                  </span>
                </div>
                <p style={{ margin: '6px 0 0', color: '#475569' }}>
                  {formatearFecha(propuesta.fecha)} · {propuesta.hora_inicio.slice(0, 5)}-
                  {propuesta.hora_fin.slice(0, 5)} · {propuesta.pista || 'Pista pendiente'}
                  {propuesta.nivel_grupo ? ` · Grupo ${propuesta.nivel_grupo}` : ''}
                </p>
                <p style={{ margin: '5px 0 0', color: '#475569' }}>
                  {propuesta.total_alumnos}/{propuesta.capacidad_max} niños · {propuesta.plazas_libres} plaza(s) libre(s)
                </p>
                {!compacta && (
                  <p style={{ margin: '5px 0 0', color: '#64748b' }}>
                    {propuesta.motivo}
                  </p>
                )}
                <button
                  type="button"
                  disabled={cargando}
                  onClick={() =>
                    aprobarRecuperacionInteligente(registro, propuesta)
                  }
                  style={{ ...botonPrincipal, marginTop: 8 }}
                >
                  Aprobar recuperación
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ ...avisoPendiente, marginTop: 10 }}>
            <strong>Ahora mismo no hay un grupo seguro compatible.</strong>
            <p style={{ margin: '5px 0 0' }}>
              El recomendador volverá a calcularlo automáticamente cuando existan nuevos grupos, cambien los huecos o se actualice el nivel.
            </p>
          </div>
        )}

        {!compacta && registro.estado !== 'Resuelta' && registro.estado !== 'Descartada' && (
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={cargando}
              onClick={() =>
                actualizarRecuperacionIntensivo(
                  registro,
                  'Descartada',
                  registro.intensivo_destino_id || '',
                  registro.grupo_destino_id || ''
                )
              }
              style={botonSecundario}
            >
              Descartar recuperación
            </button>
          </div>
        )}
      </div>
    );
  }


  return (
        <section>
          <div
            style={{
              background: 'linear-gradient(135deg, #062d3f 0%, #083b4d 58%, #0b5d4f 100%)',
              borderRadius: 18,
              padding: esVistaMovilApp ? 16 : 20,
              marginBottom: 16,
              boxShadow: '0 14px 34px rgba(15,23,42,.14)',
              color: '#fff',
            }}
          >
            <div
              style={{
                display: 'flex',
                gap: 16,
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 220 }}>
                <p style={{ ...etiquetaSuperior, color: '#86efac', margin: 0 }}>
                  INTENSIVOS
                </p>
                <h2
                  style={{
                    margin: '5px 0 4px',
                    color: '#fff',
                    fontSize: esVistaMovilApp ? 24 : 30,
                  }}
                >
                  Gestión de intensivos
                </h2>
                <p
                  style={{
                    margin: 0,
                    color: '#cbd5e1',
                    fontSize: 13,
                    maxWidth: 720,
                  }}
                >
                  Crea el curso, prepara los grupos base y gestiona cada jornada desde Días de entrenamiento.
                </p>
              </div>

              <button
                onClick={() =>
                  setMostrarFormularioIntensivo(!mostrarFormularioIntensivo)
                }
                style={{
                  ...botonPrincipal,
                  background: '#16a34a',
                  borderColor: '#16a34a',
                  color: '#fff',
                }}
              >
                {mostrarFormularioIntensivo
                  ? 'Cerrar formulario'
                  : '+ Crear intensivo'}
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: esVistaMovilApp
                  ? '1fr'
                  : 'minmax(280px, 320px) minmax(0, 1fr)',
                gap: 10,
                marginTop: 18,
              }}
            >
              <label
                style={{
                  display: 'grid',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 900,
                  color: '#cbd5e1',
                }}
              >
                Mes
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gap: 7,
                  }}
                >
                  {/* Desplegable en vez de <input type="month">: Safari (app de Mac)
                      no soporta type="month" y lo muestra como texto libre. */}
                  <select
                    value={mesIntensivos}
                    onChange={(e) => setMesIntensivos(e.target.value)}
                    style={{
                      ...inputCampo,
                      width: '100%',
                      minWidth: 0,
                      fontSize: 15,
                      fontWeight: 800,
                      background: '#fff',
                      color: '#0f172a',
                    }}
                  >
                    <option value="">Todos los meses</option>
                    {opcionesMesIntensivos(mesIntensivos).map((opcion) => (
                      <option key={opcion.valor} value={opcion.valor}>
                        {opcion.etiqueta}
                      </option>
                    ))}
                  </select>
                </div>
              </label>

              <label
                style={{
                  display: 'grid',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 900,
                  color: '#d9f4ef',
                }}
              >
                Buscar
                <input
                  value={busquedaIntensivos}
                  onChange={(e) => setBusquedaIntensivos(e.target.value)}
                  placeholder="Nombre, temporada, estado o lugar…"
                  style={{
                    ...buscador,
                    margin: 0,
                    width: '100%',
                    background: '#fff',
                    color: '#0f172a',
                  }}
                />
              </label>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: esVistaMovilApp
                  ? 'repeat(2, minmax(0, 1fr))'
                  : 'repeat(5, minmax(0, max-content)) minmax(120px, 1fr)',
                gap: 8,
                marginTop: 12,
                alignItems: 'center',
              }}
            >
              {[
                ['todos', 'Todos'],
                ['activos', 'Abiertos'],
                ['cerrados', 'Cerrados'],
                ['sin_alumnos', 'Sin alumnos'],
                ['proximos', 'Próximos'],
              ].map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => setFiltroIntensivos(valor as any)}
                  style={{
                    ...botonMenu(filtroIntensivos === valor),
                    width: '100%',
                    minWidth: 0,
                    whiteSpace: 'nowrap',
                    background:
                      filtroIntensivos === valor
                        ? '#fff'
                        : 'rgba(255,255,255,.08)',
                    color:
                      filtroIntensivos === valor ? '#0f172a' : '#e2e8f0',
                    borderColor: 'rgba(255,255,255,.20)',
                  }}
                >
                  {etiqueta}
                </button>
              ))}

              <details
                style={{
                  color: '#dbeafe',
                  fontSize: 12,
                  alignSelf: 'center',
                  justifySelf: esVistaMovilApp ? 'stretch' : 'end',
                  minWidth: 0,
                }}
              >
                <summary style={{ cursor: 'pointer', fontWeight: 900 }}>
                  Ayuda rápida
                </summary>
                <p
                  style={{
                    margin: '8px 0 0',
                    maxWidth: 620,
                    lineHeight: 1.45,
                    color: '#cbd5e1',
                  }}
                >
                  Configuración → Alumnos → Grupos base → Días de entrenamiento → Revisión → Recuperaciones → Evaluación final.
                </p>
              </details>
            </div>
          </div>
          <IntensivosSinCrear
            soloLectura={avisoNuevos.soloLectura}
            cursos={intensivos}
            dias={cargando ? [] : ctx.intensivoDias}
            lugar={intensivoInicial().lugar}
            crearCurso={(nombre, lugar) =>
              ctx.ejecutarFuncionAuthJson('crear_intensivo_app', { p_temporada_nombre: '', p_nombre: nombre, p_lugar: lugar, p_estado: 'Abierto' })
            }
            crearDia={(id, fecha, inicio, fin) =>
              ctx.ejecutarFuncion('crear_dia_intensivo_app', { p_intensivo_id: id, p_fecha: fecha, p_hora_inicio: inicio, p_hora_fin: fin })
            }
            anadirNino={(id, alumnoId) =>
              ejecutarFuncionConRespuesta('añadir_alumno_intensivo_app', { p_intensivo_id: id, p_alumno_id: alumnoId })
            }
            alTerminar={async (primerDia) => {
              setFiltroIntensivos('todos');
              setMesIntensivos(primerDia.slice(0, 7));
              await cargarIntensivos();
            }}
          />
          <IntensivosNuevosAviso {...avisoNuevos} ocultarIntensivoId={gestionarAlumnosIntensivoId || undefined} />

          {mostrarFormularioIntensivo && (
            <article style={{ ...tarjeta, border: '2px solid #111', marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>Nuevo intensivo</h3>

              <div style={gridFormulario}>
                <div style={labelCampo}>
                  Temporada
                  <div
                    style={{
                      ...inputCampo,
                      display: 'flex',
                      alignItems: 'center',
                      minHeight: 42,
                      background: '#f8fafc',
                      color: '#0f172a',
                      fontWeight: 800,
                    }}
                  >
                    {temporadaActivaCierre
                      ? `${temporadaActivaCierre} · activa`
                      : 'Temporada activa · automática'}
                  </div>
                  <small style={{ color: '#64748b', fontWeight: 500 }}>
                    Los Intensivos siempre se crean dentro de la temporada activa.
                  </small>
                </div>

                <label style={labelCampo}>
                  Nombre del intensivo
                  <input
                    value={formIntensivo.nombre}
                    onChange={(e) =>
                      setFormIntensivo({ ...formIntensivo, nombre: e.target.value })
                    }
                    placeholder="Intensivo Navidad"
                    style={inputCampo}
                  />
                </label>

                <label style={labelCampo}>
                  Lugar
                  <input
                    value={formIntensivo.lugar}
                    onChange={(e) =>
                      setFormIntensivo({ ...formIntensivo, lugar: e.target.value })
                    }
                    placeholder="Madrid SnowZone"
                    style={inputCampo}
                  />
                </label>

                <CampoSelect
                  label="Estado"
                  value={formIntensivo.estado}
                  opciones={['Abierto', 'Pendiente de revisar diplomas', 'Cerrado']}
                  onChange={(valor) =>
                    setFormIntensivo({ ...formIntensivo, estado: valor })
                  }
                />
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button onClick={crearIntensivoDesdeApp} style={botonPrincipal}>
                  Guardar intensivo
                </button>
                <button
                  onClick={() => {
                    setMostrarFormularioIntensivo(false);
                    setFormIntensivo(intensivoInicial());
                  }}
                  style={botonSecundario}
                >
                  Cancelar
                </button>
              </div>
            </article>
          )}

          {cargando && <p>Cargando intensivos...</p>}

          {!cargando && intensivosFiltrados.length === 0 && !error && (
            <article style={tarjeta}>
              <h3 style={{ marginTop: 0 }}>Sin intensivos</h3>
              <p style={{ marginBottom: 0 }}>
                No hay intensivos que coincidan con el filtro actual. Puedes crear uno desde el botón “Crear intensivo”.
              </p>
            </article>
          )}

          <section style={{ display: 'grid', gap: 12 }}>
            {intensivosFiltrados.map((intensivo) => {
              const estado = String(intensivo.estado || '').toLowerCase();
              const totalAlumnos = Number(intensivo.total_alumnos || 0);

              const esActivo =
                estado.includes('activo') ||
                estado.includes('abierto') ||
                estado.includes('en curso') ||
                estado.includes('publicado');

              const esCerrado =
                estado.includes('cerrado') ||
                estado.includes('finalizado') ||
                estado.includes('cancelado');

              const estadoVisual = esActivo
                ? avisoCompleto
                : esCerrado
                  ? avisoNeutral
                  : avisoPendiente;

              const formularioDiaAbierto = diaActivoIntensivoId === intensivo.intensivo_id;
              const gestorAlumnosAbierto =
                gestionarAlumnosIntensivoId === intensivo.intensivo_id;
              const volcadoAbierto =
                mostrarVolcadoIntensivoId === intensivo.intensivo_id;
              const totalVolcadoNuevos = resultadoVolcadoIntensivo.filter(
                (registro) => registro.resultado !== 'EXISTENTE'
              ).length;
              // 20/11: «añadidos» = solo los que no estaban ya inscritos.
              const totalVolcadoExistentes = resultadoVolcadoIntensivo.filter(
                (registro) => registro.resultado === 'EXISTENTE' && !registro.ya_estaba
              ).length;
              const totalVolcadoYaEstaban = resultadoVolcadoIntensivo.filter(
                (registro) => registro.resultado === 'EXISTENTE' && registro.ya_estaba
              ).length;
              const alumnosInscritosIntensivo = alumnosDelIntensivo(
                intensivo.intensivo_id
              );
              const alumnosDisponiblesIntensivo = alumnosDisponiblesParaIntensivo(
                intensivo.intensivo_id
              );
              const gestorAsistenciaAbierto =
                gestionarAsistenciaIntensivoId === intensivo.intensivo_id;
              const diasIntensivo = diasDelIntensivo(intensivo.intensivo_id);
              const diaEditandoActual = diasIntensivo.find(
                (dia) => dia.intensivo_dia_id === diaEditandoIntensivoId
              );
              const diaSeleccionadoAsistencia =
                diasIntensivo.find(
                  (dia) => dia.intensivo_dia_id === diaAsistenciaSeleccionadoId
                ) || diasIntensivo[0];
              const asistenciasDiaSeleccionado = diaSeleccionadoAsistencia
                ? asistenciasDelIntensivoDia(
                    intensivo.intensivo_id,
                    diaSeleccionadoAsistencia.intensivo_dia_id
                  )
                : [];
              const gestorMásAbierto =
                gestionarMásIntensivoId === intensivo.intensivo_id;
              const recuperacionesIntensivo = recuperacionesDelIntensivo(
                intensivo.intensivo_id
              );
              const recuperacionesActivasIntensivo =
                recuperacionesIntensivo.filter(
                  (registro) =>
                    registro.estado !== 'Resuelta' &&
                    registro.estado !== 'Descartada'
                );
              const recuperacionesHistoricasIntensivo =
                recuperacionesIntensivo.filter(
                  (registro) =>
                    registro.estado === 'Resuelta' ||
                    registro.estado === 'Descartada'
                );
              const recuperacionesPendientesIntensivo =
                recuperacionesActivasIntensivo.length;

              const faltasRealesPorDia = new Set<string>();
              alumnosInscritosIntensivo.forEach((alumnoIntensivo) => {
                diasIntensivo.forEach((dia) => {
                  const asistencia = asistenciasDelIntensivoDia(
                    intensivo.intensivo_id,
                    dia.intensivo_dia_id
                  ).find(
                    (registro) =>
                      registro.alumno_id === alumnoIntensivo.alumno_id
                  );

                  if (
                    asistencia &&
                    ['NO_PRESENTADO', 'BAJA_AVISADA'].includes(
                      asistencia.estado || ''
                    ) &&
                    asistencia.falta_genera_recuperacion
                  ) {
                    faltasRealesPorDia.add(
                      `${alumnoIntensivo.alumno_id}-${dia.intensivo_dia_id}`
                    );
                  }
                });
              });

              const recuperacionesRegistradasPorDia = new Set(
                recuperacionesIntensivo
                  .filter((registro) => registro.intensivo_dia_origen_id)
                  .map(
                    (registro) =>
                      `${registro.alumno_id}-${registro.intensivo_dia_origen_id}`
                  )
              );
              const faltasAntiguasSinRecuperacion = Array.from(
                faltasRealesPorDia
              ).filter(
                (clave) => !recuperacionesRegistradasPorDia.has(clave)
              ).length;

              const gestorGruposAbierto =
                gestionarGruposIntensivoId === intensivo.intensivo_id;
              const gruposBaseCursoIntensivo = diasIntensivo[0]
                ? gruposNormalesDelDiaIntensivo(
                    diasIntensivo[0].intensivo_dia_id
                  ).length
                : 0;
              // Ningún día tiene grupos todavía: toca crear los primeros, iguales en los 4 días.
              const modoPlantillaIntensivo = diasIntensivo.every(
                (dia: IntensivoDiaApp) => gruposNormalesDelDiaIntensivo(dia.intensivo_dia_id).length === 0
              );
              const gestorDiplomasAbierto =
                gestionarDiplomasIntensivoId === intensivo.intensivo_id;
              const resumenFinal = resumenFinalDelIntensivo(intensivo.intensivo_id);
              const recuperacionesActivasAlumno = new Set(
                recuperacionesIntensivo
                  .filter(
                    (registro) =>
                      registro.estado !== 'Resuelta' &&
                      registro.estado !== 'Descartada'
                  )
                  .map((registro) => registro.alumno_id)
              );
              const diplomasPendientes = resumenFinal.filter(
                (registro) => registro.estado_diploma !== 'Revisado'
              ).length;
              const estadoRealIntensivo =
                esCerrado
                  ? '✓ Intensivo finalizado'
                  : resumenFinal.length > 0
                    ? diplomasPendientes === 0
                      ? `✓ Evaluación completa · ${resumenFinal.length}/${resumenFinal.length}`
                      : `${diplomasPendientes} evaluación${diplomasPendientes === 1 ? '' : 'es'} pendiente${diplomasPendientes === 1 ? '' : 's'}`
                    : String(intensivo.estado || 'En preparación');
              const gestorPanelControlAbierto =
                gestionarPanelControlIntensivoId === intensivo.intensivo_id;
              const panelControl = panelControlDelIntensivo(intensivo.intensivo_id);
              const intensivoCursoAbierto = intensivoCursoAbiertoId === intensivo.intensivo_id;

              return (
                <article
                  id={`intensivo-curso-${intensivo.intensivo_id}`}
                  key={intensivo.intensivo_id}
                  style={{
                    ...tarjetaIntensivoCurso,
                    width: '100%',
                    maxWidth: '100%',
                    minWidth: 0,
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 14,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ flex: '1 1 420px' }}>
                      <p style={{ ...etiquetaSuperior, color: '#c2410c' }}>CURSO INTENSIVO</p>
                      <h3 style={{ margin: '2px 0 8px' }}>{intensivo.intensivo}</h3>
                      <p style={{ margin: 0, color: '#475569' }}>
                        {intensivo.temporada} · {intensivo.lugar} · {intensivo.fecha_inicio ? formatearFecha(intensivo.fecha_inicio) : '-'} → {intensivo.fecha_fin ? formatearFecha(intensivo.fecha_fin) : '-'}
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        <span style={chipResumenCursoIntensivo}><strong>{totalAlumnos}</strong> alumnos</span>
                        <span style={chipResumenCursoIntensivo}><strong>{diasIntensivo.length}/4</strong> días</span>
                        <span style={chipResumenCursoIntensivo}><strong>{gruposBaseCursoIntensivo}</strong> grupos base</span>
                        <span
                          style={{
                            ...chipResumenCursoIntensivo,
                            ...(resumenFinal.length > 0 && diplomasPendientes === 0
                              ? { background: '#ecfdf5', borderColor: '#bbf7d0', color: '#166534' }
                              : diplomasPendientes > 0
                                ? { background: '#fff7ed', borderColor: '#fed7aa', color: '#9a3412' }
                                : {}),
                          }}
                        >
                          <strong>{estadoRealIntensivo}</strong>
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => {
                          const abrir =
                            intensivoCursoAbiertoId !== intensivo.intensivo_id;
                          cerrarPanelesIntensivo();
                          setIntensivoCursoAbiertoId(
                            abrir ? intensivo.intensivo_id : null
                          );

                          if (abrir) {
                            enfocarElementoApp(
                              `intensivo-opciones-${intensivo.intensivo_id}`,
                              { espera: 100, block: 'start' }
                            );
                          }
                        }}
                        style={intensivoCursoAbierto ? botonSecundario : botonPrincipal}
                      >
                        {intensivoCursoAbierto ? 'Ocultar gestión' : 'Gestionar intensivo'}
                      </button>
                      {/* 03/12: lo poco frecuente va en «Más opciones» para no llenar la cabecera de botones. */}
                      <details style={{ position: 'relative' }}>
                        <summary style={{ ...botonSecundario, listStyle: 'none', cursor: 'pointer' }}>Más opciones ⋯</summary>
                        <div
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: 'calc(100% + 6px)',
                            zIndex: 20,
                            background: '#fff',
                            border: '1px solid #e2e8f0',
                            borderRadius: 12,
                            padding: 8,
                            boxShadow: '0 10px 30px rgba(15,23,42,.15)',
                            minWidth: 200,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => borrarIntensivoCompleto(intensivo)}
                            style={{ ...botonPeligro, width: '100%' }}
                          >
                            Eliminar intensivo
                          </button>
                        </div>
                      </details>
                    </div>
                  </div>

                  {intensivoCursoAbierto && (
                    <>

                  <div
                    style={{
                      display: 'grid',
                      gap: 10,
                      marginTop: 14,
                      width: '100%',
                      minWidth: 0,
                    }}
                  >
                    {(() => {
                      // 29/10: franja con los días + «Siguiente paso» + 3 bloques
                      // (antes: 4 tarjetas de números y 6 pestañas).
                      const estadosDias = estadosDiasIntensivo(
                        diasIntensivo,
                        (diaId: string) => gruposNormalesDelDiaIntensivo(diaId)
                      );
                      const idsDias = new Set(diasIntensivo.map((dia: IntensivoDiaApp) => dia.intensivo_dia_id));
                      const paso = siguientePasoIntensivo({
                        estados: estadosDias,
                        alumnos: alumnosInscritosIntensivo.length,
                        recuperacionesPendientes: recuperacionesPendientesIntensivo,
                        evaluacionesPendientes: resumenFinal.length > 0 ? diplomasPendientes : 0,
                        hayPropuestaSinConfirmar: recomendacionesGrupoIntensivo.some(
                          (r: { intensivo_dia_id: string }) => idsDias.has(r.intensivo_dia_id)
                        ),
                      });
                      type PanelIntensivo = 'dias' | 'alumnos' | 'grupos' | 'asistencia' | 'diplomas';
                      const abierto: Record<PanelIntensivo, boolean> = {
                        dias: formularioDiaAbierto,
                        alumnos: gestorAlumnosAbierto,
                        grupos: gestorGruposAbierto,
                        asistencia: gestorAsistenciaAbierto,
                        diplomas: gestorDiplomasAbierto,
                      };
                      const abrir = (panel: PanelIntensivo) => {
                        if (!abierto[panel]) abrirPanelIntensivo(intensivo, panel);
                      };
                      const bloque = formularioDiaAbierto || gestorAlumnosAbierto
                        ? 'preparar'
                        : gestorGruposAbierto
                          ? 'dias'
                          : gestorAsistenciaAbierto || gestorDiplomasAbierto || gestorMásAbierto
                            ? 'seguimiento'
                            : '';
                      const colorDia: Record<string, { borde: string; fondo: string; texto: string }> = {
                        sin_grupos: { borde: '#fdba74', fondo: '#fff7ed', texto: '#9a3412' },
                        borrador: { borde: '#fcd34d', fondo: '#fffbeb', texto: '#92400e' },
                        publicado: { borde: '#86efac', fondo: '#f0fdf4', texto: '#166534' },
                        hecho: { borde: '#e2e8f0', fondo: '#f8fafc', texto: '#64748b' },
                      };
                      const accionPaso = () => {
                        if (paso.tipo === 'configurar') abrir('dias');
                        else if (paso.tipo === 'alumnos') abrir('alumnos');
                        else if (paso.tipo === 'crear_grupos') abrir('grupos');
                        else if (paso.tipo === 'abrir_dia') {
                          const dia = diasIntensivo.find((d: IntensivoDiaApp) => d.intensivo_dia_id === paso.diaId);
                          if (dia) void abrirIntensivoDiaEnEntrenamientosApp(dia);
                        } else if (paso.tipo === 'recuperaciones') abrir('asistencia');
                        else if (paso.tipo === 'evaluacion') abrir('diplomas');
                      };
                      const subBoton = (activo: boolean) => ({
                        ...botonPasoIntensivo(activo),
                        padding: '6px 12px',
                        fontSize: 13,
                      });

                      return (
                        <>
                          {estadosDias.length > 0 && (
                            <div
                              className="intensivo-dias-franja"
                              style={{
                                display: 'grid',
                                gridTemplateColumns: esVistaMovilApp
                                  ? 'repeat(2, minmax(0, 1fr))'
                                  : `repeat(${Math.min(estadosDias.length, 4)}, minmax(0, 1fr))`,
                                gap: 8,
                              }}
                            >
                              {estadosDias.map((e) => {
                                const c = colorDia[e.estado];
                                return (
                                  <button
                                    key={e.diaId}
                                    type="button"
                                    onClick={() => (e.estado === 'sin_grupos' ? abrir('grupos') : cursoIntensivoAgenda.abrirDia(e.diaId))}
                                    style={{
                                      display: 'grid',
                                      gap: 2,
                                      minWidth: 0,
                                      padding: '9px 11px',
                                      borderRadius: 14,
                                      border: `1px solid ${c.borde}`,
                                      background: c.fondo,
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                      fontFamily: 'inherit',
                                    }}
                                  >
                                    <strong style={{ color: '#0f172a', fontSize: 14 }}>
                                      Día {e.numero} · {formatearFecha(e.fecha)}
                                    </strong>
                                    <span style={{ color: c.texto, fontSize: 12, fontWeight: 850, overflowWrap: 'anywhere' }}>
                                      {e.texto}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Con la propuesta delante, su botón ya está debajo de los grupos. */}
                          {!(gestorGruposAbierto && modoPlantillaIntensivo && paso.tipo === 'crear_grupos') && (
                          <div
                            style={{
                              display: 'flex',
                              gap: 10,
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 14,
                              border: `1px solid ${paso.tipo === 'al_dia' ? '#bbf7d0' : '#bfdbfe'}`,
                              background: paso.tipo === 'al_dia' ? '#f0fdf4' : '#eff6ff',
                            }}
                          >
                            <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                              <span style={{ color: '#64748b', fontSize: 11, fontWeight: 900, letterSpacing: '.04em' }}>
                                SIGUIENTE PASO
                              </span>
                              <div style={{ color: '#0f172a', fontWeight: 850, fontSize: 14, overflowWrap: 'anywhere' }}>
                                {paso.texto}
                              </div>
                            </div>
                            {paso.boton && (
                              <button
                                type="button"
                                onClick={accionPaso}
                                style={{ ...botonPrincipal, width: esVistaMovilApp ? '100%' : 'auto' }}
                              >
                                {paso.boton} →
                              </button>
                            )}
                          </div>
                          )}

                          {/* 03/12 (Jose: «muchos botones desorganizados»): el intensivo en 4 pasos con su
                              estado. Solo se ve lo del paso abierto. Antes: 3 pestañas + subpestañas + chips. */}
                          {(() => {
                            const total = estadosDias.length;
                            const hechos = estadosDias.filter((e) => e.estado === 'hecho').length;
                            const listos = estadosDias.filter((e) => e.estado === 'hecho' || e.estado === 'publicado').length;
                            const revisados = Math.max(resumenFinal.length - diplomasPendientes, 0);
                            const pasoActivo =
                              bloque === 'preparar' ? 1 : bloque === 'dias' ? 2 : gestorDiplomasAbierto ? 4 : bloque === 'seguimiento' ? 3 : 0;
                            const pasos = [
                              {
                                n: 1,
                                titulo: 'Alumnos',
                                texto: `${alumnosInscritosIntensivo.length} inscritos · ${diasIntensivo.length} días`,
                                ok: alumnosInscritosIntensivo.length > 0 && diasIntensivo.length > 0,
                                aviso: false,
                                ir: () => (pasoActivo === 1 ? cerrarPanelesIntensivo() : abrir('alumnos')),
                              },
                              {
                                n: 2,
                                titulo: 'Días y grupos',
                                texto: total ? `${hechos} de ${total} días hechos` : 'Sin días',
                                ok: total > 0 && listos === total,
                                aviso: false,
                                ir: () => (pasoActivo === 2 ? cerrarPanelesIntensivo() : abrir('grupos')),
                              },
                              {
                                n: 3,
                                titulo: 'Durante el intensivo',
                                texto:
                                  recuperacionesPendientesIntensivo > 0
                                    ? `${recuperacionesPendientesIntensivo} falta${recuperacionesPendientesIntensivo === 1 ? '' : 's'} por recuperar`
                                    : 'Faltas al día',
                                ok: recuperacionesPendientesIntensivo === 0 && hechos > 0,
                                aviso: recuperacionesPendientesIntensivo > 0,
                                ir: () => (pasoActivo === 3 ? cerrarPanelesIntensivo() : abrir('asistencia')),
                              },
                              {
                                n: 4,
                                titulo: 'Cierre',
                                texto: resumenFinal.length ? `Niveles ${revisados}/${resumenFinal.length} · informes` : 'Al terminar los días',
                                ok: esCerrado,
                                aviso: false,
                                ir: () => (pasoActivo === 4 ? cerrarPanelesIntensivo() : abrir('diplomas')),
                              },
                            ];
                            return (
                              <div
                                id={`intensivo-opciones-${intensivo.intensivo_id}`}
                                style={{
                                  scrollMarginTop: 16,
                                  display: 'grid',
                                  gridTemplateColumns: esVistaMovilApp ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
                                  gap: 8,
                                  width: '100%',
                                  minWidth: 0,
                                }}
                              >
                                {pasos.map((p) => {
                                  const activo = pasoActivo === p.n;
                                  return (
                                    <button
                                      key={p.n}
                                      type="button"
                                      onClick={p.ir}
                                      aria-pressed={activo}
                                      style={{
                                        display: 'grid',
                                        gap: 4,
                                        minWidth: 0,
                                        padding: '12px 14px',
                                        borderRadius: 14,
                                        border: `1.5px solid ${activo ? '#0f172a' : p.aviso ? '#fdba74' : '#e2e8f0'}`,
                                        background: activo ? '#0f172a' : '#fff',
                                        color: activo ? '#fff' : '#0f172a',
                                        textAlign: 'left',
                                        cursor: 'pointer',
                                        fontFamily: 'inherit',
                                      }}
                                    >
                                      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 850, fontSize: 15 }}>
                                        <span
                                          style={{
                                            width: 24,
                                            height: 24,
                                            flex: 'none',
                                            borderRadius: 999,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: 12,
                                            fontWeight: 900,
                                            background: activo ? '#fff' : p.ok ? '#dcfce7' : p.aviso ? '#fff7ed' : '#f1f5f9',
                                            color: activo ? '#0f172a' : p.ok ? '#166534' : p.aviso ? '#9a3412' : '#475569',
                                          }}
                                        >
                                          {p.ok && !activo ? '✓' : p.n}
                                        </span>
                                        {p.titulo}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 12,
                                          fontWeight: 700,
                                          color: activo ? '#cbd5e1' : p.aviso ? '#9a3412' : '#64748b',
                                          overflowWrap: 'anywhere',
                                        }}
                                      >
                                        {p.texto}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}

                          {bloque === 'preparar' && (
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button type="button" onClick={() => abrir('alumnos')} style={subBoton(gestorAlumnosAbierto)}>
                                Alumnos ({alumnosInscritosIntensivo.length})
                              </button>
                              <button type="button" onClick={() => abrir('dias')} style={subBoton(formularioDiaAbierto)}>
                                Fechas ({diasIntensivo.length}/4)
                              </button>
                            </div>
                          )}

                          {/* 20/11 (Jose): añadir niños también desde «Días y grupos» (antes solo en Preparar → Alumnos). */}
                          {bloque === 'dias' && (
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  abrir('alumnos');
                                  setMostrarVolcadoIntensivoId(intensivo.intensivo_id);
                                }}
                                style={subBoton(false)}
                              >
                                + Añadir niños ({alumnosInscritosIntensivo.length} inscritos)
                              </button>
                            </div>
                          )}

                          {bloque === 'seguimiento' && !gestorDiplomasAbierto && (
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button type="button" onClick={() => abrir('asistencia')} style={subBoton(gestorAsistenciaAbierto || gestorMásAbierto)}>
                                Faltas y recuperaciones{recuperacionesPendientesIntensivo > 0 ? ` (${recuperacionesPendientesIntensivo})` : ''}
                              </button>
                            </div>
                          )}
                        </>
                      );
                    })()}

                    {/* 03/12: los avisos de recuperaciones y evaluación ya están en las tarjetas de los 4 pasos. */}
                    {/* 12/11: el «Resumen del intensivo» repetía los días de arriba; se quita. */}
                  </div>

                  {gestorPanelControlAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{
                        ...formularioCaja,
                        scrollMarginTop: 16,
                        width: '100%',
                        maxWidth: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <h4 style={{ marginTop: 0 }}>
                        Mapa operativo por días · {intensivo.intensivo}
                      </h4>

                      <div style={gridFormulario}>
                        <div style={miniTarjetaBlanca}>
                          <strong>{alumnosInscritosIntensivo.length}</strong>
                          <p style={{ margin: '6px 0 0' }}>alumnos inscritos</p>
                        </div>

                        <div style={miniTarjetaBlanca}>
                          <strong>{diasIntensivo.length}</strong>
                          <p style={{ margin: '6px 0 0' }}>días creados</p>
                        </div>

                        <div style={miniTarjetaBlanca}>
                          <strong>{gruposBaseCursoIntensivo}</strong>
                          <p style={{ margin: '6px 0 0' }}>grupos base</p>
                        </div>

                        <div style={miniTarjetaBlanca}>
                          <strong>{diplomasPendientes}</strong>
                          <p style={{ margin: '6px 0 0' }}>evaluaciones pendientes</p>
                        </div>
                      </div>

                      {diasIntensivo.length === 0 && (
                        <div style={avisoPendiente}>
                          Todavía no has creado días para este intensivo. Entra en “1 · Configuración”.
                        </div>
                      )}

                      <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
                        {diasIntensivo.map((dia) => {
                          const gruposDelDiaMapa = gruposNormalesDelDiaIntensivo(
                            dia.intensivo_dia_id
                          );
                          const alumnosColocadosDia = gruposDelDiaMapa.reduce(
                            (total, grupo) => total + (grupo.total_alumnos || 0),
                            0
                          );
                          const alumnosSinGrupoDia = Math.max(
                            alumnosInscritosIntensivo.length - alumnosColocadosDia,
                            0
                          );

                          return (
                            <div key={dia.intensivo_dia_id} style={miniTarjetaBlanca}>
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  gap: 10,
                                  flexWrap: 'wrap',
                                  alignItems: 'flex-start',
                                }}
                              >
                                <div>
                                  <h4 style={{ margin: '0 0 6px' }}>
                                    Día {dia.numero_dia} · {formatearFecha(dia.fecha)}
                                  </h4>
                                  <p style={{ margin: 0 }}>
                                    {dia.hora_inicio.slice(0, 5)}–{dia.hora_fin.slice(0, 5)}
                                  </p>
                                </div>

                                <div style={{ textAlign: 'right' }}>
                                  <strong>{gruposDelDiaMapa.length} grupos</strong>
                                  <p style={{ margin: '6px 0 0' }}>
                                    {alumnosColocadosDia}/{alumnosInscritosIntensivo.length} alumnos colocados
                                  </p>
                                </div>
                              </div>

                              {gruposDelDiaMapa.length === 0 && (
                                <div style={{ ...avisoPendiente, marginTop: 10 }}>
                                  Día sin grupos creados. Entra en “3 · Grupos por día”, elige este día y genera la propuesta.
                                </div>
                              )}

                              {gruposDelDiaMapa.length > 0 && alumnosSinGrupoDia > 0 && (
                                <div style={{ ...avisoPendiente, marginTop: 10 }}>
                                  Quedan {alumnosSinGrupoDia} alumnos inscritos sin meter en grupos este día.
                                </div>
                              )}

                              <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                                {gruposDelDiaMapa.map((grupo, indiceGrupoIntensivoDia) => (
                                  <div
                                    key={grupo.grupo_id || `${dia.intensivo_dia_id}-${grupo.nombre_grupo}`}
                                    style={estiloGrupoPorPistaApp(grupo)}
                                  >
                                    <div
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        gap: 10,
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      <div>
                                        <strong>{nombreGrupoVisualApp(grupo, indiceGrupoIntensivoDia)}</strong>
                                        <p style={{ margin: '4px 0 0' }}>
                                          <span style={estiloBadgePistaApp(grupo.pista)}>{etiquetaPistaVisualApp(grupo.pista)}</span> · Punto {grupo.punto_encuentro || '-'}
                                        </p>
                                      </div>

                                      <div style={{ textAlign: 'right' }}>
                                        <strong>{grupo.entrenador || 'Sin entrenador'}</strong>
                                        <p style={{ margin: '4px 0 0' }}>
                                          {grupo.publicado ? 'Publicado' : 'Borrador'} · {grupo.total_alumnos || 0} alumnos
                                        </p>
                                      </div>
                                    </div>

                                    {grupo.alumnos_lista ? (
                                      <ol style={{ margin: '8px 0 0 20px', padding: 0 }}>
                                        {grupo.alumnos_lista.split(' || ').map((alumnoGrupo, indiceAlumnoGrupo) => (
                                          <li key={`${grupo.grupo_id}-mapa-${indiceAlumnoGrupo}`}>
                                            {formatearAlumnoIntensivoVisible(alumnoGrupo)}
                                          </li>
                                        ))}
                                      </ol>
                                    ) : (
                                      <div style={{ ...avisoNeutral, marginTop: 8 }}>
                                        No hay listado de niños cargado en este grupo.
                                      </div>
                                    )}

                                    {grupo.observaciones_importantes && (
                                      <div style={{ ...avisoNeutral, marginTop: 8 }}>
                                        <strong>Observaciones:</strong> {formatearObservaciones(grupo.observaciones_importantes)}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {formularioDiaAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{
                        ...formularioCaja,
                        scrollMarginTop: 16,
                        width: '100%',
                        maxWidth: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <h4 style={{ marginTop: 0 }}>
                        1 · Configuración y días · {intensivo.intensivo}
                      </h4>

                      <details style={ayudaDesplegableCompacta}>
                        <summary>Ayuda rápida</summary>
                        <div style={{ marginTop: 8, color: '#475569' }}>
                          Aquí se crean, editan y borran los días del intensivo. Lo habitual son 4 sesiones: 4 días seguidos, 2 fines de semana, 4 sábados o 4 domingos.
                        </div>
                      </details>

                      <article style={{ ...miniTarjetaBlanca, marginTop: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <div>
                            <h4 style={{ margin: '0 0 6px' }}>Crear 4 sesiones rápido</h4>

                          </div>
                          <button
                            onClick={() => {
                              setMostrarPlantillaCuatroSesionesIntensivoId(
                                mostrarPlantillaCuatroSesionesIntensivoId === intensivo.intensivo_id ? null : intensivo.intensivo_id
                              );
                              setPlantillaCuatroSesionesIntensivo(plantillaCuatroSesionesInicial());
                            }}
                            style={botonPrincipal}
                          >
                            {mostrarPlantillaCuatroSesionesIntensivoId === intensivo.intensivo_id ? 'Cerrar 4 sesiones' : 'Generar 4 sesiones'}
                          </button>
                        </div>

                        {mostrarPlantillaCuatroSesionesIntensivoId === intensivo.intensivo_id && (
                          <div style={{ marginTop: 12 }}>
                            <div style={gridFormulario}>
                              <label style={labelCampo}>
                                Tipo de intensivo
                                <select
                                  value={plantillaCuatroSesionesIntensivo.tipo}
                                  onChange={(e) => setPlantillaCuatroSesionesIntensivo({
                                    ...plantillaCuatroSesionesIntensivo,
                                    tipo: e.target.value as 'cuatro_dias' | 'dos_fines_semana' | 'cuatro_sabados' | 'cuatro_domingos',
                                  })}
                                  style={selectCampo}
                                >
                                  <option value="cuatro_dias">4 días seguidos</option>
                                  <option value="dos_fines_semana">2 fines de semana consecutivos</option>
                                  <option value="cuatro_sabados">4 sábados</option>
                                  <option value="cuatro_domingos">4 domingos</option>
                                </select>
                              </label>

                              <label style={labelCampo}>
                                Primera sesión
                                <input
                                  type="date"
                                  value={plantillaCuatroSesionesIntensivo.fechaInicio}
                                  onChange={(e) => setPlantillaCuatroSesionesIntensivo({
                                    ...plantillaCuatroSesionesIntensivo,
                                    fechaInicio: e.target.value,
                                  })}
                                  style={inputCampo}
                                />
                              </label>

                              <label style={labelCampo}>
                                Hora inicio
                                <input
                                  type="time"
                                  value={plantillaCuatroSesionesIntensivo.horaInicio}
                                  onChange={(e) => setPlantillaCuatroSesionesIntensivo({
                                    ...plantillaCuatroSesionesIntensivo,
                                    horaInicio: e.target.value,
                                  })}
                                  style={inputCampo}
                                />
                              </label>

                              <label style={labelCampo}>
                                Hora fin
                                <input
                                  type="time"
                                  value={plantillaCuatroSesionesIntensivo.horaFin}
                                  onChange={(e) => setPlantillaCuatroSesionesIntensivo({
                                    ...plantillaCuatroSesionesIntensivo,
                                    horaFin: e.target.value,
                                  })}
                                  style={inputCampo}
                                />
                              </label>
                            </div>

                            {plantillaCuatroSesionesIntensivo.fechaInicio && (
                              <div style={{ ...avisoNeutral, marginTop: 10 }}>
                                <strong>Se crearán estas 4 sesiones:</strong>
                                <ol style={{ margin: '8px 0 0 20px', padding: 0 }}>
                                  {calcularFechasCuatroSesionesIntensivo(plantillaCuatroSesionesIntensivo.fechaInicio, plantillaCuatroSesionesIntensivo.tipo).map((fecha, indice) => (
                                    <li key={`${intensivo.intensivo_id}-previa-${fecha}`}>
                                      Sesión {indice + 1}: {formatearFecha(fecha)} · {plantillaCuatroSesionesIntensivo.horaInicio}-{plantillaCuatroSesionesIntensivo.horaFin}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}

                            <button
                              onClick={() => crearCuatroSesionesIntensivo(intensivo)}
                              style={{ ...botonPrincipal, marginTop: 12 }}
                            >
                              Crear estas 4 sesiones
                            </button>
                          </div>
                        )}
                      </article>

                      <div style={{ ...avisoNeutral, marginBottom: 12 }}>
                        Los días se numeran siempre por orden cronológico. Si cambias una fecha, Día 1/2/3/4 se renumera automáticamente y la sesión de Días de entrenamiento conserva sus grupos e histórico.
                      </div>

                      <h4>Días creados</h4>

                      {diasIntensivo.length === 0 && (
                        <div style={avisoPendiente}>
                          Todavía no hay días creados. Añade el primer día abajo.
                        </div>
                      )}

                      <div style={{ display: 'grid', gap: 10 }}>
                        {diasIntensivo.map((dia) => {
                          const editandoEsteDia =
                            diaEditandoIntensivoId === dia.intensivo_dia_id;
                          const gruposDia = gruposNormalesDelDiaIntensivo(
                            dia.intensivo_dia_id
                          );

                          return (
                            <div
                              key={dia.intensivo_dia_id}
                              style={
                                editandoEsteDia
                                  ? { ...miniTarjetaBlanca, border: '2px solid #111' }
                                  : {
                                      ...miniTarjetaBlanca,
                                      border: gruposDia.length > 0 ? '1px solid rgba(22,163,74,.35)' : '1px solid rgba(249,115,22,.35)',
                                      background: gruposDia.length > 0 ? 'rgba(240,253,244,.82)' : 'rgba(255,247,237,.86)',
                                    }
                              }
                            >
                              <p style={{ marginTop: 0, fontWeight: 'bold' }}>
                                Día {dia.numero_dia} · {formatearFecha(dia.fecha)} ·{' '}
                                {dia.hora_inicio.slice(0, 5)}–{dia.hora_fin.slice(0, 5)}
                              </p>
                              <p style={{ margin: '6px 0' }}>
                                <strong>Estado:</strong>{' '}
                                {gruposDia.length > 0 ? 'preparado' : 'sin grupos'} ·{' '}
                                <strong>Grupos:</strong> {gruposDia.length}
                              </p>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <button
                                  onClick={() => prepararEdicionDiaIntensivo(dia)}
                                  style={botonSecundario}
                                >
                                  Editar día
                                </button>
                                <button
                                  onClick={() => borrarDiaIntensivoDesdeApp(dia)}
                                  style={botonPeligro}
                                >
                                  Borrar día
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <h4>{diaEditandoActual ? 'Editar día' : 'Añadir nuevo día'}</h4>

                      <div style={gridFormulario}>
                        <label style={labelCampo}>
                          Fecha
                          <input
                            type="date"
                            value={formDiaIntensivo.fecha}
                            onChange={(e) =>
                              setFormDiaIntensivo({
                                ...formDiaIntensivo,
                                fecha: e.target.value,
                              })
                            }
                            style={inputCampo}
                          />
                        </label>

                        <label style={labelCampo}>
                          Hora inicio
                          <input
                            type="time"
                            value={formDiaIntensivo.hora_inicio}
                            onChange={(e) =>
                              setFormDiaIntensivo({
                                ...formDiaIntensivo,
                                hora_inicio: e.target.value,
                              })
                            }
                            style={inputCampo}
                          />
                        </label>

                        <label style={labelCampo}>
                          Hora fin
                          <input
                            type="time"
                            value={formDiaIntensivo.hora_fin}
                            onChange={(e) =>
                              setFormDiaIntensivo({
                                ...formDiaIntensivo,
                                hora_fin: e.target.value,
                              })
                            }
                            style={inputCampo}
                          />
                        </label>
                      </div>

                      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                        {diaEditandoActual ? (
                          <button
                            onClick={() => actualizarDiaIntensivoDesdeApp(diaEditandoActual)}
                            style={botonPrincipal}
                          >
                            Guardar cambios del día
                          </button>
                        ) : (
                          <button
                            onClick={() => guardarDiaIntensivo(intensivo)}
                            style={botonPrincipal}
                          >
                            Añadir día
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setDiaEditandoIntensivoId(null);
                            setFormDiaIntensivo(diaIntensivoInicial());
                          }}
                          style={botonSecundario}
                        >
                          Limpiar formulario
                        </button>
                      </div>
                    </div>
                  )}

                  {gestorAlumnosAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{
                        ...formularioCaja,
                        scrollMarginTop: 16,
                        width: '100%',
                        maxWidth: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          marginBottom: 12,
                        }}
                      >
                        <div>
                          <h4 style={{ margin: 0 }}>
                            Fichas · {intensivo.intensivo}
                          </h4>
                          <p style={{ margin: '4px 0 0', color: '#64748b' }}>
                            {alumnosInscritosIntensivo.length} alumnos inscritos ·{' '}
                            {recuperacionesPendientesIntensivo} pendientes de recuperar
                          </p>
                        </div>
                      </div>

                      <IntensivosNuevosAviso {...avisoNuevos} soloIntensivoId={intensivo.intensivo_id} />

                      {/* Repuesto para cuando AimHarder no se pueda leer (solo se leen los próximos 13 días). */}
                      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => {
                            setMostrarVolcadoIntensivoId(
                              volcadoAbierto ? null : intensivo.intensivo_id
                            );
                            setResultadoVolcadoIntensivo([]);
                            reiniciarAltasTestIntensivo();
                          }}
                          style={botonSecundario}
                        >
                          {volcadoAbierto ? 'Cerrar listado' : 'Pegar listado a mano'}
                        </button>
                      </div>

                      {volcadoAbierto && (
                        <div style={{ ...miniTarjetaBlanca, marginBottom: 12 }}>
                          <label style={labelCampo}>
                            Pega aquí el listado completo del intensivo (copiado de Aimharder)
                            <textarea
                              value={textoVolcadoIntensivo}
                              onChange={(e) => setTextoVolcadoIntensivo(e.target.value)}
                              placeholder={
                                'PABLO SINDE ANDRES\nReserva el 11/05/2026 a las 10:04\nTermina tarifa el 17/05/2026\n\nSOFIA XENOFONTOS GONZALEZ\nReserva el 11/05/2026 a las 10:05'
                              }
                              style={{
                                ...inputCampo,
                                minHeight: 170,
                                resize: 'vertical',
                                lineHeight: 1.4,
                              }}
                            />
                          </label>

                          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                            <button
                              onClick={() => volcarListadoAlumnosIntensivo(intensivo)}
                              disabled={cargando}
                              style={botonPrincipal}
                            >
                              Volcar alumnos al intensivo
                            </button>
                            <button
                              onClick={() => {
                                setTextoVolcadoIntensivo('');
                                setResultadoVolcadoIntensivo([]);
                                reiniciarAltasTestIntensivo();
                              }}
                              style={botonSecundario}
                            >
                              Limpiar
                            </button>
                          </div>

                          {resultadoVolcadoIntensivo.length > 0 && (
                            <div style={{ marginTop: 12 }}>
                              <div style={avisoCompleto}>
                                {resultadoVolcadoIntensivo.length} alumnos leídos · {totalVolcadoExistentes} nuevos añadidos al intensivo
                                {totalVolcadoYaEstaban > 0 ? ` · ${totalVolcadoYaEstaban} ya estaban (no se tocan)` : ''}
                                {totalVolcadoNuevos > 0
                                  ? ` · ${totalVolcadoNuevos} sin ficha (pendientes de Alta/Test, NO añadidos)`
                                  : ''}
                              </div>
                              {nombresSinFichaVolcado.length > 0 && !altasTestIntensivoAutoNoDisponible && (
                                <div style={{ marginTop: 10, fontSize: 13, color: '#334155' }}>
                                  📨 El Alta/Test de los nuevos se crea solo con los datos de AimHarder y queda
                                  en <strong>Altas / Test</strong> para enviar por WhatsApp. Al añadirlo, irá a este intensivo.
                                </div>
                              )}
                              {nombresSinFichaVolcado.length > 0 && altasTestIntensivoAutoNoDisponible && (
                                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                                  <button
                                    onClick={() => crearAltasTestIntensivo(nombresSinFichaVolcado)}
                                    disabled={!nombresSinFichaVolcado.some((nombre: string) => puedeCrearAltaTestIntensivo(nombre))}
                                    style={{
                                      ...botonPrincipal,
                                      opacity: nombresSinFichaVolcado.some((nombre: string) => puedeCrearAltaTestIntensivo(nombre)) ? 1 : 0.55,
                                    }}
                                  >
                                    Crear Alta/Test de todos los nuevos
                                  </button>
                                  <span style={{ fontSize: 12, color: '#64748b' }}>
                                    Fecha de nacimiento y teléfono se cogen de AimHarder. Después, en Altas / Test: enviar por WhatsApp, validar nivel y añadir a este intensivo.
                                  </span>
                                </div>
                              )}

                              <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                                {resultadoVolcadoIntensivo.map((registro: any) => {
                                  if (registro.resultado === 'EXISTENTE') {
                                    return (
                                      <div key={registro.alumno_id} style={miniTarjetaBlanca}>
                                        <strong>{registro.alumno}</strong>
                                        {registro.ya_estaba
                                          ? ' · Ya estaba inscrito'
                                          : ` · ✅ Añadido ahora · Nivel: ${registro.nivel_resumen || 'SIN NIVEL'}`}
                                      </div>
                                    );
                                  }
                                  const contacto = contactosAimHarderIntensivo[registro.alumno];
                                  const alta = altasTestIntensivo[registro.alumno];
                                  const textoContacto =
                                    !contacto || contacto.estado === 'buscando'
                                      ? 'Buscando en AimHarder…'
                                      : contacto.estado === 'encontrado'
                                      ? `Nac.: ${contacto.fechaNacimiento ? formatearFecha(contacto.fechaNacimiento) : 'sin fecha'} · Tel.: ${contacto.telefono || 'sin teléfono'}`
                                      : contacto.estado === 'varios'
                                      ? 'Varios clientes con este nombre en AimHarder: crear el Alta/Test a mano'
                                      : contacto.estado === 'no_encontrado'
                                      ? 'No encontrado en AimHarder: crear el Alta/Test a mano'
                                      : 'Error consultando AimHarder';
                                  const textoAlta = !alta
                                    ? ''
                                    : alta.estado === 'creando'
                                    ? ' · Creando Alta/Test…'
                                    : alta.estado === 'creado'
                                    ? ' · ✓ Alta/Test creado'
                                    : alta.estado === 'ya_existe'
                                    ? ` · ${alta.detalle}`
                                    : alta.estado === 'falta_dato'
                                    ? ` · ⚠ Falta un dato (${alta.detalle}): complétalo en Altas / Test`
                                    : ` · Error: ${alta.detalle}`;
                                  return (
                                    <div
                                      key={registro.alumno_id}
                                      style={{ ...miniTarjetaBlanca, ...avisoPendiente, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}
                                    >
                                      <span>
                                        <strong>{registro.alumno}</strong>
                                        {' · Sin ficha (no añadido) · '}
                                        {textoContacto}
                                        {textoAlta}
                                      </span>
                                      {altasTestIntensivoAutoNoDisponible && puedeCrearAltaTestIntensivo(registro.alumno) && (
                                        <button
                                          onClick={() => crearAltasTestIntensivo([registro.alumno])}
                                          style={botonSecundario}
                                        >
                                          Crear Alta/Test
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {alumnosInscritosIntensivo.length === 0 && (
                        <p style={{ marginBottom: 0 }}>
                          Todavía no hay alumnos inscritos. Valida sus tests en Administración y añádelos a este intensivo.
                        </p>
                      )}

                      <div
                        style={{
                          display: 'grid',
                          gap: 10,
                          maxHeight: esVistaMovilApp ? 'none' : 560,
                          overflowY: esVistaMovilApp ? 'visible' : 'auto',
                          overscrollBehavior: 'contain',
                          WebkitOverflowScrolling: 'touch',
                          paddingRight: esVistaMovilApp ? 0 : 4,
                          minWidth: 0,
                        }}
                      >
                        {alumnosInscritosIntensivo.map((registro) => {
                          const resumenAlumno = resumenAlumnoIntensivo(registro.alumno_id);
                          const edadFicha = perfilOperativoAlumnoApp?.(
                            registro.alumno_id
                          )?.edad_aprox;
                          const resumenFinalAlumno = resumenFinal.find(
                            (item) => item.alumno_id === registro.alumno_id
                          );
                          const nivelUsado = resumenAlumno?.nivel_resumen || 'SIN NIVEL';
                          const pistaUsada = resumenAlumno?.pista_resumen || 'Pendiente';
                          const origenNivel = resumenAlumno?.origen_nivel_estimado || 'Desconocido';

                          const recuperacionesAlumno = recuperacionesIntensivo.filter(
                            (item) =>
                              item.alumno_id === registro.alumno_id &&
                              item.estado !== 'Resuelta' &&
                              item.estado !== 'Descartada'
                          );
                          const tieneRecuperacionPendiente =
                            recuperacionesAlumno.length > 0;

                          const diasPresentes = Number(
                            resumenFinalAlumno?.dias_presente || 0
                          );
                          const diasAusentes = Number(
                            resumenFinalAlumno?.dias_ausente || 0
                          );
                          const diasPendientes = Number(
                            resumenFinalAlumno?.dias_pendiente_asistencia || 0
                          );
                          const totalDias =
                            Number(resumenFinalAlumno?.total_dias_intensivo || 0) ||
                            diasIntensivo.length;
                          const totalReportes = Number(
                            resumenFinalAlumno?.total_reportes ||
                              resumenAlumno?.total_reportes ||
                              0
                          );
                          const nivelFinal =
                            resumenFinalAlumno?.nivel_final_confirmado ||
                            resumenFinalAlumno?.nivel_final_propuesto ||
                            resumenFinalAlumno?.nivel_ultimo_reporte ||
                            nivelUsado;
                          const finalizado =
                            resumenFinalAlumno?.estado_diploma === 'Revisado';

                          return (
                            <details
                              name={`intensivo-alumnos-${intensivo.intensivo_id}`}
                              key={registro.intensivo_alumno_id}
                              style={{
                                ...miniTarjetaBlanca,
                                background: tieneRecuperacionPendiente
                                  ? 'rgba(255,247,237,.9)'
                                  : finalizado
                                    ? 'rgba(240,253,244,.78)'
                                    : '#ffffff',
                                border: tieneRecuperacionPendiente
                                  ? '1px solid rgba(249,115,22,.45)'
                                  : finalizado
                                    ? '1px solid rgba(22,163,74,.28)'
                                    : '1px solid #e2e8f0',
                                boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)',
                              }}
                            >
                              <summary style={{ cursor: 'pointer', listStyle: 'none' }}>
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    gap: 10,
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                  }}
                                >
                                  <div style={{ flex: '1 1 260px' }}>
                                    <strong>{registro.alumno}</strong>
                                    <p style={{ margin: '5px 0 0', color: '#475569' }}>
                                      {edadFicha !== null && edadFicha !== undefined
                                        ? `${Number(edadFicha).toFixed(1)} años · `
                                        : ''}
                                      Nivel {nivelFinal || nivelUsado} · {pistaUsada}
                                    </p>
                                    <p
                                      style={{
                                        margin: '5px 0 0',
                                        color: '#64748b',
                                        fontSize: 13,
                                      }}
                                    >
                                      Asistencia {diasPresentes}/{totalDias || 4}
                                      {diasAusentes > 0 ? ` · ${diasAusentes} faltas` : ''}
                                      {diasPendientes > 0
                                        ? ` · ${diasPendientes} pendientes`
                                        : ''}{' '}
                                      · Reportes {totalReportes}/{totalDias || 4}
                                    </p>
                                  </div>

                                  <div
                                    style={{
                                      display: 'flex',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                      alignItems: 'center',
                                      justifyContent: 'flex-end',
                                    }}
                                  >
                                    {tieneRecuperacionPendiente && (
                                      <span style={agendaBadgeModalidad}>
                                        Recuperar
                                      </span>
                                    )}
                                    <span
                                      style={
                                        finalizado ? avisoCompleto : avisoPendiente
                                      }
                                    >
                                      {finalizado ? 'Finalizado' : 'En curso'}
                                    </span>
                                    <span
                                      style={{
                                        color: '#475569',
                                        fontSize: 13,
                                        fontWeight: 850,
                                      }}
                                    >
                                      Ver ficha ▾
                                    </span>
                                  </div>
                                </div>
                              </summary>

                              <div style={{ marginTop: 12 }}>
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns:
                                      'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
                                    gap: 8,
                                  }}
                                >
                                  <div style={miniTarjetaBlanca}>
                                    <strong>Asistencia</strong>
                                    <p style={{ margin: '5px 0 0' }}>
                                      {diasPresentes}/{totalDias || 4} presentes
                                    </p>
                                  </div>
                                  <div style={miniTarjetaBlanca}>
                                    <strong>Reportes</strong>
                                    <p style={{ margin: '5px 0 0' }}>
                                      {totalReportes}/{totalDias || 4}
                                    </p>
                                  </div>
                                  <div style={miniTarjetaBlanca}>
                                    <strong>Evaluación</strong>
                                    <p style={{ margin: '5px 0 0' }}>
                                      {resumenFinalAlumno?.estado_diploma || 'Pendiente'}
                                    </p>
                                  </div>
                                  <div style={miniTarjetaBlanca}>
                                    <strong>Siguiente paso</strong>
                                    <p style={{ margin: '5px 0 0' }}>
                                      {resumenFinalAlumno?.recomendacion_siguiente_paso ||
                                        registro.recomendacion_siguiente_paso ||
                                        'Pendiente'}
                                    </p>
                                  </div>
                                </div>

                                {tieneRecuperacionPendiente && (
                                  <div
                                    style={{
                                      ...avisoPendiente,
                                      marginTop: 10,
                                    }}
                                  >
                                    <strong>Pendiente de recuperar.</strong>{' '}
                                    {recuperacionesAlumno
                                      .map(
                                        (item) =>
                                          `${item.estado || 'Pendiente valorar'}${
                                            item.intensivo_destino
                                              ? ` · ${item.intensivo_destino}`
                                              : ''
                                          }`
                                      )
                                      .join(' · ')}
                                  </div>
                                )}

                                {resumenAlumno?.observacion_visible_entrenador && (
                                  <p>
                                    <strong>Obs. entrenador:</strong>{' '}
                                    {resumenAlumno.observacion_visible_entrenador}
                                  </p>
                                )}

                                {Number(resumenAlumno?.total_reportes || 0) > 0 && (
                                  <div
                                    style={{
                                      display: 'grid',
                                      gap: 6,
                                      marginTop: 10,
                                    }}
                                  >
                                    <p style={{ margin: 0 }}>
                                      <strong>Última autonomía:</strong>{' '}
                                      {resumenAlumno?.ultima_autonomia || '-'}
                                    </p>
                                    <p style={{ margin: 0 }}>
                                      <strong>Última actitud:</strong>{' '}
                                      {resumenAlumno?.ultima_actitud || '-'}
                                    </p>
                                    <p style={{ margin: 0 }}>
                                      <strong>Última técnica:</strong>{' '}
                                      {resumenAlumno?.ultima_tecnica || '-'}
                                    </p>
                                    <p style={{ margin: 0 }}>
                                      <strong>Recomendación:</strong>{' '}
                                      {resumenAlumno?.ultima_recomendacion || '-'}
                                    </p>
                                  </div>
                                )}

                                <div style={{ ...gridFormulario, marginTop: 10 }}>
                                  <CampoSelect
                                    label="Cambiar nivel rápido"
                                    value={
                                      nivelUsado === 'SIN NIVEL'
                                        ? 'INICIACION'
                                        : nivelUsado
                                    }
                                    opciones={opcionesNivel}
                                    onChange={(valor) =>
                                      actualizarNivelAlumnoIntensivo(
                                        registro,
                                        valor,
                                        origenNivel || 'Jose / Coordinador'
                                      )
                                    }
                                  />

                                  <CampoSelect
                                    label="Origen nivel"
                                    value={origenNivel || 'Jose / Coordinador'}
                                    opciones={opcionesOrigenNivelAlumno}
                                    onChange={(valor) =>
                                      actualizarNivelAlumnoIntensivo(
                                        registro,
                                        nivelUsado === 'SIN NIVEL'
                                          ? 'INICIACION'
                                          : nivelUsado,
                                        valor
                                      )
                                    }
                                  />
                                </div>

                                <div
                                  style={{
                                    display: 'flex',
                                    gap: 8,
                                    marginTop: 10,
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  {tieneRecuperacionPendiente && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        abrirPanelIntensivo(
                                          intensivo,
                                          'asistencia'
                                        )
                                      }
                                      style={botonPrincipal}
                                    >
                                      Gestionar recuperación
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      abrirFichaMaestraAlumnoApp?.(
                                        registro.alumno_id,
                                        registro.alumno
                                      )
                                    }
                                    style={botonSecundario}
                                  >
                                    Ficha maestra e historial
                                  </button>

                                  <button
                                    onClick={() => quitarAlumnoDeIntensivo(registro)}
                                    style={botonPeligro}
                                  >
                                    Quitar alumno
                                  </button>
                                </div>
                              </div>
                            </details>
                          );
                        })}
                      </div>
                      <div style={{ marginTop: 14 }}>
                      <details style={{ ...ayudaDesplegableCompacta, marginBottom: 12 }}>
                        <summary>Añadir alumno existente</summary>
                        <div style={{ marginTop: 10 }}>
                      <div style={gridFormulario}>
                        <label style={labelCampo}>
                          Buscar alumno
                          <input
                            value={busquedaAlumnoIntensivo}
                            onChange={(e) => {
                              setBusquedaAlumnoIntensivo(e.target.value);
                              setAlumnoSeleccionadoIntensivoId('');
                            }}
                            placeholder="Escribe nombre o apellido..."
                            style={inputCampo}
                          />
                        </label>

                        <label style={labelCampo}>
                          Alumno disponible
                          <select
                            value={alumnoSeleccionadoIntensivoId}
                            onChange={(e) =>
                              setAlumnoSeleccionadoIntensivoId(e.target.value)
                            }
                            style={selectCampo}
                          >
                            <option value="">Selecciona alumno</option>
                            {alumnosDisponiblesIntensivo.map((alumno) => (
                              <option key={alumno.alumno_id} value={alumno.alumno_id}>
                                {alumno.alumno}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => añadirAlumnoAIntensivo(intensivo)}
                          style={botonPrincipal}
                        >
                          Añadir alumno
                        </button>

                        <button
                          onClick={() => {
                            setGestionarAlumnosIntensivoId(null);
                            setAlumnoSeleccionadoIntensivoId('');
                            setBusquedaAlumnoIntensivo('');
                            setMostrarVolcadoIntensivoId(null);
                            setTextoVolcadoIntensivo('');
                            setResultadoVolcadoIntensivo([]);
                          }}
                          style={botonSecundario}
                        >
                          Cerrar gestión
                        </button>
                      </div>

                        </div>
                      </details>
                      </div>
                    </div>
                  )}

                  {gestorAsistenciaAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{
                        ...formularioCaja,
                        scrollMarginTop: 16,
                        width: '100%',
                        maxWidth: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        <h4 style={{ margin: 0 }}>5 · Faltas / recuperaciones</h4>
                        <details style={ayudaDesplegableCompacta}>
                          <summary>Ayuda rápida</summary>
                          <div style={{ marginTop: 8, color: '#475569' }}>
                            La asistencia se marca una sola vez en Vista entrenador / Días de entrenamiento. Si coordinación marca “No viene” o el entrenador marca “Ausente” el mismo día, la falta del Intensivo genera recuperación automáticamente. Aquí solo consultas y gestionas esas recuperaciones.
                          </div>
                        </details>
                      </div>

                      {diasIntensivo.length === 0 && (
                        <div style={{ ...avisoPendiente, marginTop: 12 }}>
                          Primero añade los días del intensivo.
                        </div>
                      )}

                      {diasIntensivo.length > 0 && alumnosInscritosIntensivo.length === 0 && (
                        <div style={{ ...avisoPendiente, marginTop: 12 }}>
                          Este intensivo todavía no tiene alumnos.
                        </div>
                      )}

                      {diasIntensivo.length > 0 && alumnosInscritosIntensivo.length > 0 && (
                        <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                          {alumnosInscritosIntensivo.map((alumnoIntensivo) => {
                            const resumenAlumno = resumenAlumnoIntensivo(alumnoIntensivo.alumno_id);
                            // Si dejó el curso, los días de después no le cuentan.
                            const baja = cursoIntensivoAgenda.inscritos(intensivo.intensivo_id).find((n) => n.alumno_id === alumnoIntensivo.alumno_id)?.baja;
                            const diasSuyos = diasIntensivo.filter((dia) => !baja || dia.fecha < baja);
                            const registrosAlumno = diasSuyos.map((dia) => ({
                              dia,
                              asistencia: asistenciasDelIntensivoDia(intensivo.intensivo_id, dia.intensivo_dia_id).find((registro) => registro.alumno_id === alumnoIntensivo.alumno_id),
                            }));
                            const faltas = registrosAlumno.filter((item) => item.asistencia && ['NO_PRESENTADO', 'BAJA_AVISADA'].includes(item.asistencia.estado || '')).length;
                            const presentes = registrosAlumno.filter((item) => ['PRESENTE', 'LLEGA_TARDE'].includes(item.asistencia?.estado || '')).length;
                            const pendientes = Math.max(0, diasSuyos.length - presentes - faltas);
                            const nivelUtil = resumenAlumno?.nivel_resumen || alumnoIntensivo.nivel_resumen || 'SIN NIVEL';
                            const pistaUtil = resumenAlumno?.pista_resumen || 'Pendiente';
                            return (
                              <details
                                name={`intensivo-faltas-${intensivo.intensivo_id}`}
                                key={`faltas-${alumnoIntensivo.intensivo_alumno_id}`}
                                style={{
                                  border: faltas > 0
                                    ? '1px solid rgba(249,115,22,.45)'
                                    : pendientes > 0
                                    ? '1px solid rgba(100,116,139,.30)'
                                    : '1px solid rgba(22,163,74,.24)',
                                  background: faltas > 0
                                    ? 'rgba(255,247,237,.9)'
                                    : pendientes > 0
                                    ? 'rgba(248,250,252,.92)'
                                    : 'rgba(240,253,244,.72)',
                                  borderRadius: 14,
                                  overflow: 'hidden',
                                  minWidth: 0,
                                }}
                              >
                                <summary
                                  style={{
                                    cursor: 'pointer',
                                    listStyle: 'none',
                                    padding: '11px 12px',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    gap: 10,
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                  }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <strong>{alumnoIntensivo.alumno}</strong>
                                    <p
                                      style={{
                                        margin: '4px 0 0',
                                        color: '#475569',
                                        overflowWrap: 'anywhere',
                                      }}
                                    >
                                      {nivelUtil} · {presentes}/{diasSuyos.length} presentes
                                      {baja ? ` · dejó el curso el ${formatearFecha(baja)}` : ''}
                                      {faltas > 0 ? ` · ${faltas} falta${faltas === 1 ? '' : 's'}` : ''}
                                      {pendientes > 0 ? ` · ${pendientes} pendiente${pendientes === 1 ? '' : 's'}` : ''}
                                    </p>
                                  </div>
                                  {faltas > 0 && (
                                    <span style={agendaBadgeModalidad}>
                                      Recuperación
                                    </span>
                                  )}
                                </summary>

                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: esVistaMovilApp
                                      ? 'minmax(0, 1fr)'
                                      : 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))',
                                    gap: 8,
                                    padding: '0 12px 12px',
                                    minWidth: 0,
                                  }}
                                >
                                  {registrosAlumno.map(({ dia, asistencia }) => {
                                    const estadoAsistencia = asistencia?.estado || 'SIN_CONFIRMAR';
                                    const ausente = estadoAsistencia === 'NO_PRESENTADO' || estadoAsistencia === 'BAJA_AVISADA';
                                    const presente = ['PRESENTE', 'LLEGA_TARDE'].includes(estadoAsistencia);
                                    return (
                                      <div key={`${alumnoIntensivo.alumno_id}-${dia.intensivo_dia_id}`} style={{ ...miniTarjetaBlanca, padding: 10 }}>
                                        <strong>Día {dia.numero_dia}</strong>
                                        <p style={{ margin: '4px 0', color: '#475569' }}>{formatearFecha(dia.fecha)}</p>
                                        <p
                                          style={{
                                            margin: 0,
                                            fontWeight: 800,
                                            color: ausente
                                              ? '#c2410c'
                                              : presente
                                              ? '#15803d'
                                              : '#64748b',
                                          }}
                                        >
                                          {ausente
                                            ? 'Faltó'
                                            : presente
                                            ? 'Asistió'
                                            : 'Pendiente'}
                                        </p>
                                      </div>
                                    );
                                  })}
                                </div>
                              </details>
                            );
                          })}
                        </div>
                      )}

                      {(() => {
                        const faltasMarcadas: any[] = [];
                        alumnosInscritosIntensivo.forEach((alumnoIntensivo) => {
                          const resumenAlumno = resumenAlumnoIntensivo(alumnoIntensivo.alumno_id);
                          diasIntensivo.forEach((dia) => {
                            const asistencia = asistenciasDelIntensivoDia(intensivo.intensivo_id, dia.intensivo_dia_id).find((registro) => registro.alumno_id === alumnoIntensivo.alumno_id);
                            const estado = asistencia?.estado || 'PRESENTE';
                            if (
                              estado === 'NO_PRESENTADO' ||
                              estado === 'BAJA_AVISADA'
                            ) {
                              const tieneRecuperacionRegistrada =
                                recuperacionesIntensivo.some(
                                  (recuperacion) =>
                                    recuperacion.alumno_id === alumnoIntensivo.alumno_id &&
                                    recuperacion.intensivo_dia_origen_id === dia.intensivo_dia_id
                                );

                              // La falta cruda solo actúa como fallback si nunca
                              // existió una recuperación. Resuelta/Descartada
                              // debe quedarse únicamente en histórico.
                              if (!tieneRecuperacionRegistrada) {
                                faltasMarcadas.push({
                                  key: `${alumnoIntensivo.alumno_id}-${dia.intensivo_dia_id}`,
                                  alumno: alumnoIntensivo.alumno,
                                  dia,
                                  nivel:
                                    resumenAlumno?.nivel_resumen ||
                                    alumnoIntensivo.nivel_resumen ||
                                    'SIN NIVEL',
                                  pista:
                                    resumenAlumno?.pista_resumen ||
                                    'Pendiente',
                                });
                              }
                            }
                          });
                        });

                        return recuperacionesActivasIntensivo.length > 0 ||
                          faltasMarcadas.length > 0 ? (
                          <details
                            name={`intensivo-recuperaciones-${intensivo.intensivo_id}`}
                            style={{ ...ayudaDesplegableCompacta, marginTop: 14 }}
                          >
                            <summary>
                              Recuperaciones activas (
                              {recuperacionesActivasIntensivo.length +
                                faltasMarcadas.length}
                              )
                            </summary>
                            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>

                              {faltasMarcadas.map((registro) => (
                                <div key={`falta-directa-${registro.key}`} style={{ ...miniTarjetaBlanca, border: '1px solid rgba(249,115,22,.35)', background: 'rgba(255,247,237,.88)' }}>
                                  <strong>{registro.alumno}</strong>
                                  <p style={{ margin: '6px 0' }}>
                                    Faltó: Día {registro.dia.numero_dia} · {formatearFecha(registro.dia.fecha)}
                                  </p>
                                  <p style={{ margin: 0 }}>
                                    Último nivel útil: {registro.nivel} · Pista: {registro.pista}
                                  </p>
                                </div>
                              ))}

                              {recuperacionesActivasIntensivo.map((registro) =>
                                tarjetaRecuperacionInteligente(registro, true)
                              )}
                            </div>
                          </details>
                        ) : null;
                      })()}

                    </div>
                  )}

                  {gestorGruposAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{ scrollMarginTop: 16, marginTop: 12, minWidth: 0 }}
                    >
                      {!modoPlantillaIntensivo && diasIntensivo.length > 0 && (
                        <TablaCursoIntensivo
                          dias={diasIntensivo}
                          inscritos={cursoIntensivoAgenda.inscritos(intensivo.intensivo_id)}
                          leerDias={() => cursoIntensivoAgenda.leerDias(intensivo.intensivo_id)}
                          noViene={cursoIntensivoAgenda.noViene}
                          abrirDia={cursoIntensivoAgenda.abrirDia}
                          leerFilas={(diaId) => ejecutarFuncionConRespuesta('obtener_grupos_intensivo_dia_editables_app', { p_intensivo_dia_id: diaId })}
                          crearGrupo={(diaId, g) =>
                            ctx.ejecutarFuncionAuthJson('crear_grupo_intensivo_dia_app', {
                              p_intensivo_dia_id: diaId, p_nombre_grupo: g.nombre_grupo, p_nivel_grupo: g.nivel_grupo, p_pista: g.pista,
                              p_punto_encuentro: '', p_trabajo_diario: g.trabajo_diario || 'Trabajo diario pendiente de generar.', p_observaciones_importantes: '',
                              p_entrenador_id: null, p_alumnos_ids: g.alumnos_ids, p_publicado: false,
                            })
                          }
                          borrarGrupo={async (grupoId) => {
                            await ctx.ejecutarFuncion('borrar_grupo_intensivo_app', { p_grupo_id: grupoId });
                          }}
                          recargar={async () => {
                            await cargarIntensivos();
                            await ctx.cargarAgendaOperativaDirecta();
                          }}
                          volverAlCurso={(alumnoId) => volverCursoIntensivo(intensivo.intensivo_id, alumnoId)}
                          soloLectura={Boolean(ctx.esSoloConsultaUsuarioApp)}
                        />
                      )}

                      {diasIntensivo.length === 0 && (
                        <div style={avisoPendiente}>
                          Primero añade al menos un día al intensivo.
                        </div>
                      )}

                      {modoPlantillaIntensivo && diasIntensivo.length > 0 && alumnosInscritosIntensivo.length === 0 && (
                        <div style={avisoPendiente}>Todavía no hay niños en el curso. Añádelos en «Alumnos».</div>
                      )}
                      {modoPlantillaIntensivo && diasIntensivo.length > 0 && diasIntensivo.length !== 4 && (
                        <div style={avisoPendiente}>Faltan fechas: hay {diasIntensivo.length} de 4 días. Créalas para poder hacer los grupos.</div>
                      )}
                      {modoPlantillaIntensivo && diasIntensivo.length === 4 && alumnosInscritosIntensivo.length > 0 && !ctx.esSoloConsultaUsuarioApp && (
                        <PropuestaGruposIntensivo
                          key={intensivo.intensivo_id}
                          intensivoId={intensivo.intensivo_id}
                          dias={diasIntensivo}
                          inscritosIds={alumnosInscritosIntensivo.map((registro: { alumno_id: string }) => registro.alumno_id)}
                          propuesta={recomendacionesGrupoIntensivo}
                          destinos={destinoAlumnoRecomendado}
                          cargando={cargando}
                          error={error}
                          setPropuesta={setRecomendacionesGrupoIntensivo}
                          setDestinos={setDestinoAlumnoRecomendado}
                          proponer={() => generarPlantillaCuatroDiasIntensivo(intensivo)}
                          usar={() => crearPlantillaCuatroDiasIntensivo(intensivo)}
                          leerRecomendador={(diaId) => ejecutarFuncionConRespuesta('recomendar_grupos_intensivo_dia_app', { p_intensivo_dia_id: diaId })}
                          avisosGrupo={textoValidacionPedagogicaGrupoApp}
                          textosGrupo={(nombre, ninos) => {
                            const clave = claveGrupoRecomendado(diasIntensivo[0].intensivo_dia_id, nombre);
                            return {
                              trabajo: trabajoDiarioPorGrupoRecomendado[clave] ?? generarTrabajoDiarioAutomaticoGrupo(nombre, ninos),
                              observacionesAuto: observacionesAutomaticasGrupoIntensivo(ninos),
                              observaciones: observacionesPorGrupoRecomendado[clave] ?? '',
                            };
                          }}
                          guardarTextos={(nombre, textos) => {
                            const clave = claveGrupoRecomendado(diasIntensivo[0].intensivo_dia_id, nombre);
                            setTrabajoDiarioPorGrupoRecomendado({ ...trabajoDiarioPorGrupoRecomendado, [clave]: textos.trabajo });
                            setObservacionesPorGrupoRecomendado({ ...observacionesPorGrupoRecomendado, [clave]: textos.observaciones });
                          }}
                          irAAlumnos={() => abrirPanelIntensivo(intensivo, 'alumnos')}
                        />
                      )}
                    </div>
                  )}

                  {gestorDiplomasAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{
                        ...formularioCaja,
                        scrollMarginTop: 16,
                        width: '100%',
                        maxWidth: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      {/* 03/12 (Jose): «Cierre» en 3 bloques en orden: niveles → informes → finalizar.
                          Solo se resalta el bloque que toca. */}
                      {(() => {
                        const revisadosCierre = Math.max(resumenFinal.length - diplomasPendientes, 0);
                        const nivelesListos = resumenFinal.length > 0 && diplomasPendientes === 0;
                        const sinConfirmar = resumenFinal.filter(
                          (r: any) => String(r.estado_diploma || '').toLowerCase() !== 'revisado'
                        );
                        const confirmarTodos = async () => {
                          const conPropuesta = sinConfirmar.filter((r: any) => r.nivel_final_confirmado_id || r.nivel_final_propuesto_id || r.nivel_mas_alto_id);
                          if (!conPropuesta.length) return;
                          if (!await preguntarApp(`¿Confirmar el nivel propuesto de ${conPropuesta.length} niño${conPropuesta.length === 1 ? '' : 's'} y marcarlos como revisados?`)) return;
                          ctx.setCargando(true);
                          ctx.setError('');
                          try {
                            for (const r of conPropuesta) {
                              const propuesto = r.nivel_final_propuesto_id || r.nivel_mas_alto_id || null;
                              await ctx.ejecutarFuncion('actualizar_diploma_intensivo_app', {
                                p_intensivo_alumno_id: r.intensivo_alumno_id,
                                p_nivel_final_propuesto_id: propuesto,
                                p_nivel_final_confirmado_id: r.nivel_final_confirmado_id || propuesto,
                                p_recomendacion_siguiente_paso: r.recomendacion_siguiente_paso || null,
                                p_estado_diploma: 'Revisado',
                              });
                            }
                          } catch (err) {
                            ctx.setError(err instanceof Error ? err.message : 'No se han podido confirmar todos los niveles.');
                          }
                          await ctx.cargarIntensivos();
                          ctx.setCargando(false);
                        };
                        const bloqueCierre = (activo: boolean): React.CSSProperties => ({
                          display: 'grid',
                          alignContent: 'start',
                          gap: 8,
                          padding: 16,
                          borderRadius: 16,
                          background: '#fff',
                          border: `${activo ? 2 : 1.5}px solid ${activo ? '#0f172a' : '#e2e8f0'}`,
                          minWidth: 0,
                        });
                        const numero = (n: number, activo: boolean, hecho: boolean) => (
                          <span
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 999,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 900,
                              fontSize: 13,
                              background: hecho ? '#dcfce7' : activo ? '#0f172a' : '#f1f5f9',
                              color: hecho ? '#166534' : activo ? '#fff' : '#475569',
                              flex: 'none',
                            }}
                          >
                            {hecho ? '✓' : n}
                          </span>
                        );
                        return (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                              <h4 style={{ margin: 0, fontSize: 20 }}>Cierre del intensivo</h4>
                              <button type="button" onClick={() => setGestionarDiplomasIntensivoId(null)} style={botonSecundario}>
                                Cerrar
                              </button>
                            </div>

                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: esVistaMovilApp ? '1fr' : 'repeat(3, minmax(0, 1fr))',
                                gap: 10,
                                margin: '12px 0 14px',
                              }}
                            >
                              <div style={bloqueCierre(!nivelesListos)}>
                                <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16 }}>
                                  {numero(1, !nivelesListos, nivelesListos)} Niveles finales
                                </strong>
                                <span style={{ fontSize: 13, color: '#475569' }}>
                                  {revisadosCierre}/{resumenFinal.length} confirmados. La app propone el nivel según los reportes; revísalo abajo.
                                </span>
                                {sinConfirmar.length > 0 && (
                                  <button type="button" onClick={() => void confirmarTodos()} style={botonPrincipal}>
                                    Confirmar los {sinConfirmar.length} propuestos
                                  </button>
                                )}
                                <button type="button" onClick={() => autoproponerNivelesDiploma(intensivo)} style={{ ...botonSecundario, fontSize: 13 }}>
                                  Volver a proponer desde reportes
                                </button>
                              </div>

                              <div style={bloqueCierre(nivelesListos && !esCerrado)}>
                                <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16 }}>
                                  {numero(2, nivelesListos && !esCerrado, false)} Informes para familias
                                </strong>
                                <span style={{ fontSize: 13, color: '#475569' }}>
                                  Claude redacta cada informe con los reportes. Lo lees, retocas si quieres, descargas el PDF y lo apruebas. Desde ahí se envía por WhatsApp.
                                </span>
                                <InformesFamiliaIntensivo
                                  intensivoId={intensivo.intensivo_id}
                                  intensivo={intensivo.intensivo}
                                  estiloBoton={nivelesListos ? botonPrincipal : botonSecundario}
                                  registros={resumenFinal}
                                  dias={diasDelIntensivo(intensivo.intensivo_id)}
                                  reportesDe={(alumnoId: string) => reportesDetalleAlumnoIntensivo(intensivo.intensivo_id, alumnoId)}
                                  asistenciaDe={(alumnoId: string) =>
                                    Object.fromEntries(
                                      diasDelIntensivo(intensivo.intensivo_id).map((dia: any) => [
                                        dia.intensivo_dia_id,
                                        asistenciasDelIntensivoDia(intensivo.intensivo_id, dia.intensivo_dia_id).find(
                                          (registro: any) => registro.alumno_id === alumnoId
                                        )?.estado || null,
                                      ])
                                    )
                                  }
                                />
                              </div>

                              <div style={bloqueCierre(false)}>
                                <strong style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16 }}>
                                  {numero(3, false, esCerrado)} Finalizar
                                </strong>
                                <span style={{ fontSize: 13, color: '#475569' }}>
                                  {esCerrado
                                    ? 'El intensivo está finalizado.'
                                    : nivelesListos
                                      ? 'Cuando hayas enviado los informes, finaliza el intensivo.'
                                      : 'Se activa cuando estén todos los niveles confirmados.'}
                                </span>
                                {esCerrado ? (
                                  <button type="button" onClick={() => cambiarEstadoIntensivoCurso(intensivo, 'Abierto')} style={botonSecundario}>
                                    Reabrir intensivo
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!nivelesListos}
                                    onClick={() => cambiarEstadoIntensivoCurso(intensivo, 'Cerrado')}
                                    style={{ ...botonSecundario, opacity: nivelesListos ? 1 : 0.5 }}
                                  >
                                    Finalizar intensivo
                                  </button>
                                )}
                              </div>
                            </div>

                            {resumenFinal.length > 0 && (
                              <h5 style={{ margin: '0 0 8px', fontSize: 14, color: '#334155' }}>Nivel de cada niño</h5>
                            )}
                          </>
                        );
                      })()}

                      {resumenFinal.length === 0 && (
                        <div style={avisoNeutral}>
                          Todavía no hay evaluación disponible. Necesitas alumnos, asistencia y reportes de los días del intensivo.
                        </div>
                      )}

                      <div style={{ display: 'grid', gap: 10 }}>
                        {resumenFinal.map((registro) => {
                          const nivelPropuestoActual =
                            registro.nivel_final_propuesto_id ||
                            registro.nivel_mas_alto_id ||
                            '';
                          const nivelConfirmadoActual =
                            registro.nivel_final_confirmado_id || '';
                          const edadEvaluacion = perfilOperativoAlumnoApp?.(
                            registro.alumno_id
                          )?.edad_aprox;
                          const revisado = String(registro.estado_diploma || '').toLowerCase() === 'revisado';
                          const reportesAlumno = reportesDetalleAlumnoIntensivo(registro.intensivo_id, registro.alumno_id);
                          const comentarios = [
                            registro.comentarios_tecnica,
                            registro.comentarios_actitud,
                            registro.comentarios_autonomia,
                            registro.comentarios_recomendacion,
                          ]
                            .filter(Boolean)
                            .filter((comentario) => !String(comentario).toLowerCase().includes('reporte demo septiembre'))
                            .join(' · ');

                          return (
                            <div
                              key={registro.intensivo_alumno_id}
                              style={{ ...miniTarjetaBlanca, padding: '10px 12px', borderLeft: `4px solid ${revisado ? '#16a34a' : '#f59e0b'}` }}
                            >
                              {/* 03/12: fila compacta (nombre · propuesto · confirmado · revisado); lo demás en «Más». */}
                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: esVistaMovilApp ? '1fr 1fr' : 'minmax(0, 2fr) 110px 130px 130px',
                                  gap: 8,
                                  alignItems: 'center',
                                }}
                              >
                                <div style={{ minWidth: 0, gridColumn: esVistaMovilApp ? '1 / -1' : undefined }}>
                                  <strong style={{ fontSize: 15 }}>
                                    {registro.alumno}
                                    {edadEvaluacion !== null && edadEvaluacion !== undefined
                                      ? ` · ${Number(edadEvaluacion).toFixed(1)} años`
                                      : ''}
                                  </strong>
                                  <div style={{ color: '#475569', fontSize: 12 }}>
                                    {registro.dias_presente || 0}/{registro.total_dias_intensivo || 0} días · reportes: {registro.niveles_reportados || '-'}
                                  </div>
                                </div>
                                <label style={{ ...labelCampo, fontSize: 11 }}>
                                  Propuesto
                                  <select
                                    value={nivelPropuestoActual}
                                    onChange={(e) =>
                                      actualizarDiplomaIntensivo(
                                        registro,
                                        e.target.value,
                                        nivelConfirmadoActual,
                                        registro.recomendacion_siguiente_paso || '',
                                        registro.estado_diploma || 'Pendiente'
                                      )
                                    }
                                    style={selectCampo}
                                  >
                                    {nivelesDiplomaIntensivo.map((nivel) => (
                                      <option key={`propuesto-${nivel.id}`} value={nivel.id}>
                                        {nivel.codigo}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label style={{ ...labelCampo, fontSize: 11 }}>
                                  Confirmado
                                  <select
                                    value={nivelConfirmadoActual}
                                    onChange={(e) =>
                                      actualizarDiplomaIntensivo(
                                        registro,
                                        nivelPropuestoActual,
                                        e.target.value,
                                        registro.recomendacion_siguiente_paso || '',
                                        e.target.value ? 'Revisado' : registro.estado_diploma || 'Pendiente'
                                      )
                                    }
                                    style={selectCampo}
                                  >
                                    {nivelesDiplomaIntensivo.map((nivel) => (
                                      <option key={`confirmado-${nivel.id}`} value={nivel.id}>
                                        {nivel.codigo}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    actualizarDiplomaIntensivo(
                                      registro,
                                      nivelPropuestoActual,
                                      nivelConfirmadoActual || nivelPropuestoActual,
                                      registro.recomendacion_siguiente_paso || '',
                                      revisado ? 'Pendiente' : 'Revisado'
                                    )
                                  }
                                  style={{
                                    ...botonSecundario,
                                    alignSelf: 'end',
                                    gridColumn: esVistaMovilApp ? '1 / -1' : undefined,
                                    fontSize: 13,
                                    borderColor: revisado ? '#86efac' : '#fdba74',
                                    background: revisado ? '#f0fdf4' : '#fff7ed',
                                    color: revisado ? '#166534' : '#9a3412',
                                  }}
                                >
                                  {revisado ? '✓ Confirmado' : 'Confirmar'}
                                </button>
                              </div>

                              <details style={{ marginTop: 8 }}>
                                <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 12, color: '#64748b' }}>Más</summary>
                                <div style={{ marginTop: 8 }}>
                                  <CampoSelect
                                    label="Destino comunicado por familia · opcional"
                                    value={registro.recomendacion_siguiente_paso || ''}
                                    opciones={opcionesRecomendacionIntensivo}
                                    onChange={(valor) =>
                                      actualizarDiplomaIntensivo(
                                        registro,
                                        nivelPropuestoActual,
                                        nivelConfirmadoActual,
                                        valor,
                                        registro.estado_diploma || 'Pendiente'
                                      )
                                    }
                                  />
                                </div>
                              <details style={{ marginTop: 10 }}>
                                <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13, color: '#334155' }}>
                                  Ver detalle de los reportes ({reportesAlumno.length})
                                </summary>
                                <div style={{ display: 'grid', gap: 4, marginTop: 8, fontSize: 13 }}>
                                  <p style={{ margin: 0 }}><strong>Técnicas:</strong> {registro.tecnicas_reportadas || '-'}</p>
                                  <p style={{ margin: 0 }}><strong>Actitud:</strong> {registro.actitudes_reportadas || '-'}</p>
                                  <p style={{ margin: 0 }}><strong>Autonomía:</strong> {registro.autonomias_reportadas || '-'}</p>
                                  <p style={{ margin: 0 }}><strong>Incidencias:</strong> {registro.incidencias_reportadas || '-'}</p>
                                  {comentarios && <p style={{ margin: 0 }}><strong>Comentarios entrenadores:</strong> {comentarios}</p>}
                                  <textarea
                                    readOnly
                                    value={textoBaseDiplomaIntensivo(registro, reportesAlumno).replace(/\s*\|\|\s*/g, ' ').trim()}
                                    style={{ ...inputCampo, minHeight: 180, marginTop: 6 }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => abrirFichaMaestraAlumnoApp?.(registro.alumno_id, registro.alumno)}
                                    style={{ ...botonSecundario, justifySelf: 'start' }}
                                  >
                                    Abrir ficha maestra
                                  </button>
                                </div>
                              </details>
                              </details>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {gestorMásAbierto && (
                    <div
                      id={`intensivo-panel-activo-${intensivo.intensivo_id}`}
                      style={{
                        ...formularioCaja,
                        scrollMarginTop: 16,
                        width: '100%',
                        maxWidth: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <h4 style={{ margin: 0 }}>
                            Gestión de recuperaciones · {intensivo.intensivo}
                          </h4>
                          <p
                            style={{
                              margin: '5px 0 0',
                              color: '#64748b',
                            }}
                          >
                            Recuperaciones activas e históricas.
                          </p>
                        </div>

                        <button
                          onClick={() => setGestionarMásIntensivoId(null)}
                          style={botonSecundario}
                        >
                          Cerrar
                        </button>
                      </div>

                      {faltasAntiguasSinRecuperacion > 0 && (
                        <div
                          style={{
                            ...avisoPendiente,
                            marginTop: 12,
                          }}
                        >
                          <strong>
                            {faltasAntiguasSinRecuperacion} falta(s) antigua(s)
                            sin ficha de recuperación.
                          </strong>
                          <p style={{ margin: '6px 0 10px' }}>
                            Son faltas registradas antes de activar la creación
                            automática. Puedes sincronizarlas una sola vez.
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              generarMásDesdeAsistencias(intensivo)
                            }
                            style={botonPrincipal}
                          >
                            Sincronizar faltas antiguas
                          </button>
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          gap: 8,
                          flexWrap: 'wrap',
                          marginTop: 14,
                        }}
                      >
                        <span style={chipResumenCursoIntensivo}>
                          <strong>
                            {recuperacionesActivasIntensivo.length}
                          </strong>{' '}
                          pendientes
                        </span>
                        <span style={chipResumenCursoIntensivo}>
                          <strong>
                            {recuperacionesHistoricasIntensivo.length}
                          </strong>{' '}
                          cerradas
                        </span>
                      </div>

                      {recuperacionesActivasIntensivo.length === 0 &&
                        faltasAntiguasSinRecuperacion === 0 && (
                          <div
                            style={{
                              ...avisoCompleto,
                              marginTop: 12,
                            }}
                          >
                            No hay recuperaciones pendientes en este Intensivo.
                          </div>
                        )}

                      <div
                        style={{
                          display: 'grid',
                          gap: 12,
                          marginTop: 14,
                        }}
                      >
                        {recuperacionesActivasIntensivo.map((registro) =>
                          tarjetaRecuperacionInteligente(registro, false)
                        )}
                      </div>

                      {recuperacionesHistoricasIntensivo.length > 0 && (
                        <details
                          style={{
                            ...ayudaDesplegableCompacta,
                            marginTop: 14,
                          }}
                        >
                          <summary>
                            Histórico de recuperaciones (
                            {recuperacionesHistoricasIntensivo.length})
                          </summary>

                          <div
                            style={{
                              display: 'grid',
                              gap: 8,
                              marginTop: 10,
                            }}
                          >
                            {recuperacionesHistoricasIntensivo.map(
                              (registro) => (
                                <div
                                  key={`hist-${registro.recuperacion_id}`}
                                  style={miniTarjetaBlanca}
                                >
                                  <strong>{registro.alumno}</strong>
                                  <p style={{ margin: '5px 0 0' }}>
                                    {registro.estado} ·{' '}
                                    {registro.intensivo_destino ||
                                      registro.grupo_destino ||
                                      'Sin destino guardado'}
                                  </p>
                                </div>
                              )
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                    </>
                  )}
                </article>
              );
            })}
          </section>
        </section>
  );
}
