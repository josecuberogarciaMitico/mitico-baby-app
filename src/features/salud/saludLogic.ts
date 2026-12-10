// 05/12/2026 · Panel «Salud de la app» (punto 6 de la auditoría app 271).
// Lógica pura: convierte el resumen de obtener_salud_app() (migración
// 20261205_salud_app) en semáforos con frases claras para Jose.
// Sin llamadas a red: se prueba en tests/features/salud/saludLogic.test.ts.

export type SaludColor = 'verde' | 'ambar' | 'rojo' | 'gris';

export type SaludCopia = {
  created_at: string;
  estado: 'ok' | 'fallo';
  tamano_bytes: number | null;
  detalle: string | null;
};

export type SaludTarea = {
  nombre: string;
  cada: string;
  activa: boolean;
  ultima: string | null;
  ultimo_estado: string | null;
  ejecuciones_24h: number;
  fallos_24h: number;
  fallos_7d: number;
  ultimo_fallo: string | null;
  ultimo_fallo_motivo: string | null;
};

export type SaludResumen = {
  generado_at: string;
  copias: { ultima_ok: string | null; ultimas: SaludCopia[] };
  tareas: SaludTarea[];
  llamadas: { total: number; errores: number; ultimo_error: string | null; desde: string | null };
  aimharder: {
    peticiones_1h: number;
    peticiones_24h: number;
    limite_1h: number;
    limite_24h: number;
    ultima_peticion: string | null;
    barridos: Array<{ tipo: string; estado: string; ultimo_error: string | null; terminado: string | null; actualizado: string | null }>;
    cola_pendientes: number;
    cola_mas_antigua: string | null;
  };
  avisos: {
    push_enviadas: number;
    push_fallidas: number;
    push_sin_movil: number;
    push_ultimo_fallo: string | null;
    paco_enviados: number;
    paco_sin_enviar: number;
    whatsapp_enviados: number;
    whatsapp_fallidos: number;
  };
  ia: {
    eventos_24h: number;
    ultimos: Array<{ created_at: string; origen: string; tipo: string; detalle: string | null }>;
    alguna_vez: boolean;
  };
};

export type SaludLinea = { color: SaludColor; texto: string };

export type SaludBloque = {
  id: 'copias' | 'tareas' | 'aimharder' | 'avisos' | 'ia';
  titulo: string;
  color: SaludColor;
  resumen: string;
  lineas: SaludLinea[];
};

const ORDEN: Record<SaludColor, number> = { gris: 0, verde: 1, ambar: 2, rojo: 3 };

export function peorColor(colores: SaludColor[]): SaludColor {
  // «gris» = sin datos: solo gana si no hay nada más que decir.
  const conDatos = colores.filter((c) => c !== 'gris');
  if (!conDatos.length) return 'gris';
  return conDatos.reduce((a, b) => (ORDEN[b] > ORDEN[a] ? b : a), 'verde' as SaludColor);
}

const NOMBRES_TAREA: Record<string, string> = {
  aimharder_sync_tick: 'Leer AimHarder',
  paco_tick_5min: 'Avisos de Paco',
  paco_resumen_disponibilidad_martes: 'Resumen de disponibilidad (martes)',
  mitico_recordatorio_diario: 'Recordatorio diario a entrenadores',
  informes_familia_limpiar: 'Limpiar informes a familias caducados',
  cron_historial_limpiar: 'Limpiar historial de tareas',
  whatsapp_auto_tick: 'Respuestas automáticas de WhatsApp',
};

export function nombreTarea(nombre: string) {
  return NOMBRES_TAREA[nombre] || nombre.replace(/_/g, ' ');
}

/** Cada cuántos segundos debería ejecutarse una tarea según su horario de pg_cron.
 * Devuelve null si el formato no se reconoce (entonces no se avisa de retraso). */
