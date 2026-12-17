// Bandeja de Altas / Test (16/12/2026, Jose: «así sí»).
// Una sola lista, una fila por niño y un botón por fila, en tres pestañas
// (Por hacer · Esperando respuesta · Hechos) y separada por Intensivos, Ocio y
// Baby. Lógica pura, sin red: decide en qué pestaña va cada niño y qué botón
// lleva.
import type { AltaNivelInicialApp } from './enrolmentTypes';
import { altasParaRecordar, type NinoAltaResumen } from './altasEnvio';

export type PestanaBandeja = 'por_hacer' | 'esperando' | 'hechos';
export type ModalidadBandeja = 'INTENSIVOS' | 'OCIO' | 'BABY';
/** El único botón de la fila. null = sin botón (solo se puede abrir o borrar). */
export type AccionBandeja = 'enviar' | 'recordar' | 'revisar' | 'anadir' | 'completar' | null;

export type FilaBandeja = {
  clave: string;
  nombre: string;
  modalidad: ModalidadBandeja;
  pestana: PestanaBandeja;
  accion: AccionBandeja;
  /** Una línea corta debajo del nombre. */
  detalle: string;
  /** Fecha de alta (cuando se creó el test), «01/12». Vacía si no se sabe. */
  fechaAlta: string;
  /** Se puede quitar de la lista con «Borrar». */
  borrable: boolean;
  alta?: AltaNivelInicialApp;
  nino?: NinoAltaResumen & { fecha?: string | null };
};

export type BandejaAltas = Record<PestanaBandeja, FilaBandeja[]>;

export const ORDEN_MODALIDADES: ModalidadBandeja[] = ['INTENSIVOS', 'OCIO', 'BABY'];
export const NOMBRE_MODALIDAD: Record<ModalidadBandeja, string> = {
  INTENSIVOS: 'Intensivos',
  OCIO: 'Ocio',
  BABY: 'Baby',
};

const DIA_MS = 24 * 60 * 60 * 1000;
// En «Hechos» solo lo del último mes, para que no crezca sin fin.
const DIAS_EN_HECHOS = 30;

export function modalidadBandeja(valor: unknown): ModalidadBandeja {
  const m = String(valor || '').toUpperCase();
  return m === 'INTENSIVOS' || m === 'OCIO' ? m : 'BABY';
}

/** «LUCAS PÉREZ GIL» → «Lucas Pérez Gil». */
export function nombreBonito(nombre: string): string {
  return String(nombre || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/** «2026-12-01T09:50:15Z» → «01/12» (hora de Madrid no importa para el día). */
export function fechaCorta(fecha: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha || ''));
  return m ? `${m[3]}/${m[2]}` : '';
}

function diasDesde(fecha: string | null | undefined, ahora: number): number | null {
  const t = Date.parse(String(fecha || ''));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((ahora - t) / DIA_MS));
}

function haceDias(d: number | null): string {
  if (d === null) return '';
  if (d === 0) return 'hoy';
  if (d === 1) return 'ayer';
  return `hace ${d} días`;
}

/**
 * Reparte las altas (y los niños a los que les falta un dato) en las tres
 * pestañas. Las altas de niños que ya tienen ficha activa no salen.
 */
