import type { PacoChoice } from '../../lib/pacoClient';

// El chat de Paco y el botón «Herramientas» viven fuera de App: se hablan por eventos.
export const ABRIR_PANTALLA_PACO = 'mitico:paco-pantalla';
export const ABRIR_CHAT_PACO = 'mitico:paco-chat';

/** Abre el chat. Con `choice`, además pulsa ese botón por ti (como si saliera en el chat). */
export function abrirChatPaco(choice?: PacoChoice) {
  window.dispatchEvent(new CustomEvent<PacoChoice | null>(ABRIR_CHAT_PACO, { detail: choice || null }));
}

export function abrirPantallaPaco() {
  window.dispatchEvent(new CustomEvent(ABRIR_PANTALLA_PACO));
}