export function periodoSegundos(cada: string): number | null {
  const t = (cada || '').trim();
  const seg = /^(\d+)\s+seconds?$/i.exec(t);
  if (seg) return Number(seg[1]);
  const p = t.split(/\s+/);
  if (p.length !== 5) return null;
  const [min, hora, dia, mes, semana] = p;
  if (dia !== '*' || mes !== '*') return null;
  if (semana !== '*') return 7 * 86400;
  if (hora !== '*') return 86400;
  if (min === '*') return 60;
  const cadaMin = /^\*\/(\d+)$/.exec(min);
  if (cadaMin) return Number(cadaMin[1]) * 60;
  if (/^\d+$/.test(min)) return 3600;
  return null;
}

/** Margen antes de decir que una tarea «se ha parado». */
export function umbralRetraso(periodo: number) {
  return periodo < 3600 ? Math.max(periodo * 3, 600) : periodo + 7200;
}

function horas(ms: number) {
  return ms / 3600000;
}

export function haceCuanto(iso: string | null, ahora: Date): string {
  if (!iso) return 'nunca';
  const ms = ahora.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '—';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'ahora mismo';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

export function tamanoBonito(bytes: number | null) {
  if (bytes == null) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function evaluarCopias(r: SaludResumen, ahora: Date): SaludBloque {
  const ultimas = r.copias.ultimas || [];
  const base = { id: 'copias' as const, titulo: 'Copia de seguridad' };
  if (!ultimas.length) {
    return {
      ...base,
      color: 'gris',
      resumen: 'Aún no hay ninguna copia automática registrada.',
      lineas: [{ color: 'gris', texto: 'Cuando la copia nocturna esté funcionando, aquí verás la última.' }],
    };
  }
  const ultima = ultimas[0];
  const okAt = r.copias.ultima_ok;
  const lineas: SaludLinea[] = ultimas.map((c) => ({
    color: c.estado === 'ok' ? 'verde' : 'rojo',
    texto: `${c.estado === 'ok' ? 'Correcta' : 'Falló'} · ${haceCuanto(c.created_at, ahora)}${c.tamano_bytes != null ? ` · ${tamanoBonito(c.tamano_bytes)}` : ''}${c.detalle ? ` · ${c.detalle}` : ''}`,
  }));
  if (ultima.estado === 'fallo') {
    return { ...base, color: 'rojo', resumen: `La última copia falló (${haceCuanto(ultima.created_at, ahora)}). Última buena: ${haceCuanto(okAt, ahora)}.`, lineas };
  }
  if (!okAt) {
    return { ...base, color: 'rojo', resumen: 'Ninguna copia ha salido bien todavía.', lineas };
  }
  if (horas(ahora.getTime() - new Date(okAt).getTime()) > 26) {
    return { ...base, color: 'rojo', resumen: `La última copia buena es de ${haceCuanto(okAt, ahora)}. Debería haber una cada noche.`, lineas };
  }
  return { ...base, color: 'verde', resumen: `Última copia correcta ${haceCuanto(okAt, ahora)}.`, lineas };
}

export function evaluarTarea(t: SaludTarea, ahora: Date): SaludLinea {
  const nombre = nombreTarea(t.nombre);
  if (!t.activa) return { color: 'gris', texto: `${nombre}: apagada.` };
  if (!t.ultima) return { color: 'gris', texto: `${nombre}: todavía no se ha ejecutado nunca.` };
  const periodo = periodoSegundos(t.cada);
  const edadSeg = (ahora.getTime() - new Date(t.ultima).getTime()) / 1000;
  if (periodo != null && edadSeg > umbralRetraso(periodo)) {
    return { color: 'rojo', texto: `${nombre}: parada. Última vez ${haceCuanto(t.ultima, ahora)}.` };
  }
  // 10/12: 'running' / 'starting' = ejecutándose ahora mismo, no es un fallo.
  if (t.ultimo_estado === 'failed') {
    return { color: 'rojo', texto: `${nombre}: la última ejecución falló (${t.ultimo_fallo_motivo || 'sin motivo'}).` };
  }
  if (t.fallos_24h > 0) {
    return { color: 'ambar', texto: `${nombre}: ${t.fallos_24h} ${t.fallos_24h === 1 ? 'fallo' : 'fallos'} en 24 h de ${t.ejecuciones_24h} (${t.ultimo_fallo_motivo || 'sin motivo'}). Ahora va bien.` };
  }
  const extra = t.fallos_7d > 0 ? ` · ${t.fallos_7d} ${t.fallos_7d === 1 ? 'fallo suelto' : 'fallos sueltos'} esta semana, el último ${haceCuanto(t.ultimo_fallo, ahora)}` : '';
  return { color: 'verde', texto: `${nombre}: bien, última vez ${haceCuanto(t.ultima, ahora)}${extra}.` };
}

export function evaluarTareas(r: SaludResumen, ahora: Date): SaludBloque {
  const lineas = (r.tareas || []).map((t) => evaluarTarea(t, ahora));
  const ll = r.llamadas;
  if (ll && ll.errores > 0) {
    lineas.push({
      color: 'ambar',
      texto: `Llamadas de las tareas a las funciones del servidor: ${ll.errores} de ${ll.total} con error en las últimas horas (el último ${haceCuanto(ll.ultimo_error, ahora)}).`,
    });
  }
  const color = peorColor(lineas.map((l) => l.color));
  const malas = lineas.filter((l) => l.color === 'rojo' || l.color === 'ambar').length;
  return {
    id: 'tareas',
    titulo: 'Tareas automáticas',
    color,
    resumen: !lineas.length
      ? 'No se encontraron tareas programadas.'
      : malas
        ? `${malas} ${malas === 1 ? 'aviso' : 'avisos'} de ${lineas.length}.`
        : `Las ${lineas.length} funcionan con normalidad.`,
    lineas,
  };
}

const NOMBRE_BARRIDO: Record<string, string> = {
  clientes: 'Repaso de todas las fichas',
  clientes_nuevos: 'Fichas nuevas',
  invitados: 'Invitados',
};

export function evaluarAimHarder(r: SaludResumen, ahora: Date): SaludBloque {
  const a = r.aimharder;
  const lineas: SaludLinea[] = [];
  for (const b of a.barridos || []) {
    const nombre = NOMBRE_BARRIDO[b.tipo] || b.tipo;
    if (b.estado === 'error') lineas.push({ color: 'rojo', texto: `${nombre}: con error (${b.ultimo_error || 'sin detalle'}).` });
    else if (b.ultimo_error) lineas.push({ color: 'ambar', texto: `${nombre}: reintentando (${b.ultimo_error}).` });
    else lineas.push({ color: 'verde', texto: `${nombre}: ${b.estado}, ${haceCuanto(b.terminado || b.actualizado, ahora)}.` });
  }
  const tope = a.peticiones_24h >= a.limite_24h || a.peticiones_1h >= a.limite_1h;
  lineas.push({
    color: 'gris',
    texto: `Consultas a AimHarder: ${a.peticiones_24h} de ${a.limite_24h} en 24 h y ${a.peticiones_1h} de ${a.limite_1h} en la última hora${tope ? ' (ha llegado a su tope; espera a que se libere cupo y sigue sola)' : ''}. Última ${haceCuanto(a.ultima_peticion, ahora)}.`,
  });
  if (a.cola_pendientes > 0) {
    lineas.push({
      color: 'gris',
      texto: `${a.cola_pendientes} fichas esperando repaso de reservas (se hacen poco a poco, las más antiguas son de baja prioridad).`,
    });
  }
  const peor = peorColor(lineas.map((l) => l.color));
  const color: SaludColor = peor === 'gris' ? 'verde' : peor;
  return {
    id: 'aimharder',
    titulo: 'AimHarder',
    color,
    resumen: color === 'verde' ? 'Leyendo listados con normalidad.' : color === 'rojo' ? 'Hay una lectura parada con error.' : 'Alguna lectura se está reintentando.',
    lineas,
  };
}

export function evaluarAvisos(r: SaludResumen, ahora: Date): SaludBloque {
  const v = r.avisos;
  const lineas: SaludLinea[] = [
    {
      color: v.push_fallidas > 0 ? 'ambar' : 'verde',
      texto: v.push_fallidas > 0
        ? `Avisos al móvil de entrenadores: ${v.push_fallidas} no se pudieron enviar (el último ${haceCuanto(v.push_ultimo_fallo, ahora)}). ${v.push_enviadas} sí llegaron.`
        : `Avisos al móvil de entrenadores: ${v.push_enviadas} enviados, ninguno fallido.`,
    },
    {
      color: v.paco_sin_enviar > 0 ? 'ambar' : 'verde',
      texto: v.paco_sin_enviar > 0
        ? `Avisos de Paco a tu móvil: ${v.paco_sin_enviar} sin enviar o con error.`
        : `Avisos de Paco a tu móvil: ${v.paco_enviados} enviados, ninguno pendiente.`,
    },
    {
      color: v.whatsapp_fallidos > 0 ? 'rojo' : 'verde',
      texto: v.whatsapp_fallidos > 0
        ? `WhatsApp a familias: ${v.whatsapp_fallidos} mensajes no salieron.`
        : `WhatsApp a familias: ${v.whatsapp_enviados} enviados, ninguno fallido.`,
    },
  ];
  if (v.push_sin_movil > 0) {
    lineas.push({ color: 'gris', texto: `${v.push_sin_movil} avisos no se mandaron porque ese entrenador no tiene los avisos activados en su móvil.` });
  }
  const color = peorColor(lineas.map((l) => l.color));
  const total = v.push_fallidas + v.paco_sin_enviar + v.whatsapp_fallidos;
  return {
    id: 'avisos',
    titulo: 'Avisos sin enviar (7 días)',
    color,
    resumen: total ? `${total} ${total === 1 ? 'aviso no salió' : 'avisos no salieron'}.` : 'Todo lo que tenía que salir, salió.',
    lineas,
  };
}

export function evaluarIa(r: SaludResumen, ahora: Date): SaludBloque {
  const ia = r.ia;
  if (!ia.alguna_vez) {
    return {
      id: 'ia',
      titulo: 'Inteligencia artificial',
      color: 'gris',
      resumen: 'Todavía no se registran los fallos de IA.',
      lineas: [{ color: 'gris', texto: 'Las funciones del servidor aún no apuntan aquí cuándo falla una IA. Es el siguiente paso.' }],
    };
  }
  const lineas: SaludLinea[] = ia.ultimos.map((e) => ({
    color: e.tipo === 'ia_fallo' ? 'ambar' : 'gris',
    texto: `${haceCuanto(e.created_at, ahora)} · ${e.origen} · ${e.tipo === 'ia_fallo' ? 'falló' : e.tipo === 'ia_respaldo' ? 'pasó al respaldo' : e.tipo}${e.detalle ? ` · ${e.detalle}` : ''}`,
  }));
  const color: SaludColor = ia.eventos_24h >= 10 ? 'rojo' : ia.eventos_24h > 0 ? 'ambar' : 'verde';
  return {
    id: 'ia',
    titulo: 'Inteligencia artificial',
    color,
    resumen: ia.eventos_24h ? `${ia.eventos_24h} fallos o cambios a respaldo en 24 h.` : 'Sin fallos en las últimas 24 h.',
    lineas,
  };
}

export function evaluarSalud(r: SaludResumen, ahora: Date = new Date()) {
  const bloques = [evaluarCopias(r, ahora), evaluarTareas(r, ahora), evaluarAimHarder(r, ahora), evaluarAvisos(r, ahora), evaluarIa(r, ahora)];
  return { color: peorColor(bloques.map((b) => b.color)), bloques };
}
