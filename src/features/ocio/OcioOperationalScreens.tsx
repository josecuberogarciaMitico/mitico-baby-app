import React from 'react';
import { OcioCabecera, OcioSegmentos, botonOcio, chipOcio, filaOcio, selectOcio, tarjetaOcio } from './OcioUI';
import { OcioRelocationRecommender } from './OcioRelocationRecommender';
import { OcioWeekPreparationPanel } from './OcioWeekPreparationPanel';
import { abrirFichaAlumno } from '../students/studentFichaStore';

type OcioOperationalScreenProps = {
  ctx: Record<string, any>;
};

export function OcioReviewScreen({ ctx }: OcioOperationalScreenProps) {
  const {
    agendaCabeceraLinea,
    asignarAlumnoGrupoOcio,
    botonPrincipal,
    botonSecundario,
    busquedaRevisionOcio,
    cabeceraPantallaMovil,
    cargarOcioAlumnos,
    cargarOcioCambios,
    cargarOcioGrupos,
    destinoRevisionOcio,
    etiquetaSuperior,
    filtroRevisionOcio,
    gridFormulario,
    gridResumenInicio,
    horaCorta,
    inputCampo,
    labelCampo,
    miniBadge,
    miniBadgeVerde,
    ocioGrupos,
    ocioRevisionBase,
    ocioRevisionFiltrada,
    pantalla,
    renderAyudaRapidaPantallaApp,
    selectCampo,
    setBusquedaRevisionOcio,
    setDestinoRevisionOcio,
    setFiltroRevisionOcio,
    tarjeta,
    tarjetaEntrenadorMovil,
    tarjetaInicioAlerta,
    tarjetaInicioRojo,
    tarjetaMovilVacia,
  } = ctx;

  return (
    <>
      {pantalla === 'revisionOcio' && (() => {
        // 03/12 (Jose: «está viejo»): mismo estilo que Grupos estables. Los tres contadores
        // son ahora los filtros (antes: tarjetas + desplegable aparte). Misma lógica.
        const cuenta = {
          cambios: ocioRevisionBase.filter((alumno) => alumno.necesita_cambio_revision).length,
          sin_grupo: ocioRevisionBase.filter((alumno) => alumno.sin_grupo_revision).length,
          sin_reportes: ocioRevisionBase.filter((alumno) => alumno.sin_reportes_revision).length,
        };
        return (
          <section style={{ display: 'grid', gap: 14 }}>
            <OcioCabecera
              titulo="Revisión de grupos"
              subtitulo="Niños que pueden necesitar cambio de grupo, sin grupo estable o sin reportes."
              ayuda={renderAyudaRapidaPantallaApp()}
            >
              <button
                type="button"
                onClick={() => {
                  cargarOcioAlumnos();
                  cargarOcioGrupos();
                  cargarOcioCambios();
                }}
                style={botonOcio('claro')}
              >
                ↻ Actualizar
              </button>
            </OcioCabecera>

            <OcioSegmentos
              valor={filtroRevisionOcio}
              onCambio={(v) => setFiltroRevisionOcio(v as any)}
              opciones={[
                { valor: 'cambios', titulo: 'Posibles cambios', detalle: String(cuenta.cambios), tono: cuenta.cambios ? 'naranja' : undefined },
                { valor: 'sin_grupo', titulo: 'Sin grupo', detalle: String(cuenta.sin_grupo), tono: cuenta.sin_grupo ? 'rojo' : undefined },
                { valor: 'sin_reportes', titulo: 'Sin reportes', detalle: String(cuenta.sin_reportes), tono: cuenta.sin_reportes ? 'naranja' : undefined },
                { valor: 'todos', titulo: 'Todos', detalle: String(ocioRevisionBase.length) },
              ]}
            />

            <input
              type="search"
              value={busquedaRevisionOcio}
              onChange={(e) => setBusquedaRevisionOcio(e.target.value)}
              placeholder="Buscar por nombre, nivel o grupo…"
              aria-label="Buscar"
              style={{ ...selectOcio, padding: '12px 14px', fontWeight: 600 }}
            />

            <div style={{ display: 'grid', gap: 10 }}>
              {ocioRevisionFiltrada.length === 0 ? (
                <article style={{ ...tarjetaOcio, color: '#64748b' }}>No hay alumnos en este filtro.</article>
              ) : (
                ocioRevisionFiltrada.map((alumno) => (
                  <article key={alumno.alumno_id} style={{ ...tarjetaOcio, gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span style={chipOcio('verde')}>{alumno.nivel_usado || alumno.nivel || '–'}</span>
                      <strong style={{ flex: 1, minWidth: 160, fontSize: 15 }}>{alumno.alumno}</strong>
                      <span style={chipOcio(alumno.recomendacion_revision === 'OK' ? 'verde' : 'naranja')}>
                        {alumno.recomendacion_revision}
                      </span>
                    </div>
                    <div style={{ color: '#64748b', fontSize: 13 }}>
                      Grupo actual: <b style={{ color: '#0f172a' }}>{alumno.grupo_estable || 'Sin grupo'}</b>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <select
                        value={destinoRevisionOcio[alumno.alumno_id] || ''}
                        aria-label={`Grupo destino para ${alumno.alumno}`}
                        onChange={(e) =>
                          setDestinoRevisionOcio({
                            ...destinoRevisionOcio,
                            [alumno.alumno_id]: e.target.value,
                          })
                        }
                        style={{ ...selectOcio, flex: 1, minWidth: 200 }}
                      >
                        <option value="">Mover a…</option>
                        {ocioGrupos.map((grupo) => (
                          <option key={grupo.grupo_id} value={grupo.grupo_id}>
                            {grupo.nombre_grupo} · {grupo.dia_semana} {horaCorta(grupo.hora_inicio)} · {grupo.total_alumnos} niños
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => asignarAlumnoGrupoOcio(alumno.alumno_id, destinoRevisionOcio[alumno.alumno_id])}
                        disabled={!destinoRevisionOcio[alumno.alumno_id]}
                        style={{ ...botonOcio('principal'), opacity: destinoRevisionOcio[alumno.alumno_id] ? 1 : 0.45 }}
                      >
                        Aplicar cambio
                      </button>
                      <button type="button" onClick={() => abrirFichaAlumno(alumno.alumno_id)} style={botonOcio()}>
                        Ficha
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        );
      })()}

    </>
  );
}

export function OcioChangesScreen({ ctx }: OcioOperationalScreenProps) {
  const {
    abrirFormularioCambioOcio,
    agendaBloqueBlanco,
    agendaCabeceraLinea,
    agendaHeroOcio,
    agendaVacio,
    anioInicioTemporadaAgenda,
    avisoCompleto,
    avisoNeutral,
    botonPeligroMini,
    botonPrincipal,
    botonSecundario,
    cambiosOcioSemana,
    capitalizarPrimera,
    cargarOcioAlumnos,
    cargarOcioCambios,
    cargarOcioGrupos,
    eliminarCambioPuntualOcio,
    etiquetaSuperior,
    fechaCambioOcioPorDia,
    formatearFecha,
    gridFormulario,
    gridResumenInicio,
    guardarCambioPuntualOcio,
    horaCorta,
    horarioTurnoOcio,
    labelCampo,
    limpiarFormularioCambioOcio,
    mesAgendaActivo,
    mesesAgenda,
    miniTarjetaBlanca,
    mostrarFormularioOcioCambio,
    nombreMesAgendaDesdeClave,
    ocioAlumnoCambioSeleccionado,
    ocioAlumnos,
    ocioCambioForm,
    ocioRevisionBase,
    opcionesTemporadaAgenda,
    panelRevisionIntegradaOcio,
    pantalla,
    rangoSemanaAgenda,
    renderAyudaRapidaPantallaApp,
    selectCampo,
    semanaActualAgenda,
    semanaAgendaActiva,
    semanasAgenda,
    setAnioInicioTemporadaAgenda,
    setMesAgenda,
    setOcioCambioForm,
    setPantalla,
    setSemanaAgendaInicio,
    summaryChuletaApp,
    tarjeta,
    textareaCampo,
    textoSinAcentosGrupoApp,
  } = ctx;

  return (
    <>
      {pantalla === 'ocioCambios' && (
        <section style={{ display: 'grid', gap: 18 }}>
          <OcioCabecera
            titulo="Cambios puntuales"
            subtitulo="Un niño que esta semana entrena otro día u otro grupo, sin tocar su grupo estable."
            ayuda={renderAyudaRapidaPantallaApp()}
          >
            <button type="button" onClick={() => abrirFormularioCambioOcio()} style={botonOcio('principal')}>
              + Cambio puntual
            </button>
            <button
              type="button"
              onClick={() => {
                cargarOcioAlumnos();
                cargarOcioGrupos();
                cargarOcioCambios();
              }}
              style={botonOcio('claro')}
            >
              ↻ Actualizar
            </button>
          </OcioCabecera>

          {/* 03/12: selector de semana compacto (antes: tarjeta con tres campos con etiqueta). */}
          <article style={{ ...tarjetaOcio, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>📅 Semana</strong>
            <select
              value={semanaAgendaActiva}
              onChange={(e) => setSemanaAgendaInicio(e.target.value)}
              aria-label="Semana (lunes a domingo)"
              style={{ ...selectOcio, flex: '2 1 220px' }}
            >
              {semanasAgenda.map((semana) => (
                <option key={semana} value={semana}>
                  {rangoSemanaAgenda(semana)}
                </option>
              ))}
            </select>
            <select
              value={mesAgendaActivo}
              onChange={(e) => {
                setMesAgenda(e.target.value);
                setSemanaAgendaInicio('');
              }}
              aria-label="Mes"
              style={{ ...selectOcio, flex: '1 1 130px' }}
            >
              {mesesAgenda.map((mes) => (
                <option key={mes} value={mes}>
                  {capitalizarPrimera(nombreMesAgendaDesdeClave(mes))}
                </option>
              ))}
            </select>
            <select
              value={anioInicioTemporadaAgenda}
              onChange={(e) => {
                setAnioInicioTemporadaAgenda(Number(e.target.value));
                setSemanaAgendaInicio('');
              }}
              aria-label="Temporada"
              style={{ ...selectOcio, flex: '0 1 120px' }}
            >
              {opcionesTemporadaAgenda.map((anio) => (
                <option key={anio} value={anio}>
                  {anio}/{anio + 1}
                </option>
              ))}
            </select>
          </article>

          {mostrarFormularioOcioCambio && (
            <article style={{ ...tarjetaOcio, border: '2px solid #16a34a' }}>
              <h3 style={{ marginTop: 0 }}>
                {ocioCambioForm.id
                  ? 'Modificar cambio puntual'
                  : 'Nuevo cambio puntual'}
              </h3>
              <div style={gridFormulario}>
                <label style={labelCampo}>
                  Alumno
                  <select
                    value={ocioCambioForm.alumnoId}
                    onChange={(e) =>
                      setOcioCambioForm({
                        ...ocioCambioForm,
                        alumnoId: e.target.value,
                        diaDestino: '',
                        grupoDestinoId: '',
                        fecha: '',
                      })
                    }
                  >
                    <option value="">Seleccionar alumno</option>
                    {ocioAlumnos
                      .slice()
                      .sort((a, b) => a.alumno.localeCompare(b.alumno))
                      .map((alumno) => (
                        <option
                          key={`cambio-alumno-${alumno.alumno_id}`}
                          value={alumno.alumno_id}
                        >
                          {alumno.alumno} ·{' '}
                          {alumno.grupo_estable || 'Sin grupo'}
                        </option>
                      ))}
                  </select>
                </label>

                <label style={labelCampo}>
                  Día solicitado
                  <select
                    value={ocioCambioForm.diaDestino}
                    onChange={(e) => {
                      const diaDestino = e.target.value as
                        | ''
                        | 'Jueves'
                        | 'Sábado'
                        | 'Domingo';

                      setOcioCambioForm({
                        ...ocioCambioForm,
                        diaDestino,
                        grupoDestinoId: '',
                        fecha: fechaCambioOcioPorDia(diaDestino),
                      });
                    }}
                  >
                    <option value="">Seleccionar día</option>
                    {(['Jueves', 'Sábado', 'Domingo'] as const)
                      .filter(
                        (dia) =>
                          textoSinAcentosGrupoApp(dia) !==
                          textoSinAcentosGrupoApp(
                            ocioAlumnoCambioSeleccionado?.grupo_dia ||
                              ocioAlumnoCambioSeleccionado?.dia_fijo ||
                              ''
                          )
                      )
                      .map((dia) => (
                        <option key={`cambio-dia-${dia}`} value={dia}>
                          {dia} · {horarioTurnoOcio(dia).inicio}-
                          {horarioTurnoOcio(dia).fin}
                        </option>
                      ))}
                  </select>
                </label>

                <label style={labelCampo}>
                  Motivo / nota interna
                  <textarea
                    value={ocioCambioForm.motivo}
                    onChange={(e) =>
                      setOcioCambioForm({
                        ...ocioCambioForm,
                        motivo: e.target.value,
                      })
                    }
                    style={textareaCampo}
                    placeholder="Ejemplo: viene sábado en vez de domingo esta semana"
                  />
                </label>
              </div>

              {ocioAlumnoCambioSeleccionado && (
                <div style={{ ...avisoNeutral, marginTop: 10 }}>
                  Grupo habitual:{' '}
                  <strong>
                    {ocioAlumnoCambioSeleccionado.grupo_estable ||
                      'Sin grupo estable'}
                  </strong>{' '}
                  ·{' '}
                  {ocioAlumnoCambioSeleccionado.grupo_dia ||
                    ocioAlumnoCambioSeleccionado.dia_fijo ||
                    '-'}{' '}
                  {horaCorta(
                    ocioAlumnoCambioSeleccionado.grupo_hora_inicio ||
                      ocioAlumnoCambioSeleccionado.hora_inicio_fija
                  )}
                  -
                  {horaCorta(
                    ocioAlumnoCambioSeleccionado.grupo_hora_fin ||
                      ocioAlumnoCambioSeleccionado.hora_fin_fija
                  )}
                </div>
              )}



              <OcioRelocationRecommender ctx={ctx} />

              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginTop: 12,
                }}
              >
                <button
                  onClick={guardarCambioPuntualOcio}
                  disabled={
                    !ocioCambioForm.alumnoId ||
                    !ocioCambioForm.diaDestino ||
                    !ocioCambioForm.grupoDestinoId
                  }
                  style={botonOcio('principal')}
                >
                  Confirmar cambio puntual
                </button>
                <button
                  onClick={limpiarFormularioCambioOcio}
                  style={botonOcio()}
                >
                  Cancelar
                </button>
              </div>
            </article>
          )}

          <article style={tarjetaOcio}>
            <div style={agendaCabeceraLinea}>
              <div>
                <h3 style={{ marginTop: 0, marginBottom: 6 }}>
                  Cambios de la semana{' '}
                  {rangoSemanaAgenda(semanaAgendaActiva || semanaActualAgenda)}
                </h3>
                <p style={{ margin: 0, color: '#64748b' }}>
                  Al preparar semana, el alumno sale de su grupo habitual y
                  entra en el grupo destino.
                </p>
              </div>
              <button
                onClick={() => setPantalla('ocioSemana')}
                style={botonOcio()}
              >
                Ir a Preparar semana
              </button>
            </div>

            {cambiosOcioSemana.length === 0 ? (
              <div style={agendaVacio}>
                No hay cambios puntuales para esta semana.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                {cambiosOcioSemana.map((cambio) => (
                  <div
                    key={`cambio-${cambio.reubicacion_id}`}
                    style={{ ...filaOcio, display: 'block' }}
                  >
                    <div style={agendaCabeceraLinea}>
                      <div>
                        <strong>{cambio.alumno}</strong> · Nivel{' '}
                        {cambio.nivel_usado || '-'}
                        <p style={{ margin: '5px 0 0' }}>
                          {formatearFecha(cambio.fecha)} ·{' '}
                          {cambio.grupo_origen || 'Origen'} →{' '}
                          <strong>{cambio.grupo_destino}</strong>
                        </p>
                        <p style={{ margin: '5px 0 0', color: '#64748b' }}>
                          Destino: {cambio.destino_dia_semana || '-'}{' '}
                          {horaCorta(cambio.destino_hora_inicio)}-
                          {horaCorta(cambio.destino_hora_fin)} · Punto{' '}
                          {cambio.destino_punto || '-'}
                        </p>
                        {cambio.motivo && (
                          <p style={{ margin: '5px 0 0', color: '#64748b' }}>
                            {cambio.motivo}
                          </p>
                        )}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          gap: 8,
                          flexWrap: 'wrap',
                          justifyContent: 'flex-end',
                        }}
                      >
                        <button
                          onClick={() => abrirFormularioCambioOcio(cambio)}
                          style={botonOcio()}
                        >
                          Modificar
                        </button>
                        <button
                          onClick={() => eliminarCambioPuntualOcio(cambio)}
                          style={botonOcio('peligro')}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>

          <details style={panelRevisionIntegradaOcio}>
            <summary style={summaryChuletaApp}>
              Revisión de evolución Ocio
            </summary>
            <div style={gridResumenInicio}>
              <div style={{ ...filaOcio, display: 'block' }}>
                <strong>Posibles cambios</strong>
                <br />
                {
                  ocioRevisionBase.filter(
                    (alumno) => alumno.necesita_cambio_revision
                  ).length
                }
              </div>
              <div style={{ ...filaOcio, display: 'block' }}>
                <strong>Sin grupo</strong>
                <br />
                {
                  ocioRevisionBase.filter((alumno) => alumno.sin_grupo_revision)
                    .length
                }
              </div>
              <div style={{ ...filaOcio, display: 'block' }}>
                <strong>Sin reportes</strong>
                <br />
                {
                  ocioRevisionBase.filter(
                    (alumno) => alumno.sin_reportes_revision
                  ).length
                }
              </div>
            </div>
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {ocioRevisionBase
                .filter(
                  (alumno) =>
                    alumno.necesita_cambio_revision ||
                    alumno.sin_grupo_revision ||
                    alumno.sin_reportes_revision
                )
                .slice(0, 6)
                .map((alumno) => (
                  <div key={`rev-int-${alumno.alumno_id}`} style={{ ...filaOcio, display: 'block' }}>
                    <strong>{alumno.alumno}</strong> · Nivel{' '}
                    {alumno.nivel_usado || '-'} ·{' '}
                    {alumno.recomendacion_revision}
                  </div>
                ))}
              {ocioRevisionBase.filter(
                (alumno) =>
                  alumno.necesita_cambio_revision ||
                  alumno.sin_grupo_revision ||
                  alumno.sin_reportes_revision
              ).length === 0 && (
                <div style={avisoCompleto}>
                  Ocio sin avisos importantes ahora mismo.
                </div>
              )}
            </div>
          </details>
        </section>
      )}

    </>
  );
}

export function OcioWeekScreen({ ctx }: OcioOperationalScreenProps) {
  // 03/12: misma cabecera que el resto de Ocio. El panel es el mismo que la pestaña
  // «Preparar semana» de Grupos estables.
  return (
    <section style={{ display: 'grid', gap: 14 }}>
      <OcioCabecera
        titulo="Preparar semana"
        subtitulo="Los grupos de esta semana a partir de los estables, con los cambios puntuales y los entrenadores."
        ayuda={ctx.renderAyudaRapidaPantallaApp?.()}
      />
      <OcioWeekPreparationPanel ctx={ctx} />
    </section>
  );

  const {
    abrirWhatsappSemanaOcio,
    agendaBloqueBlanco,
    agendaCabeceraLinea,
    agendaHero,
    agendaVacio,
    alumnoVieneOcioSemana,
    alumnosGrupoOcioEstable,
    anioInicioTemporadaAgenda,
    avisoCompleto,
    avisoNeutral,
    avisoPendiente,
    botonAsistenciaAusente,
    botonAsistenciaOff,
    botonAsistenciaOk,
    botonPrincipal,
    botonSecundario,
    cambiarAsistenciaOcioSemana,
    cambioEntradaOcio,
    cambiosOcioSemana,
    capitalizarPrimera,
    categoriaOcioGrupo,
    edadOcioAlumnoEnFecha,
    entrenadorSeleccionadoOcioSemana,
    entrenadoresDisponiblesParaTurno,
    fechaGrupoOcioSemana,
    filaAlumnoAsistencia,
    formatearFecha,
    formatearObservaciones,
    gridFormulario,
    gruposOcioDiaSemana,
    horaCorta,
    labelCampo,
    mesAgendaActivo,
    mesesAgenda,
    nombreGrupoSemanalOcio,
    nombreMesAgendaDesdeClave,
    observacionesAutomaticasGrupoOcio,
    ocioGrupos,
    ocioSemanaResultados,
    ocioTurnoVista,
    opcionesTemporadaAgenda,
    pantalla,
    prepararDiaOcioSemana,
    prepararGrupoOcioSemana,
    rangoSemanaAgenda,
    renderAyudaRapidaPantallaApp,
    semanaAgendaActiva,
    semanasAgenda,
    setAnioInicioTemporadaAgenda,
    setMesAgenda,
    setOcioSemanaEntrenadores,
    setPantalla,
    setSemanaAgendaInicio,
    tarjeta,
    trabajoDiarioOcioSemana,
  } = ctx;

  return (
    <>
      {pantalla === 'ocioSemana' && (
        <section style={{ display: 'grid', gap: 18 }}>
          <OcioCabecera
            titulo="Preparar semana"
            subtitulo="Los grupos de esta semana a partir de los estables, con los cambios puntuales y los entrenadores."
            ayuda={renderAyudaRapidaPantallaApp()}
          >
            <button type="button" onClick={() => prepararDiaOcioSemana(ocioTurnoVista)} style={botonOcio('principal')}>
              Preparar {ocioTurnoVista}
            </button>
            <button type="button" onClick={abrirWhatsappSemanaOcio} style={botonOcio('claro')}>
              Ver WhatsApp de la semana
            </button>
          </OcioCabecera>

          {/* 03/12: selector de semana compacto (antes: tarjeta con tres campos con etiqueta). */}
          <article style={{ ...tarjetaOcio, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>📅 Semana</strong>
            <select
              value={semanaAgendaActiva}
              onChange={(e) => setSemanaAgendaInicio(e.target.value)}
              aria-label="Semana (lunes a domingo)"
              style={{ ...selectOcio, flex: '2 1 220px' }}
            >
              {semanasAgenda.map((semana) => (
                <option key={semana} value={semana}>
                  {rangoSemanaAgenda(semana)}
                </option>
              ))}
            </select>
            <select
              value={mesAgendaActivo}
              onChange={(e) => {
                setMesAgenda(e.target.value);
                setSemanaAgendaInicio('');
              }}
              aria-label="Mes"
              style={{ ...selectOcio, flex: '1 1 130px' }}
            >
              {mesesAgenda.map((mes) => (
                <option key={mes} value={mes}>
                  {capitalizarPrimera(nombreMesAgendaDesdeClave(mes))}
                </option>
              ))}
            </select>
            <select
              value={anioInicioTemporadaAgenda}
              onChange={(e) => {
                setAnioInicioTemporadaAgenda(Number(e.target.value));
                setSemanaAgendaInicio('');
              }}
              aria-label="Temporada"
              style={{ ...selectOcio, flex: '0 1 120px' }}
            >
              {opcionesTemporadaAgenda.map((anio) => (
                <option key={anio} value={anio}>
                  {anio}/{anio + 1}
                </option>
              ))}
            </select>
            <p style={{ margin: 0, flexBasis: '100%', color: '#64748b', fontSize: 13 }}>
              Si todavía no has pedido la disponibilidad de los entrenadores, ve a Disponibilidad y manda los turnos antes de asignar entrenador.
            </p>
          </article>

          <article style={tarjetaOcio}>
            <div style={agendaCabeceraLinea}>
              <div>
                <h3 style={{ marginTop: 0, marginBottom: 6 }}>
                  Cambios puntuales de esta semana
                </h3>
                <p style={{ margin: 0, color: '#64748b' }}>
                  Estos cambios se aplican al preparar grupos, al WhatsApp
                  semanal y a la vista entrenador.
                </p>
              </div>
              <button
                onClick={() => setPantalla('ocioCambios')}
                style={botonOcio()}
              >
                Gestionar cambios
              </button>
            </div>
            {cambiosOcioSemana.length === 0 ? (
              <p style={{ marginBottom: 0, color: '#64748b' }}>
                No hay cambios puntuales para la semana seleccionada.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                {cambiosOcioSemana.map((cambio) => (
                  <div
                    key={`cambio-resumen-${cambio.reubicacion_id}`}
                    style={{ ...filaOcio, display: 'block' }}
                  >
                    <strong>{cambio.alumno}</strong> ·{' '}
                    {formatearFecha(cambio.fecha)} ·{' '}
                    {cambio.grupo_origen || 'Origen'} →{' '}
                    {cambio.grupo_destino || 'Destino'}
                    {cambio.motivo ? ` · ${cambio.motivo}` : ''}
                  </div>
                ))}
              </div>
            )}
          </article>

          {ocioGrupos.length === 0 ? (
            <div style={agendaVacio}>
              No hay grupos estables de Ocio. Primero crea grupos en Ocio →
              Grupos estables.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {gruposOcioDiaSemana(ocioTurnoVista).map((grupo) => {
                const fecha = fechaGrupoOcioSemana(grupo);
                const alumnosGrupo = alumnosGrupoOcioEstable(grupo.grupo_id);
                const presentes = alumnosGrupo.filter((alumno) =>
                  alumnoVieneOcioSemana(alumno.alumno_id)
                );
                const observacionesAutoGrupoOcio =
                  observacionesAutomaticasGrupoOcio(presentes);
                const disponibles = entrenadoresDisponiblesParaTurno(
                  fecha,
                  grupo.hora_inicio,
                  grupo.hora_fin
                );
                const entrenadorSeleccionado = entrenadorSeleccionadoOcioSemana(
                  grupo.grupo_id
                );
                const categoria = categoriaOcioGrupo(grupo);

                return (
                  <article
                    key={`ocio-semana-${grupo.grupo_id}`}
                    style={tarjetaOcio}
                  >
                    <div style={agendaCabeceraLinea}>
                      <div>
                        <h3 style={{ margin: 0 }}>
                          {nombreGrupoSemanalOcio(grupo)}
                        </h3>
                        <p style={{ margin: '6px 0 0' }}>
                          {capitalizarPrimera(grupo.dia_semana)}{' '}
                          {formatearFecha(fecha)} ·{' '}
                          {horaCorta(grupo.hora_inicio)}-
                          {horaCorta(grupo.hora_fin)} · {categoria} · Punto{' '}
                          {grupo.punto_encuentro || '-'}
                        </p>
                        <p style={{ margin: '6px 0 0', color: '#64748b' }}>
                          {presentes.length}/{alumnosGrupo.length} vienen esta
                          semana
                        </p>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          gap: 8,
                          flexWrap: 'wrap',
                          justifyContent: 'flex-end',
                        }}
                      >
                        <button
                          onClick={() => prepararGrupoOcioSemana(grupo)}
                          style={botonOcio('principal')}
                        >
                          Preparar grupo
                        </button>
                      </div>
                    </div>

                    <div style={gridFormulario}>
                      <label style={labelCampo}>
                        Entrenador de esta semana
                        <select
                          value={entrenadorSeleccionado}
                          onChange={(e) =>
                            setOcioSemanaEntrenadores((anterior) => ({
                              ...anterior,
                              [grupo.grupo_id]: e.target.value,
                            }))
                          }
                        >
                          <option value="">Pendiente de entrenador</option>
                          {disponibles.map((entrenador) => (
                            <option
                              key={entrenador.entrenador_id}
                              value={entrenador.entrenador_id}
                            >
                              {entrenador.nombre_completo}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label style={labelCampo}>
                        Trabajo diario automático
                        <textarea
                          value={trabajoDiarioOcioSemana(grupo)}
                          readOnly
                          rows={3}
                        />
                      </label>
                    </div>

                    {disponibles.length === 0 && (
                      <p style={{ ...avisoPendiente, marginTop: 10 }}>
                        No hay entrenadores marcados como Disponible para este
                        día/turno. Puedes preparar el grupo como pendiente de
                        entrenador.
                      </p>
                    )}

                    {observacionesAutoGrupoOcio && (
                      <div style={{ ...avisoCompleto, marginTop: 10 }}>
                        <strong>Observaciones</strong>
                        <div style={{ marginTop: 6 }}>
                          {formatearObservaciones(observacionesAutoGrupoOcio)}
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                      {alumnosGrupo.length === 0 && (
                        <div style={agendaVacio}>
                          Este grupo estable no tiene alumnos asignados.
                        </div>
                      )}
                      {alumnosGrupo.map((alumno) => {
                        const viene = alumnoVieneOcioSemana(alumno.alumno_id);
                        return (
                          <div
                            key={`ocio-viene-${grupo.grupo_id}-${alumno.alumno_id}`}
                            style={filaAlumnoAsistencia}
                          >
                            <div>
                              <strong>{alumno.alumno}</strong>
                              <p style={{ margin: '4px 0 0', color: '#64748b' }}>
                                Nivel {alumno.nivel_usado || '-'}
                                {alumno.fecha_nacimiento
                                  ? ` · ${
                                      edadOcioAlumnoEnFecha(alumno, fecha) ||
                                      '-'
                                    } años`
                                  : ''}
                              </p>
                              {cambioEntradaOcio(
                                alumno.alumno_id,
                                grupo.grupo_id
                              ) && (
                                <p
                                  style={{
                                    margin: '4px 0 0',
                                    color: '#0f766e',
                                    fontWeight: 800,
                                  }}
                                >
                                  Cambio puntual desde{' '}
                                  {cambioEntradaOcio(
                                    alumno.alumno_id,
                                    grupo.grupo_id
                                  )?.grupo_origen || 'otro grupo'}
                                </p>
                              )}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                gap: 6,
                                flexWrap: 'wrap',
                              }}
                            >
                              <button
                                onClick={() =>
                                  cambiarAsistenciaOcioSemana(
                                    alumno.alumno_id,
                                    true
                                  )
                                }
                                style={
                                  viene ? botonAsistenciaOk : botonAsistenciaOff
                                }
                              >
                                Viene
                              </button>
                              <button
                                onClick={() =>
                                  cambiarAsistenciaOcioSemana(
                                    alumno.alumno_id,
                                    false
                                  )
                                }
                                style={
                                  !viene
                                    ? botonAsistenciaAusente
                                    : botonAsistenciaOff
                                }
                              >
                                No viene
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {ocioSemanaResultados.length > 0 && (
            <article style={tarjetaOcio}>
              <h3 style={{ marginTop: 0 }}>Resultado de preparación</h3>
              <div style={{ display: 'grid', gap: 8 }}>
                {ocioSemanaResultados.map((resultado, indice) => (
                  <div
                    key={`${resultado.grupo_estable}-${resultado.fecha}-${indice}`}
                    style={avisoCompleto}
                  >
                    <strong>{resultado.grupo_estable}</strong> ·{' '}
                    {formatearFecha(resultado.fecha)} ·{' '}
                    {resultado.hora_inicio?.slice(0, 5)}-
                    {resultado.hora_fin?.slice(0, 5)} · {resultado.alumnos}{' '}
                    alumnos · {resultado.entrenador || 'Pendiente entrenador'}
                    <br />
                    {resultado.estado}
                  </div>
                ))}
              </div>
            </article>
          )}
        </section>
      )}

    </>
  );
}