export function construirBandejaAltas(
  altas: AltaNivelInicialApp[],
  faltaDato: Array<NinoAltaResumen & { fecha?: string | null }>,
  ahora: number = Date.now()
): BandejaAltas {
  const bandeja: BandejaAltas = { por_hacer: [], esperando: [], hechos: [] };
  const recordar = new Map(altasParaRecordar(altas, ahora).map((x) => [x.alta.id, x]));

  for (const alta of altas) {
    const base = {
      clave: alta.id,
      nombre: nombreBonito(alta.nombre_completo),
      modalidad: modalidadBandeja(alta.modalidad),
      fechaAlta: fechaCorta(alta.creado_at),
      alta,
    };
    if (alta.estado === 'ANADIDO' || alta.estado === 'DESCARTADO') {
      const cuando = alta.validado_at || alta.respondido_at || alta.creado_at;
      const d = diasDesde(cuando, ahora);
      if (d !== null && d > DIAS_EN_HECHOS) continue;
      bandeja.hechos.push({
        ...base,
        pestana: 'hechos',
        accion: null,
        borrable: false,
        detalle:
          (fechaCorta(cuando) ? `Cerrado ${fechaCorta(cuando)} · ` : '') +
          (alta.estado === 'ANADIDO'
            ? `Ya añadido a ${NOMBRE_MODALIDAD[base.modalidad]}${alta.nivel_validado ? ` · nivel ${alta.nivel_validado}` : ''}`
            : 'Borrado de la lista'),
      });
      continue;
    }
    // Ya tiene ficha activa: no hay nada que hacer con este test.
    if (alta.tiene_ficha_activa) continue;

    if (alta.estado === 'PENDIENTE_ENVIO') {
      bandeja.por_hacer.push({ ...base, pestana: 'por_hacer', accion: 'enviar', borrable: true, detalle: 'Test sin enviar' });
    } else if (alta.estado === 'RESPONDIDO') {
      bandeja.por_hacer.push({
        ...base,
        pestana: 'por_hacer',
        accion: 'revisar',
        borrable: true,
        detalle: `Ha contestado${alta.nivel_propuesto ? ` · nivel propuesto ${alta.nivel_propuesto}` : ''}`,
      });
    } else if (alta.estado === 'VALIDADO') {
      bandeja.por_hacer.push({
        ...base,
        pestana: 'por_hacer',
        accion: 'anadir',
        borrable: false,
        detalle: `Nivel ${alta.nivel_validado || 'revisado'} · falta añadirlo a ${NOMBRE_MODALIDAD[base.modalidad]}`,
      });
    } else if (alta.estado === 'ENVIADO') {
      const r = recordar.get(alta.id);
      if (r) {
        bandeja.por_hacer.push({
          ...base,
          pestana: 'por_hacer',
          accion: 'recordar',
          borrable: true,
          detalle: r.yaRecordado
            ? `Sin contestar · último recordatorio ${haceDias(r.dias)}`
            : `Sin contestar desde ${haceDias(r.dias)}`,
        });
      } else {
        const d = diasDesde(alta.recordatorio_whatsapp_at || alta.whatsapp_confirmado_at || alta.enviado_at, ahora);
        const primero = diasDesde(alta.whatsapp_confirmado_at || alta.enviado_at, ahora);
        bandeja.esperando.push({
          ...base,
          pestana: 'esperando',
          accion: null,
          borrable: true,
          detalle:
            primero !== null && primero > 30
              ? `Sin contestar desde ${haceDias(primero)} · ya no se recuerda`
              : alta.recordatorio_whatsapp_at
              ? `Recordatorio enviado ${haceDias(d)}`
              : `Test enviado ${haceDias(d)}`,
        });
      }
    }
  }

  for (const n of faltaDato) {
    bandeja.por_hacer.push({
      clave: `falta-${n.modalidad || ''}-${n.nombre}`,
      nombre: nombreBonito(n.nombre),
      modalidad: modalidadBandeja(n.modalidad),
      fechaAlta: '',
      pestana: 'por_hacer',
      accion: 'completar',
      borrable: false,
      detalle: n.motivo ? `Falta un dato: ${n.motivo}` : 'Falta un dato',
      nino: n,
    });
  }

  // Por hacer: primero lo que más espera a Jose (revisar/añadir), luego enviar, completar y recordar.
  const peso: Record<string, number> = { anadir: 0, revisar: 1, enviar: 2, completar: 3, recordar: 4 };
  const porNombre = (a: FilaBandeja, b: FilaBandeja) => a.nombre.localeCompare(b.nombre, 'es');
  bandeja.por_hacer.sort((a, b) => (peso[String(a.accion)] ?? 9) - (peso[String(b.accion)] ?? 9) || porNombre(a, b));
  bandeja.esperando.sort(porNombre);
  bandeja.hechos.sort((a, b) =>
    String(b.alta?.validado_at || b.alta?.creado_at || '').localeCompare(String(a.alta?.validado_at || a.alta?.creado_at || ''))
  );
  return bandeja;
}

/** Filas de una pestaña agrupadas por Intensivos, Ocio y Baby (solo los grupos con filas). */
export function agruparPorModalidad(filas: FilaBandeja[]): Array<{ modalidad: ModalidadBandeja; filas: FilaBandeja[] }> {
  return ORDEN_MODALIDADES.map((modalidad) => ({ modalidad, filas: filas.filter((f) => f.modalidad === modalidad) })).filter(
    (g) => g.filas.length > 0
  );
}

export const TEXTO_ACCION: Record<Exclude<AccionBandeja, null>, string> = {
  enviar: 'Enviar test',
  recordar: 'Recordar',
  revisar: 'Revisar',
  anadir: 'Añadir',
  completar: 'Completar',
};

// ---- 16/12 tarde (Jose): «Por hacer» separado por lo que hay que hacer ----
// «se mezclan los recuerdos con los que se envían»: en Por hacer cada cosa va
// en su bloque; la modalidad se ve en cada fila. En Hechos, los borrados van
// aparte al final.
export type GrupoBandeja = {
  clave: string;
  titulo: string;
  /** Color del bloque: el de la modalidad o el de la acción. */
  tono: string;
  filas: FilaBandeja[];
  /** Bloque secundario (se puede plegar). */
  secundario?: boolean;
};

