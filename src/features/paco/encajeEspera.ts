// Puente entre la pantalla de Paco y Entrenamientos: «Ver dónde encaja» abre la
// sesión allí, con el recomendador de «Alumno fuera de plazo» que ya existe.
export type NinoEnEspera = { sesionId: string; fecha: string; nombre: string };

let pendiente: NinoEnEspera | null = null;

export function pedirEncaje(nino: NinoEnEspera) {
  pendiente = nino;
}

export function tomarEncaje(): NinoEnEspera | null {
  const n = pendiente;
  pendiente = null;
  return n;
}
