// Tanda 5 (04/12/2026): pantallas de coordinación que se descargan solo cuando
// alguien las abre. Un entrenador no las abre nunca, así que su móvil ya no las
// descarga. Cada pantalla trae su propio «Cargando…», así App.tsx no cambia.
import { lazy, Suspense, type ComponentType } from 'react';

const CLAVE_RECARGA = 'mitico-recarga-pantalla-diferida';

// Si se publica una versión nueva mientras la app está abierta, el archivo de la
// pantalla antigua ya no existe en el servidor. Entonces se recarga la página una
// vez (como mucho una vez por minuto) para coger la versión nueva. Si aun así no
// se puede (por ejemplo, sin conexión), se muestra un aviso en vez de dejar la
// app en blanco.
function PantallaNoDisponible() {
  return (
    <div className="pantalla-diferida-cargando">
      No se ha podido abrir esta pantalla. Comprueba la conexión y vuelve a intentarlo.
      <div>
        <button type="button" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </div>
    </div>
  );
}

function recargarUnaVez(): Promise<{ default: ComponentType<any> }> {
  try {
    const ultima = Number(sessionStorage.getItem(CLAVE_RECARGA) || 0);
    if (Date.now() - ultima > 60_000) {
      sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
      window.location.reload();
      return new Promise(() => {});
    }
  } catch {
    // sessionStorage no disponible: se muestra el aviso.
  }
  return Promise.resolve({ default: PantallaNoDisponible });
}

export function pantallaDiferida<P extends object>(cargar: () => Promise<ComponentType<P>>) {
  // lazy() devuelve el mismo componente con otro tipo (admite ref); aquí solo
  // se le pasan las props originales, así que se trata como ComponentType<P>.
  const Pantalla = lazy(() =>
    cargar().then(
      (componente) => ({ default: componente }),
      recargarUnaVez,
    ),
  ) as unknown as ComponentType<P>;
  return function PantallaDiferida(props: P) {
    return (
      <Suspense fallback={<div className="pantalla-diferida-cargando">Cargando…</div>}>
        <Pantalla {...props} />
      </Suspense>
    );
  };
}