const BLOQUES_POR_HACER: Array<{ accion: Exclude<AccionBandeja, null>; clave: string; titulo: string }> = [
  { accion: 'revisar', clave: 'revisar', titulo: 'Han contestado · revisar' },
  { accion: 'anadir', clave: 'anadir', titulo: 'Revisados · falta añadir' },
  { accion: 'enviar', clave: 'enviar', titulo: 'Para enviar el test' },
  { accion: 'completar', clave: 'completar', titulo: 'Falta un dato' },
  { accion: 'recordar', clave: 'recordar', titulo: 'Recordatorios (2 días sin contestar)' },
];

export function gruposBandeja(pestana: PestanaBandeja, filas: FilaBandeja[]): GrupoBandeja[] {
  if (pestana === 'por_hacer') {
    return BLOQUES_POR_HACER.map((b) => ({
      clave: b.clave,
      titulo: b.titulo,
      tono: b.accion,
      filas: ORDEN_MODALIDADES.flatMap((m) => filas.filter((f) => f.accion === b.accion && f.modalidad === m)),
    })).filter((g) => g.filas.length > 0);
  }
  if (pestana === 'hechos') {
    const anadidos = filas.filter((f) => f.alta?.estado !== 'DESCARTADO');
    const borrados = filas.filter((f) => f.alta?.estado === 'DESCARTADO');
    const grupos: GrupoBandeja[] = agruparPorModalidad(anadidos).map((g) => ({
      clave: g.modalidad,
      titulo: NOMBRE_MODALIDAD[g.modalidad],
      tono: g.modalidad.toLowerCase(),
      filas: g.filas,
    }));
    if (borrados.length) grupos.push({ clave: 'borrados', titulo: 'Borrados de la lista', tono: 'borrados', filas: borrados, secundario: true });
    return grupos;
  }
  return agruparPorModalidad(filas).map((g) => ({
    clave: g.modalidad,
    titulo: NOMBRE_MODALIDAD[g.modalidad],
    tono: g.modalidad.toLowerCase(),
    filas: g.filas,
  }));
}

/** Lo que contestó la familia, para enseñarlo en la fila (solo si contestó). */
export const PREGUNTAS_TEST: Array<[string, keyof AltaNivelInicialApp]> = [
  ['Experiencia', 'respuesta_experiencia'],
  ['Desplazamiento', 'respuesta_desplazamiento'],
  ['Frenado', 'respuesta_frenado'],
  ['Giros', 'respuesta_giros'],
  ['Remonte', 'respuesta_remonte'],
  ['Pista', 'respuesta_pista'],
  ['Control', 'respuesta_control_velocidad'],
  ['Técnica', 'respuesta_tecnica'],
];

export function respuestasAlta(
  alta: AltaNivelInicialApp | undefined,
  texto: (titulo: string, respuesta: string | null) => string
): Array<[string, string]> {
  if (!alta) return [];
  return PREGUNTAS_TEST.filter(([, campo]) => alta[campo] != null && String(alta[campo]) !== '').map(([titulo, campo]) => [
    titulo,
    texto(titulo, String(alta[campo])),
  ]);
}

// ---- 17/12 (Jose): todo por modalidad -------------------------------------
// Pestañas Baby · Ocio · Intensivos. Dentro de cada una: Por hacer (en bloques
// por tarea), Esperando respuesta y Últimos cerrados (el más reciente arriba,
// con su fecha de cierre).
export type SeccionesModalidad = {
  porHacer: GrupoBandeja[];
  esperando: FilaBandeja[];
  cerrados: FilaBandeja[];
};

export function seccionesModalidad(bandeja: BandejaAltas, modalidad: ModalidadBandeja): SeccionesModalidad {
  const de = (filas: FilaBandeja[]) => filas.filter((f) => f.modalidad === modalidad);
  return {
    porHacer: gruposBandeja('por_hacer', de(bandeja.por_hacer)),
    esperando: de(bandeja.esperando),
    cerrados: de(bandeja.hechos),
  };
}

export const MODALIDADES_PESTANA: ModalidadBandeja[] = ['BABY', 'OCIO', 'INTENSIVOS'];

/** Pestaña con la que se abre: la primera con cosas por hacer (si no, Baby). */
export function modalidadInicial(bandeja: BandejaAltas): ModalidadBandeja {
  return MODALIDADES_PESTANA.find((m) => bandeja.por_hacer.some((f) => f.modalidad === m)) || 'BABY';
}
