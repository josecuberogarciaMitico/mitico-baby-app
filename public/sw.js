try {
  importScripts('/sw-build-version.js')
} catch {
  // En desarrollo local puede no existir hasta ejecutar el build.
}

const BUILD_ACTUAL = String(self.__MITICO_BUILD_ID__ || 'sin-build')
const CACHE_ACTUAL = `mitico-baby-shell-${BUILD_ACTUAL}`
const PREFIJO_CACHES = 'mitico-baby-'
const SHELL_FALLBACK = '/__mitico_shell__'

self.addEventListener('install', () => {
  // La versión nueva queda preparada en waiting.
  // main.tsx decide cuándo activarla para no interrumpir trabajo.
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const nombres = await caches.keys()

      await Promise.all(
        nombres
          .filter(
            (nombre) =>
              nombre.startsWith(PREFIJO_CACHES) &&
              nombre !== CACHE_ACTUAL
          )
          .map((nombre) => caches.delete(nombre))
      )

      await self.clients.claim()
    })()
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('push', (event) => {
  let datos = {}

  try {
    datos = event.data ? event.data.json() : {}
  } catch {
    datos = {
      title: 'Mítico Baby',
      body: event.data ? event.data.text() : 'Tienes una nueva notificación.',
    }
  }

  const titulo = datos.title || 'Mítico Baby'
  const opciones = {
    body: datos.body || 'Tienes una nueva notificación.',
    icon: datos.icon || '/icon-192.png',
    badge: datos.badge || '/favicon-32.png',
    tag: datos.tag || 'mitico-baby',
    renotify: Boolean(datos.renotify),
    data: {
      url: datos?.data?.url || '/?push=entrenador',
      tipo: datos?.data?.tipo || '',
      semana_inicio: datos?.data?.semana_inicio || '',
    },
  }

  event.waitUntil(self.registration.showNotification(titulo, opciones))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = event.notification?.data?.url || '/?push=entrenador'

  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })

      for (const ventana of ventanas) {
        if (!('focus' in ventana)) continue

        try {
          const actual = new URL(ventana.url)
          const objetivo = new URL(destino, self.location.origin)
          if (actual.origin === objetivo.origin) {
            if ('navigate' in ventana) await ventana.navigate(objetivo.href)
            return ventana.focus()
          }
        } catch {
          return ventana.focus()
        }
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(destino)
      }
    })()
  )
})

async function redPrimero(request) {
  const cache = await caches.open(CACHE_ACTUAL)

  try {
    const respuesta = await fetch(request, { cache: 'no-store' })

    if (respuesta && respuesta.ok) {
      await cache.put(SHELL_FALLBACK, respuesta.clone())
    }

    return respuesta
  } catch (error) {
    const fallback = await cache.match(SHELL_FALLBACK)
    if (fallback) return fallback
    throw error
  }
}

async function redPrimeroConCacheRequest(request) {
  const cache = await caches.open(CACHE_ACTUAL)

  try {
    const respuesta = await fetch(request, { cache: 'no-store' })

    if (respuesta && respuesta.ok) {
      await cache.put(request, respuesta.clone())
    }

    return respuesta
  } catch (error) {
    const fallback = await cache.match(request)
    if (fallback) return fallback
    throw error
  }
}

// Si un archivo de /assets/ aún no está en el servidor (recién publicada una versión),
// Cloudflare contesta con la página principal y un 200. Guardarla como si fuera el
// CSS dejaba la app sin estilos hasta la siguiente versión (30/12).
function esPaginaEnVezDeArchivo(respuesta) {
  return (respuesta.headers.get('content-type') || '').includes('text/html')
}

async function cachePrimero(request) {
  const cache = await caches.open(CACHE_ACTUAL)
  const existente = await cache.match(request)

  if (existente && !esPaginaEnVezDeArchivo(existente)) return existente

  let respuesta = await fetch(request, existente ? { cache: 'reload' } : undefined)

  if (respuesta && esPaginaEnVezDeArchivo(respuesta)) {
    await new Promise((listo) => setTimeout(listo, 1500))
    respuesta = await fetch(request, { cache: 'reload' })
    if (esPaginaEnVezDeArchivo(respuesta)) return Response.error()
  }

  if (respuesta && respuesta.ok) {
    await cache.put(request, respuesta.clone())
  }

  return respuesta
}

self.addEventListener('fetch', (event) => {
  const request = event.request

  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Nunca interferir con Supabase u otros dominios.
  if (url.origin !== self.location.origin) return

  // HTML / navegación: red primero para no quedarse atrapado en una versión vieja.
  if (
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html'
  ) {
    event.respondWith(redPrimero(request))
    return
  }

  // Manifest y versión PWA: siempre red primero.
  if (
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/sw-build-version.js'
  ) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() =>
        caches.match(request)
      )
    )
    return
  }

  // Imágenes públicas: red primero.
  // Así una foto reemplazada con el mismo nombre se actualiza al volver a tener red,
  // pero sigue disponible offline mediante la copia cacheada.
  if (request.destination === 'image') {
    event.respondWith(redPrimeroConCacheRequest(request))
    return
  }

  // Assets con hash de Vite, scripts, estilos y fuentes: cache primero.
  // Al cambiar el hash, se descarga automáticamente el asset nuevo.
  if (
    url.pathname.startsWith('/assets/') ||
    request.destination === 'style' ||
    request.destination === 'script' ||
    request.destination === 'font'
  ) {
    event.respondWith(cachePrimero(request))
  }
})
