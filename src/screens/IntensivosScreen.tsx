import { preguntarApp } from '../components/dialogos';
import React from 'react';
import { InformesFamiliaIntensivo } from '../features/informesFamilia/InformesFamiliaIntensivo';
import { TablaCursoIntensivo } from '../features/intensivos/TablaCursoIntensivo';
import { IntensivosNuevosAviso } from '../features/intensivos/IntensivosNuevosAviso';
import { IntensivosSinCrear } from '../features/intensivos/IntensivosSinCrear';
import { CampoSelect } from '../lib/appHelpers';
import { PropuestaGruposIntensivo } from '../features/intensivos/PropuestaGruposIntensivo';
import type { IntensivoApp, IntensivoDiaApp } from '../features/intensivos/intensiveTypes';
import { estadosDiasIntensivo, hoyMadridIso, siguientePasoIntensivo } from '../features/intensivos/intensivoPasos';
import { AbrirApartado, ApartadosCurso, CabeceraCurso, CabeceraIntensivos, CierrePlegado, LoSiguiente, NuevoCurso, TablaAsistencia, TarjetaCurso, type Apartado } from '../features/intensivos/CursosIntensivo';
import { cursoMasCercano, momentoCurso, nombreMes, ordenarCursos, panelDelPaso, textoFechas, textoHora, type PanelCurso } from '../features/intensivos/cursosIntensivoLogic';
import { tomarIrANovedades, useNovedadesIntensivos } from '../features/intensivos/novedadesIntensivos';
import { codigoNivel } from '../features/intensivos/gruposFijosLogic';
import { nombreTablero } from '../features/agenda/GruposTableroAgenda';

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
    botonPasoIntensivo, botonPeligro, botonPeligroMini, botonPrincipal: botonPrincipalApp, botonSecundario, buscador,
    busquedaAlumnoIntensivo, busquedaIntensivos, cabeceraPantalla,
    calcularFechasCuatroSesionesIntensivo, cargando, cargarIntensivos, cambiarEstadoIntensivoCurso, cerrarPanelesIntensivo,
    chipResumenCursoIntensivo, claveGrupoRecomendado, codigoNivelPorId,
    crearCuatroSesionesIntensivo, crearGrupoDesdeRecomendacion,
    crearTodosGruposDesdeRecomendacionIntensivo, crearGrupoNormalIntensivo,
    generarPlantillaCuatroDiasIntensivo,
    crearPlantillaCuatroDiasIntensivo,
    abrirGestionOperativaIntensivoDia,
    abrirIntensivoDiaEnEntrenamientosApp, ejecutarFuncionConRespuesta, recomendacionesGrupoIntensivo, setError,
    destinoAlumnoRecomendado, diaActivoIntensivoId,
    diaAsistenciaSeleccionadoId, diaEditandoIntensivoId,
    diaIntensivoInicial, diasDelIntensivo, eliminarRecuperacionIntensivo, entrenadores,
    entrenadoresApoyoPorGrupoRecomendado, entrenadoresDisponiblesDiaIntensivo,
    entrenadoresPorGrupoRecomendado, error, esVistaMovilApp,
    enfocarElementoApp, estiloBadgePistaApp, estiloGrupoPorPistaApp,
    etiquetaPistaVisualApp, etiquetaSuperior, filtroIntensivos,
    formDiaIntensivo, formGrupoIntensivo, temporadaActivaCierre, formatearAlumnoListadoOperativo, formatearFecha, formatearObservaciones,
    generarMásDesdeAsistencias,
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
    setFiltroIntensivos, setMesIntensivos, setFormDiaIntensivo, setFormGrupoIntensivo,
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

  // El mismo verde que el resto de la pantalla.
  const botonPrincipal: React.CSSProperties = { ...botonPrincipalApp, background: '#047857', borderColor: '#047857', boxShadow: 'none' };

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
              <strong>Dónde puede recuperar, mejor opción primero</strong>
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
                  {propuesta.total_alumnos}/{propuesta.capacidad_max} niños · {propuesta.plazas_libres === 1 ? '1 plaza libre' : `${propuesta.plazas_libres} plazas libres`}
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


  const novedades = useNovedadesIntensivos();
  const hoy = hoyMadridIso();
  const estaCerrado = (curso: IntensivoApp) => /cerrado|finalizado|cancelado/i.test(String(curso.estado || ''));
  // Con un curso abierto solo se ve ese, aunque sea de otro mes o no pase el filtro.
  const cursoAbierto: IntensivoApp | undefined = intensivos.find((curso: IntensivoApp) => curso.intensivo_id === intensivoCursoAbiertoId);
  const cursosVisibles: IntensivoApp[] = cursoAbierto ? [cursoAbierto] : ordenarCursos(intensivosFiltrados as IntensivoApp[], estaCerrado);
  const masCercano = cursosVisibles.length === 0 && mesIntensivos && filtroIntensivos === 'todos' && !busquedaIntensivos ? cursoMasCercano(intensivos as IntensivoApp[], mesIntensivos) : null;
  const ultimoDia = ctx.intensivoDias[ctx.intensivoDias.length - 1];

  const crearCurso = (nombre: string, lugar: string): Promise<string> =>
    ctx.ejecutarFuncionAuthJson('crear_intensivo_app', { p_temporada_nombre: '', p_nombre: nombre, p_lugar: lugar, p_estado: 'Abierto' });
  const crearDia = (id: string, fecha: string, inicio: string, fin: string) =>
    ctx.ejecutarFuncion('crear_dia_intensivo_app', { p_intensivo_id: id, p_fecha: fecha, p_hora_inicio: inicio, p_hora_fin: fin });

  function abrirCurso(curso: IntensivoApp, panel: PanelCurso) {
    setMostrarFormularioIntensivo(false);
    cerrarPanelesIntensivo();
    setIntensivoCursoAbiertoId(curso.intensivo_id);
    abrirPanelIntensivo(curso, panel);
    // Después del desplazamiento que hace el panel al abrirse: al entrar se ve el curso desde arriba.
    enfocarElementoApp(`intensivo-curso-${curso.intensivo_id}`, { espera: 160, block: 'start' });
  }

  function volverALista() {
    const id = intensivoCursoAbiertoId;
    cerrarPanelesIntensivo();
    setIntensivoCursoAbiertoId(null);
    enfocarElementoApp(`intensivo-curso-${id}`, { espera: 60, block: 'center' });
  }

  return (
        <section className="iv">
          {!cursoAbierto && (
            <CabeceraIntensivos
              mes={mesIntensivos}
              meses={opcionesMesIntensivos(mesIntensivos)}
              ponerMes={setMesIntensivos}
              filtro={filtroIntensivos}
              ponerFiltro={setFiltroIntensivos}
              busqueda={busquedaIntensivos}
              ponerBusqueda={setBusquedaIntensivos}
              creando={mostrarFormularioIntensivo}
              alternarCrear={() => setMostrarFormularioIntensivo(!mostrarFormularioIntensivo)}
              soloLectura={avisoNuevos.soloLectura}
            />
          )}
          {!cursoAbierto && mostrarFormularioIntensivo && (
            <NuevoCurso
              temporada={temporadaActivaCierre || ''}
              lugar={intensivoInicial().lugar}
              horas={{
                inicio: String(ultimoDia?.hora_inicio || diaIntensivoInicial().hora_inicio).slice(0, 5),
                fin: String(ultimoDia?.hora_fin || diaIntensivoInicial().hora_fin).slice(0, 5),
              }}
              crearCurso={crearCurso}
              crearDia={crearDia}
              alTerminar={async (id, primerDia) => {
                setMostrarFormularioIntensivo(false);
                setFiltroIntensivos('todos');
                if (primerDia) setMesIntensivos(primerDia.slice(0, 7));
                await cargarIntensivos();
                cerrarPanelesIntensivo();
                setIntensivoCursoAbiertoId(id);
              }}
              alFallar={setError}
            />
          )}
          {!cursoAbierto && <IntensivosSinCrear
            soloLectura={avisoNuevos.soloLectura}
            cursos={intensivos}
            dias={cargando ? [] : ctx.intensivoDias}
            lugar={intensivoInicial().lugar}
            crearCurso={crearCurso}
            crearDia={crearDia}
            anadirNino={(id, alumnoId) =>
              ejecutarFuncionConRespuesta('añadir_alumno_intensivo_app', { p_intensivo_id: id, p_alumno_id: alumnoId })
            }
            alTerminar={async (primerDia) => {
              setFiltroIntensivos('todos');
              setMesIntensivos(primerDia.slice(0, 7));
              await cargarIntensivos();
            }}
          />}
          {/* Siempre puesto: es quien vuelve a leer AimHarder. Los cursos a la vista llevan su aviso en su tarjeta. */}
          <IntensivosNuevosAviso {...avisoNuevos} ocultarIds={(cursoAbierto ? intensivos : cursosVisibles).map((curso: IntensivoApp) => curso.intensivo_id)} />

          {cargando && intensivos.length === 0 && <p className="iv-nota">Cargando intensivos…</p>}

          {!cargando && cursosVisibles.length === 0 && (!error || intensivos.length > 0) && (
            <article className="iv-caja iv-panel">
              <h3 className="iv-titulo">{mesIntensivos ? `No hay cursos en ${nombreMes(mesIntensivos)}` : 'No hay cursos'}</h3>
              {masCercano?.fecha_inicio ? (
                <button type="button" className="iv-enlace" onClick={() => setMesIntensivos(String(masCercano.fecha_inicio).slice(0, 7))}>
                  Ver {masCercano.intensivo}, en {nombreMes(String(masCercano.fecha_inicio).slice(0, 7))}
                </button>
              ) : (filtroIntensivos !== 'todos' || busquedaIntensivos) ? (
                <button type="button" className="iv-enlace" onClick={() => { setFiltroIntensivos('todos'); setBusquedaIntensivos(''); }}>Quitar la búsqueda</button>
              ) : null}
            </article>
          )}

          <section className={cursoAbierto ? undefined : 'iv-lista'}>
            {cursosVisibles.map((intensivo) => {
              const esCerrado = estaCerrado(intensivo);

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
              const fechas = textoFechas(diasIntensivo);
              const hora = textoHora(diasIntensivo);
              const momento = momentoCurso(diasIntensivo, esCerrado, hoy);
              const empezado = diasIntensivo.some((dia: IntensivoDiaApp) => dia.fecha.slice(0, 10) <= hoy);
              const estadosDias = estadosDiasIntensivo(diasIntensivo, (diaId: string) => gruposNormalesDelDiaIntensivo(diaId), hoy);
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
              const hacerPaso = (abrirPanel: (panel: PanelCurso) => void) => {
                if (paso.tipo === 'abrir_dia') cursoIntensivoAgenda.abrirDia(paso.diaId);
                else abrirPanel(panelDelPaso(paso.tipo));
              };

              if (!cursoAbierto) {
                return (
                  <TarjetaCurso
                    key={intensivo.intensivo_id}
                    id={`intensivo-curso-${intensivo.intensivo_id}`}
                    nombre={intensivo.intensivo}
                    fechas={fechas}
                    hora={hora}
                    momento={momento}
                    ninos={alumnosInscritosIntensivo.length}
                    estados={estadosDias}
                    paso={esCerrado ? null : paso}
                    abrir={() => abrirCurso(intensivo, esCerrado ? 'diplomas' : panelDelPaso(paso.tipo))}
                    abrirDia={cursoIntensivoAgenda.abrirDia}
                    verGrupos={() => abrirCurso(intensivo, 'grupos')}
                    hacerPaso={() => hacerPaso((panel) => abrirCurso(intensivo, panel))}
                  >
                    <IntensivosNuevosAviso {...avisoNuevos} soloIntensivoId={intensivo.intensivo_id} enTarjeta />
                  </TarjetaCurso>
                );
              }

              const abierto: PanelCurso | '' = formularioDiaAbierto
                ? 'dias'
                : gestorAlumnosAbierto
                  ? 'alumnos'
                  : gestorGruposAbierto
                    ? 'grupos'
                    : gestorAsistenciaAbierto || gestorMásAbierto
                      ? 'asistencia'
                      : gestorDiplomasAbierto
                        ? 'diplomas'
                        : '';
              const abrir = (panel: PanelCurso) => {
                if (abierto !== panel) abrirPanelIntensivo(intensivo, panel);
              };
              const porAtender =
                (novedades.nuevos.find((n) => n.intensivoId === intensivo.intensivo_id)?.nuevos.length || 0) +
                novedades.cancelados.filter((c) => c.intensivoId === intensivo.intensivo_id).length;
              const apartados: Apartado[] = [
                { panel: 'alumnos', titulo: 'Niños', aviso: porAtender },
                { panel: 'grupos', titulo: 'Grupos', hecho: estadosDias.length > 0 && estadosDias.every((e) => e.estado === 'hecho' || e.estado === 'publicado') },
                { panel: 'asistencia', titulo: 'Faltas', aviso: recuperacionesPendientesIntensivo },
                { panel: 'diplomas', titulo: 'Cierre', hecho: esCerrado },
              ];

              return (
                <article key={intensivo.intensivo_id} id={`intensivo-curso-${intensivo.intensivo_id}`} className="iv-curso">
                  <AbrirApartado
                    abierto={Boolean(abierto)}
                    abrir={() => abrir(esCerrado ? 'diplomas' : panelDelPaso(paso.tipo))}
                    volver={volverALista}
                  />
                  <CabeceraCurso
                    nombre={intensivo.intensivo}
                    fechas={fechas}
                    hora={hora}
                    lugar={intensivo.lugar}
                    momento={momento}
                    ninos={alumnosInscritosIntensivo.length}
                    estados={estadosDias}
                    volver={() => { tomarIrANovedades(); volverALista(); }}
                    abrirDia={cursoIntensivoAgenda.abrirDia}
                    verGrupos={() => abrir('grupos')}
                    cambiarFechas={() => abrir('dias')}
                    eliminar={() => void borrarIntensivoCompleto(intensivo)}
                    soloLectura={avisoNuevos.soloLectura}
                  />
                  <div className="iv-caja iv-panel">
                    {/* Si lo siguiente se hace en el apartado que ya está abierto, no se repite. */}
                    {!esCerrado && (paso.tipo === 'abrir_dia' || paso.tipo === 'al_dia' || panelDelPaso(paso.tipo) !== abierto) && (
                      <LoSiguiente paso={paso} hacer={() => hacerPaso(abrir)} />
                    )}
                    {/* El identificador va aquí para que, al cambiar de apartado, los botones sigan a la vista. */}
                    <ApartadosCurso id={`intensivo-panel-activo-${intensivo.intensivo_id}`} apartados={apartados} abierto={abierto} abrir={abrir} />

                  {formularioDiaAbierto && (
                    <div className="iv-panel">
                      <h3 className="iv-titulo">Fechas del curso</h3>
                      <p className="iv-nota">Temporada {intensivo.temporada}</p>

                      {diasIntensivo.length < 4 && <article style={miniTarjetaBlanca}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <div>
                            <h4 style={{ margin: 0 }}>Crear los 4 días de una vez</h4>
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
                            {mostrarPlantillaCuatroSesionesIntensivoId === intensivo.intensivo_id ? 'Cerrar' : 'Elegir fechas'}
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
                                Primer día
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
                                <strong>Se crearán estos 4 días:</strong>
                                <ol style={{ margin: '8px 0 0 20px', padding: 0 }}>
                                  {calcularFechasCuatroSesionesIntensivo(plantillaCuatroSesionesIntensivo.fechaInicio, plantillaCuatroSesionesIntensivo.tipo).map((fecha, indice) => (
                                    <li key={`${intensivo.intensivo_id}-previa-${fecha}`}>
                                      Día {indice + 1}: {formatearFecha(fecha)} · {plantillaCuatroSesionesIntensivo.horaInicio}-{plantillaCuatroSesionesIntensivo.horaFin}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}

                            <button
                              onClick={() => crearCuatroSesionesIntensivo(intensivo)}
                              style={{ ...botonPrincipal, marginTop: 12 }}
                            >
                              Crear estos 4 días
                            </button>
                          </div>
                        )}
                      </article>}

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
                                {gruposDia.length === 0 ? 'Sin grupos' : gruposDia.length === 1 ? '1 grupo' : `${gruposDia.length} grupos`}
                              </p>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <button
                                  onClick={() => {
                                    prepararEdicionDiaIntensivo(dia);
                                    enfocarElementoApp('intensivo-editar-dia', { espera: 60, block: 'start' });
                                  }}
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

                      <h3 id="intensivo-editar-dia" className="iv-titulo" style={{ scrollMarginTop: 90 }}>{diaEditandoActual ? `Cambiar el día ${diaEditandoActual.numero_dia}` : 'Añadir un día suelto'}</h3>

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
                          {diaEditandoActual ? 'Cancelar' : 'Limpiar'}
                        </button>
                      </div>
                      <p className="iv-nota">Los días se ordenan solos por fecha. Si cambias una, conserva sus grupos y sus reportes.</p>
                    </div>
                  )}

                  {gestorAlumnosAbierto && (
                    <div className="iv-panel">
                      <IntensivosNuevosAviso {...avisoNuevos} soloIntensivoId={intensivo.intensivo_id} />

                      {!avisoNuevos.soloLectura && (
                      <details className="iv-mas" open={volcadoAbierto}>
                        <summary>Añadir niños a mano</summary>
                        <div>
                      <div style={gridFormulario}>
                        <label style={labelCampo}>
                          Buscar niño con ficha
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
                          Niño
                          <select
                            value={alumnoSeleccionadoIntensivoId}
                            onChange={(e) =>
                              setAlumnoSeleccionadoIntensivoId(e.target.value)
                            }
                            style={selectCampo}
                          >
                            <option value="">Elige un niño</option>
                            {alumnosDisponiblesIntensivo.map((alumno) => (
                              <option key={alumno.alumno_id} value={alumno.alumno_id}>
                                {alumno.alumno}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => añadirAlumnoAIntensivo(intensivo)}
                          style={botonPrincipal}
                        >
                          Añadir al curso
                        </button>
                      </div>
                      {/* Repuesto para cuando AimHarder no se pueda leer (solo se leen los próximos 13 días). */}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
                          {volcadoAbierto ? 'Cerrar listado' : 'Pegar un listado'}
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
                        </div>
                      </details>
                      )}
                      {alumnosInscritosIntensivo.length === 0 && (
                        <p className="iv-nota">
                          Todavía no hay niños en el curso. Los apuntados en AimHarder salen aquí solos.
                        </p>
                      )}

                      <div className="iv-fichas">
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
                            <details name={`intensivo-alumnos-${intensivo.intensivo_id}`} key={registro.intensivo_alumno_id}>
                              <summary>
                                <span>
                                  <b>{nombreTablero(registro.alumno)}</b>
                                  {tieneRecuperacionPendiente ? (
                                    <small className="is-ojo">Tiene {recuperacionesAlumno.length === 1 ? 'un día' : `${recuperacionesAlumno.length} días`} por recuperar</small>
                                  ) : (
                                    <small>
                                      {[
                                        edadFicha !== null && edadFicha !== undefined ? `${Math.floor(Number(edadFicha))} años` : '',
                                        empezado ? `vino ${diasPresentes} de ${totalDias || 4}` : '',
                                        empezado && diasAusentes > 0 ? `faltó ${diasAusentes}` : '',
                                        finalizado ? 'nivel confirmado' : '',
                                      ].filter(Boolean).join(' · ')}
                                    </small>
                                  )}
                                </span>
                                <em className={codigoNivel(nivelFinal) ? undefined : 'is-sin'}>{codigoNivel(nivelFinal).replace('INICIACION', 'Iniciación') || 'Sin nivel'}</em>
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
                              </summary>

                              <div className="iv-ficha">
                                <dl className="iv-datos">
                                  <dt>Pista</dt><dd>{pistaUsada}</dd>
                                  {empezado && <><dt>Asistencia</dt><dd>{diasPresentes} de {totalDias || 4} días{diasPendientes > 0 ? ` · ${diasPendientes} pendientes` : ''}</dd></>}
                                  {empezado && <><dt>Reportes</dt><dd>{totalReportes} de {totalDias || 4}</dd></>}
                                  {empezado && <><dt>Evaluación</dt><dd>{resumenFinalAlumno?.estado_diploma || 'Pendiente'}</dd></>}
                                  {(resumenFinalAlumno?.recomendacion_siguiente_paso || registro.recomendacion_siguiente_paso) && (
                                    <><dt>Después del curso</dt><dd>{resumenFinalAlumno?.recomendacion_siguiente_paso || registro.recomendacion_siguiente_paso}</dd></>
                                  )}
                                </dl>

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
                                    label="Cambiar nivel"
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
                                    label="De dónde sale el nivel"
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
                                    Ver ficha e historial
                                  </button>

                                  <button
                                    onClick={() => quitarAlumnoDeIntensivo(registro)}
                                    style={botonPeligro}
                                  >
                                    Quitar del curso
                                  </button>
                                </div>
                              </div>
                            </details>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(gestorAsistenciaAbierto || gestorMásAbierto) && (
                    <div className="iv-panel">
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

                      {(() => {
                        // Si dejó el curso, los días de después no le cuentan.
                        const bajas = new Map(cursoIntensivoAgenda.inscritos(intensivo.intensivo_id).map((n) => [n.alumno_id, n.baja] as const));
                        const faltasMarcadas: any[] = [];
                        alumnosInscritosIntensivo.forEach((alumnoIntensivo) => {
                          const resumenAlumno = resumenAlumnoIntensivo(alumnoIntensivo.alumno_id);
                          const baja = bajas.get(alumnoIntensivo.alumno_id);
                          diasIntensivo.forEach((dia) => {
                            if (baja && dia.fecha >= baja) return;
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

                        const filas = alumnosInscritosIntensivo.map((alumnoIntensivo) => {
                          const baja = bajas.get(alumnoIntensivo.alumno_id);
                          const celdas = diasIntensivo.map((dia) => {
                            const estado = asistenciasDelIntensivoDia(intensivo.intensivo_id, dia.intensivo_dia_id).find((a) => a.alumno_id === alumnoIntensivo.alumno_id)?.estado || '';
                            return {
                              diaId: dia.intensivo_dia_id,
                              estado: baja && dia.fecha >= baja
                                ? ('fuera' as const)
                                : ['NO_PRESENTADO', 'BAJA_AVISADA'].includes(estado)
                                  ? ('falto' as const)
                                  : ['PRESENTE', 'LLEGA_TARDE'].includes(estado)
                                    ? ('vino' as const)
                                    : ('pendiente' as const),
                            };
                          });
                          const cuantas = celdas.filter((c) => c.estado === 'falto').length;
                          return {
                            alumnoId: alumnoIntensivo.alumno_id,
                            nombre: nombreTablero(alumnoIntensivo.alumno),
                            detalle: baja ? `Dejó el curso el ${formatearFecha(baja)}` : cuantas ? `${cuantas} ${cuantas === 1 ? 'falta' : 'faltas'}` : 'Sin faltas',
                            celdas,
                          };
                        });
                        const hayAsistencia = empezado || filas.some((f) => f.celdas.some((c) => c.estado === 'falto'));
                        const porRecuperar = recuperacionesActivasIntensivo.length + faltasMarcadas.length;
                        return (
                          <>
                            {porRecuperar > 0 && <h3 className="iv-titulo">Por recuperar ({porRecuperar})</h3>}
                            {recuperacionesActivasIntensivo.map((registro) => tarjetaRecuperacionInteligente(registro, false))}
                            {faltasMarcadas.map((registro) => (
                              <div key={`falta-directa-${registro.key}`} className="iv-ojo">
                                <strong>{nombreTablero(registro.alumno)}</strong><br />
                                Faltó el día {registro.dia.numero_dia}, {formatearFecha(registro.dia.fecha)} · Nivel {registro.nivel} · Pista {registro.pista}
                              </div>
                            ))}
                            {hayAsistencia && filas.length > 0 && diasIntensivo.length > 0 ? (
                              <>
                                {porRecuperar === 0 && <p className="iv-aldia">No hay nada por recuperar.</p>}
                                <h3 className="iv-titulo">Asistencia</h3>
                                <TablaAsistencia dias={diasIntensivo.map((dia) => ({ id: dia.intensivo_dia_id, numero: dia.numero_dia, fecha: dia.fecha }))} filas={filas} />
                                <p className="iv-nota">La asistencia se marca en Entrenamientos o en la vista del entrenador. Cada falta crea sola su recuperación.</p>
                              </>
                            ) : (
                              <p className="iv-nota">
                                {diasIntensivo.length === 0
                                  ? 'Primero añade los días del curso.'
                                  : filas.length === 0
                                    ? 'Este curso todavía no tiene niños.'
                                    : 'El curso no ha empezado. Cuando alguien falte, aquí verás qué días puede recuperar.'}
                              </p>
                            )}
                          </>
                        );
                      })()}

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

                  {gestorGruposAbierto && (
                    <div className="iv-panel">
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
                      {!avisoNuevos.soloLectura && (
                        <button
                          type="button"
                          className="iv-enlace"
                          onClick={() => {
                            abrir('alumnos');
                            setMostrarVolcadoIntensivoId(intensivo.intensivo_id);
                          }}
                        >
                          Añadir niños a mano
                        </button>
                      )}
                    </div>
                  )}

                  {gestorDiplomasAbierto && (
                    <div className="iv-panel">
                      <CierrePlegado plegado={momento.tipo === 'antes' || momento.tipo === 'sin_fechas'}>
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
                          border: `${activo ? 2 : 1.5}px solid ${activo ? '#047857' : '#e2e8f0'}`,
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
                            {momento.tipo === 'en_marcha' && (
                              <p className="iv-ojo">Esto se hace al terminar el curso. Todavía quedan días por dar.</p>
                            )}
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: esVistaMovilApp ? '1fr' : 'repeat(3, minmax(0, 1fr))',
                                gap: 10,
                                margin: '0 0 14px',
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
                                    ? 'El curso está finalizado.'
                                    : nivelesListos
                                      ? 'Cuando hayas enviado los informes, finaliza el curso.'
                                      : 'Se activa cuando estén todos los niveles confirmados.'}
                                </span>
                                {esCerrado ? (
                                  <button type="button" onClick={() => cambiarEstadoIntensivoCurso(intensivo, 'Abierto')} style={botonSecundario}>
                                    Reabrir el curso
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!nivelesListos}
                                    onClick={() => cambiarEstadoIntensivoCurso(intensivo, 'Cerrado')}
                                    style={{ ...botonSecundario, opacity: nivelesListos ? 1 : 0.5 }}
                                  >
                                    Finalizar el curso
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
                      </CierrePlegado>
                    </div>
                  )}

                  </div>
                </article>
              );
            })}
          </section>
        </section>
  );
}
