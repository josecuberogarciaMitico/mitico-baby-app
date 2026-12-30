// 04/12/2026 (Jose): en el iPhone (iOS 26/27, app instalada), después de usar
// el teclado (buscadores, mensajes a papis…) las ventanas que deberían quedarse
// quietas (menú ⋯ del niño, ventana de sesión, bolita de Paco) se descolocan y
// se mueven con la página hasta cerrar la app. Es un fallo de Safari/iOS, no de
// la app. Parche: al cerrarse el teclado se mueve la página 1 px y se devuelve
// a su sitio, para que iOS vuelva a calcular dónde está la pantalla.
// Solo actúa en iPhone/iPad; en ordenador y Android no hace nada.

function esIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function hayCampoConTeclado(): boolean {
  const activo = document.activeElement as HTMLElement | null
  if (!activo) return false
  return (
    activo.matches('input, textarea, select, [contenteditable="true"]') ||
    Boolean(activo.closest('[contenteditable="true"]'))
  )
}

function recolocarPantalla() {
  const x = window.scrollX
  const y = window.scrollY
  window.requestAnimationFrame(() => {
    window.scrollTo(x, y + 1)
    window.requestAnimationFrame(() => window.scrollTo(x, y))
  })
}

export function instalarArregloTecladoIos() {
  if (typeof window === 'undefined' || !esIos()) return

  // 30/12: al escribir en un campo con letra de menos de 16 px, el iPhone amplía la
  // página y ya no la devuelve: todo se sale por la derecha. Con esto no la amplía
  // solo; ampliar con los dedos sigue funcionando.
  const vista = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (vista && !/maximum-scale/.test(vista.content)) vista.content += ', maximum-scale=1'

  let pendiente: number | undefined
  const alCerrarTeclado = () => {
    window.clearTimeout(pendiente)
    // Se espera a que el teclado termine de bajar. Si el foco pasó a otro
    // campo (el teclado sigue abierto), no se hace nada.
    pendiente = window.setTimeout(() => {
      if (!hayCampoConTeclado()) recolocarPantalla()
    }, 350)
  }

  document.addEventListener('focusout', alCerrarTeclado, true)

  // Por si el teclado se cierra sin que el campo pierda el foco.
  const vv = window.visualViewport
  if (vv) {
    let tecladoAbierto = false
    vv.addEventListener('resize', () => {
      const abierto = vv.height < window.innerHeight - 120
      if (tecladoAbierto && !abierto) alCerrarTeclado()
      tecladoAbierto = abierto
    })
  }
}
