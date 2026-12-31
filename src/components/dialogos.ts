// Ventanas de la app (31/12, Jose): sustituyen a las del navegador (confirm, alert y prompt).
// Se pueden llamar desde cualquier sitio, también fuera de React. Usan <dialog>, que sale
// siempre por encima de todo, atrapa el foco y se cierra con Escape.

type OpcionesConfirmar = {
  si?: string;
  /** Con texto propio, «no» también hace algo: solo se cierra eligiendo un botón. */
  no?: string;
};

const PELIGRO = /^(borrar|eliminar|quitar|descartar|retirar|despublicar|rehacer|deshacer|sacar)$/;
// Verbos que solos en un botón no dicen nada.
const SIN_SENTIDO = /^(volver|dejar|poner|marcar|usar|haber)$/;

/** Texto del botón a partir de la pregunta: «¿Quitar a Ana?» → Quitar, en rojo. */
export function botonDePregunta(texto: string): { si: string; peligro: boolean } {
  const verbos = [...texto.matchAll(/¿(?:Seguro que quieres |Confirmas que quieres |Quieres )?(\p{L}+?[aei]r)(?:lo|la|los|las)?(?=[\s?:])/giu)].map((m) => m[1].toLowerCase());
  const peligro = verbos.some((v) => PELIGRO.test(v));
  const verbo = verbos.find((v) => PELIGRO.test(v)) || verbos.find((v) => v !== 'continuar') || verbos[0] || '';
  if (!verbo || SIN_SENTIDO.test(verbo)) return { si: /¿Confirmas|¿Confirmar/i.test(texto) ? 'Confirmar' : 'Sí', peligro };
  return { si: verbo.charAt(0).toUpperCase() + verbo.slice(1), peligro };
}

/** La primera frase es el título y el resto, la explicación. */
export function partirMensaje(texto: string): { titulo: string; resto: string } {
  const limpio = texto.trim();
  const salto = limpio.indexOf('\n');
  if (salto > 0) return { titulo: limpio.slice(0, salto).trim(), resto: limpio.slice(salto).trim() };
  const pregunta = limpio.match(/^(¿[^?]+\?)\s+(.+)$/);
  return pregunta ? { titulo: pregunta[1], resto: pregunta[2] } : { titulo: limpio, resto: '' };
}

function crear<K extends keyof HTMLElementTagNameMap>(tipo: K, clase: string, texto = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tipo);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
}

// Escape es solo para la ventana abierta: que no cierre también lo que hay detrás.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (e) => {
      const abierta = e.key === 'Escape' ? document.querySelector<HTMLElement>('dialog.dlg[open]') : null;
      if (!abierta) return;
      e.stopImmediatePropagation();
      if (abierta.dataset.obligatoria) e.preventDefault();
    },
    true,
  );
}

// De una en una: si llega otra con una abierta, espera su turno.
let cola: Promise<unknown> = Promise.resolve();

function abrir<T>(
  mensaje: string,
  alCancelar: T,
  montar: (caja: HTMLFormElement, cerrar: (valor: T) => void) => { obligatoria?: boolean; foco?: HTMLElement },
): Promise<T> {
  const turno = cola.then(
    () =>
      new Promise<T>((resolver) => {
        const ventana = crear('dialog', 'dlg');
        const caja = crear('form', 'dlg-caja');
        const { titulo, resto } = partirMensaje(mensaje);
        const h = crear('h3', titulo.length > 90 ? 'is-largo' : '', titulo);
        h.id = 'dlg-titulo';
        ventana.setAttribute('aria-labelledby', h.id);
        caja.append(h);
        if (resto) caja.append(crear('p', '', resto));
        ventana.append(caja);

        let hecho = false;
        const cerrar = (valor: T) => {
          if (hecho) return;
          hecho = true;
          ventana.close();
          ventana.remove();
          resolver(valor);
        };
        const { obligatoria, foco } = montar(caja, cerrar);
        if (obligatoria) ventana.dataset.obligatoria = 'si';
        ventana.addEventListener('cancel', (e) => {
          e.preventDefault();
          if (!obligatoria) cerrar(alCancelar);
        });
        // Cerrada por el navegador sin pasar por un botón: cuenta como cancelar.
        ventana.addEventListener('close', () => cerrar(alCancelar));
        ventana.addEventListener('click', (e) => {
          // Lo de detrás no debe enterarse de estos toques.
          e.stopPropagation();
          if (e.target === ventana && !obligatoria) cerrar(alCancelar);
        });
        ventana.addEventListener('keydown', (e) => e.stopPropagation());
        document.body.append(ventana);
        ventana.showModal();
        foco?.focus();
      }),
  );
  cola = turno.catch(() => undefined);
  return turno;
}

function botones(caja: HTMLElement, si: string, no: string | null, peligro: boolean, alNo: () => void) {
  const fila = crear('div', 'dlg-botones');
  const bSi = crear('button', peligro ? 'is-peligro' : 'is-si', si);
  bSi.type = 'submit';
  fila.append(bSi);
  if (no !== null) {
    const bNo = crear('button', '', no);
    bNo.type = 'button';
    bNo.addEventListener('click', alNo);
    fila.append(bNo);
  }
  caja.append(fila);
  return bSi;
}

/** Pregunta de sí o no. Cerrar la ventana es «no». */
export function preguntarApp(mensaje: string, opciones: OpcionesConfirmar = {}): Promise<boolean> {
  return abrir<boolean>(mensaje, false, (caja, cerrar) => {
    const auto = botonDePregunta(mensaje);
    const foco = botones(caja, opciones.si || auto.si, opciones.no || 'Cancelar', !opciones.si && auto.peligro, () => cerrar(false));
    caja.addEventListener('submit', (e) => {
      e.preventDefault();
      cerrar(true);
    });
    return { obligatoria: Boolean(opciones.no), foco };
  });
}

/** Aviso. Lo de «copiado» no necesita que pulses nada: sale abajo y se va solo. */
export function avisarApp(mensaje: string): Promise<void> {
  if (/\bcopiad[oa]s?\b/i.test(mensaje)) {
    const nota = crear('div', 'dlg-nota', mensaje);
    nota.setAttribute('role', 'status');
    document.body.append(nota);
    window.setTimeout(() => nota.remove(), 3500);
    return Promise.resolve();
  }
  return abrir<void>(mensaje, undefined, (caja, cerrar) => {
    const foco = botones(caja, 'Entendido', null, false, () => cerrar());
    caja.addEventListener('submit', (e) => {
      e.preventDefault();
      cerrar();
    });
    return { foco };
  });
}

/** Pide un texto, o elegir de una lista. Devuelve null si se cancela. */
export function pedirTextoApp(mensaje: string, inicial = '', lista?: { valor: string; texto: string }[]): Promise<string | null> {
  return abrir<string | null>(mensaje, null, (caja, cerrar) => {
    let campo: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (lista) {
      campo = crear('select', '');
      for (const o of lista) {
        const op = crear('option', '', o.texto);
        op.value = o.valor;
        campo.append(op);
      }
    } else {
      campo = crear(inicial.includes('\n') ? 'textarea' : 'input', '');
    }
    if (inicial || !lista) campo.value = inicial;
    campo.setAttribute('aria-labelledby', 'dlg-titulo');
    caja.append(campo);
    botones(caja, 'Aceptar', 'Cancelar', false, () => cerrar(null));
    caja.addEventListener('submit', (e) => {
      e.preventDefault();
      cerrar(campo.value);
    });
    return { foco: campo };
  });
}
