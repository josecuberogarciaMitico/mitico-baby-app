// 03/12/2026 (Jose): «Informes para familias» de Ocio con el sistema nuevo, igual que
// los intensivos: Navidad y final de temporada, la IA redacta, revisas, PDF y WhatsApp.
// Se quitan las piezas viejas (cortes, «Carta para la familia» con ChatGPT, «Todo en
// bruto», evaluación puntual con selector): la puntual está en la ficha del niño.
import React from 'react';
import { abrirFichaAlumno } from '../students/studentFichaStore';
import { InformesFamiliaTemporada } from '../informesFamilia/InformesFamiliaTemporada';
import { cargarInformesTemporada, cargarTemporadaActiva, type FilaInformeTemporada } from '../../services/intensivos/informesTemporadaService';
import { tipoSugerido, type TipoInformeTemporada } from '../../core/evaluations/familyReportTemporada';
import type { OcioAlumnoApp } from './ocioTypes';

type FiltroDia = 'Todos' | 'Jueves' | 'Sábado' | 'Domingo';
const DIAS: FiltroDia[] = ['Todos', 'Jueves', 'Sábado', 'Domingo'];

type OcioEvaluationsScreenProps = {
  ctx: Record<string, any>;
};

const normalizar = (t: string) =>
  String(t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function diaDe(a: OcioAlumnoApp) {
  return String(a.dia_fijo || a.grupo_dia || '').trim();
}

export function OcioEvaluationsScreen({ ctx }: OcioEvaluationsScreenProps) {
  const { abrirPantallaConScroll, agendaBloqueBlanco, botonSecundario, esCoordinadorJefeApp, esVistaMovilApp, ocioAlumnos, pantalla, renderAyudaRapidaPantallaApp } = ctx;
  const [filtro, setFiltro] = React.useState<FiltroDia>('Todos');
  const [abierto, setAbierto] = React.useState<TipoInformeTemporada | null>(null);
  const [filas, setFilas] = React.useState<FilaInformeTemporada[] | null>(null);
  const [busqueda, setBusqueda] = React.useState('');
  const [errorCarga, setErrorCarga] = React.useState('');

  const recargar = React.useCallback(() => {
    cargarTemporadaActiva()
      .then((t) => (t ? cargarInformesTemporada(t.id) : []))
      .then(setFilas)
      .catch((e) => {
        setFilas([]);
        setErrorCarga(e instanceof Error ? e.message : 'No he podido cargar los informes.');
      });
  }, []);
  React.useEffect(() => {
    if (pantalla === 'ocioEvaluaciones') recargar();
  }, [pantalla, recargar]);

  if (pantalla !== 'ocioEvaluaciones' || !esCoordinadorJefeApp) return null;

  const alumnos: OcioAlumnoApp[] = Array.isArray(ocioAlumnos) ? ocioAlumnos : [];
  const delFiltro = alumnos.filter((a) => filtro === 'Todos' || normalizar(diaDe(a)) === normalizar(filtro));
  const sugerido = tipoSugerido(new Date().toISOString().slice(0, 10));
  const cuenta = (tipo: TipoInformeTemporada) => {
    const ids = new Set(delFiltro.map((a) => a.alumno_id));
    const deTipo = (filas || []).filter((f) => f.tipo === tipo && f.modalidad === 'OCIO' && ids.has(f.alumno_id));
    return { aprobados: deTipo.filter((f) => f.aprobado).length, redactados: deTipo.filter((f) => f.texto).length };
  };
  const resultados =
    normalizar(busqueda).length >= 2 ? alumnos.filter((a) => normalizar(a.alumno).includes(normalizar(busqueda))).slice(0, 6) : [];

  const tarjeta = (tipo: Exclude<TipoInformeTemporada, 'PUNTUAL'>) => {
    const c = cuenta(tipo);
    const destacado = tipo === sugerido;
    return (
      <div
        key={tipo}
        style={{
          display: 'grid',
          gap: 8,
          padding: 18,
          borderRadius: 18,
          background: '#fff',
          border: `${destacado ? 2 : 1.5}px solid ${destacado ? '#0f172a' : '#e2e8f0'}`,
          alignContent: 'start',
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.08em', color: destacado ? '#166534' : '#64748b' }}>
          {destacado ? 'TOCA AHORA' : tipo === 'FINAL' ? 'EN JUNIO' : 'YA PASÓ'}
        </span>
        <strong style={{ fontSize: 20 }}>{tipo === 'NAVIDAD' ? '🎄 Navidad' : '🏁 Final de temporada'}</strong>
        <span style={{ color: '#475569', fontSize: 14 }}>
          {tipo === 'NAVIDAD'
            ? 'Balance de septiembre a Navidad.'
            : 'Balance de toda la temporada. Recuerda lo que se puso en Navidad para no repetirlo.'}
        </span>
        <span style={{ fontWeight: 800, fontSize: 14 }}>
          {filas === null ? 'Cargando…' : `${c.aprobados} de ${delFiltro.length} aprobados · ${c.redactados - c.aprobados} por revisar`}
        </span>
        <button
          type="button"
          disabled={!delFiltro.length}
          onClick={() => setAbierto(tipo)}
          style={{
            minHeight: 46,
            borderRadius: 12,
            border: destacado ? 0 : '1.5px solid #cbd5e1',
            background: destacado ? '#0f172a' : '#fff',
            color: destacado ? '#fff' : '#0f172a',
            fontWeight: 850,
            fontSize: 15,
            cursor: 'pointer',
          }}
        >
          Abrir informes ({delFiltro.length})
        </button>
      </div>
    );
  };

  return (
    <section style={{ display: 'grid', gap: 16 }}>
      <article
        style={{
          borderRadius: 24,
          padding: 20,
          background: 'linear-gradient(135deg, #062d3f 0%, #083b4d 58%, #0b5d4f 100%)',
          color: '#ffffff',
        }}
      >
        <p style={{ margin: 0, color: '#86efac', fontSize: 11, fontWeight: 950, letterSpacing: '.12em' }}>OCIO · FAMILIAS</p>
        <h2 style={{ margin: '5px 0 0', color: '#fff', fontSize: 28 }}>Informes para familias</h2>
        {renderAyudaRapidaPantallaApp?.()}
        <p style={{ margin: '8px 0 0', color: '#cbd5e1', lineHeight: 1.45 }}>
          Dos informes por temporada. La IA los redacta con los reportes, tú los revisas y apruebas, y salen en PDF por WhatsApp.
        </p>
        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            onClick={() => abrirPantallaConScroll('ocioGrupos')}
            style={{ ...botonSecundario, background: '#ffffff', color: '#064e3b', borderColor: '#ffffff' }}
          >
            ‹ Volver a Ocio
          </button>
        </div>
      </article>

      <article style={{ ...agendaBloqueBlanco, display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Día de Ocio">
          {DIAS.map((d) => {
            const n = d === 'Todos' ? alumnos.length : alumnos.filter((a) => normalizar(diaDe(a)) === normalizar(d)).length;
            const activo = filtro === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setFiltro(d)}
                aria-pressed={activo}
                style={{
                  padding: '8px 14px',
                  borderRadius: 999,
                  border: `1.5px solid ${activo ? '#0f172a' : '#e2e8f0'}`,
                  background: activo ? '#0f172a' : '#fff',
                  color: activo ? '#fff' : '#0f172a',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {d} ({n})
              </button>
            );
          })}
        </div>
        {errorCarga && <p style={{ margin: 0, color: '#b91c1c' }}>⚠️ {errorCarga}</p>}
        {!alumnos.length && <p style={{ margin: 0, color: '#64748b' }}>Cargando alumnos de Ocio…</p>}
        <div style={{ display: 'grid', gridTemplateColumns: esVistaMovilApp ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          {tarjeta('NAVIDAD')}
          {tarjeta('FINAL')}
        </div>
      </article>

      <article style={{ ...agendaBloqueBlanco, display: 'grid', gap: 8 }}>
        <strong style={{ fontSize: 16 }}>¿Una familia pide un informe ahora?</strong>
        <span style={{ color: '#475569', fontSize: 14 }}>Busca al niño y, en su ficha, pulsa «📄 Informe para la familia».</span>
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Nombre del niño…"
          style={{ padding: '12px 14px', borderRadius: 12, border: '1.5px solid #cbd5e1', fontSize: 15 }}
        />
        {resultados.map((a) => (
          <button
            key={a.alumno_id}
            type="button"
            onClick={() => abrirFichaAlumno(a.alumno_id)}
            style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 12, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer' }}
          >
            <b>{a.alumno}</b>
            <span style={{ color: '#64748b', fontSize: 13 }}> · {diaDe(a) || 'sin día'}</span>
          </button>
        ))}
      </article>

      {abierto && (
        <InformesFamiliaTemporada
          modalidad="OCIO"
          tipo={abierto}
          subtitulo={filtro === 'Todos' ? 'Todos los días' : filtro}
          alumnos={delFiltro.map((a) => ({ alumno_id: a.alumno_id, alumno: a.alumno, detalle: diaDe(a), dia: diaDe(a) }))}
          onClose={() => {
            setAbierto(null);
            recargar();
          }}
        />
      )}
    </section>
  );
}
