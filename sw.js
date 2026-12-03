/* ============================================================
   TESLAVI — Service Worker (PWA)
   ------------------------------------------------------------
   1. Modo sin internet:
      - Las páginas, estilos, scripts e íconos se guardan en el
        teléfono/PC la primera vez que se abren con internet.
      - Cada consulta de LECTURA a Supabase (notas, asistencia,
        estudiantes, docentes, finanzas…) se guarda al recibirla.
        Si después no hay internet, se muestra la última copia
        guardada. Con internet siempre se pide el dato fresco.
      - Las ESCRITURAS (guardar notas, pagos, asistencia) nunca se
        inventan: sin internet fallan y la página avisa, para no
        dar por guardado algo que no llegó a la base.
   2. Notificaciones push (recordatorios de pago y avisos).

   Si se cambia este archivo, subir VERSION para que los
   teléfonos descarguen la versión nueva.
   ============================================================ */

const VERSION = 'teslavi-v10';
const CACHE_APP = VERSION + '-app';
const CACHE_CDN = VERSION + '-cdn';
const CACHE_DATOS = 'teslavi-datos'; // sin versión: los datos sobreviven a actualizaciones

const ARCHIVOS_APP = [
  './',
  'index.html',
  'docente.html',
  'estudiante.html',
  'usuarios.html',
  'assets/css/01-tokens.css',
  'assets/css/02-base.css',
  'assets/css/03-componentes.css',
  'assets/css/04-movil.css',
  'assets/js/01-ui.js',
  'assets/js/02-pwa.js',
  'assets/js/03-movil.js',
  'assets/js/04-acceso.js',
  'assets/img/teslavi.jpg',
  'assets/img/icon-192.png',
  'assets/img/icon-512.png',
  'assets/img/icon-96.png',
  'assets/img/apple-touch-icon.png',
  'manifest-admin.webmanifest',
  'manifest-docente.webmanifest',
  'manifest-estudiante.webmanifest'
];

const HOSTS_CDN = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com'];
const ESPERA_RED_MS = 9000; // si la red no responde en 9 s, se usa la copia guardada

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_APP);
    // Uno por uno: si falta un archivo, no se cae toda la instalación.
    await Promise.all(ARCHIVOS_APP.map(async (url) => {
      try {
        const resp = await fetch(url, { cache: 'reload' });
        if (resp.ok) await cache.put(url, resp);
      } catch (e) { /* sin red al instalar: se guarda en la próxima visita */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres
      .filter((n) => n !== CACHE_APP && n !== CACHE_CDN && n !== CACHE_DATOS)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* ---------------- Helpers ---------------- */

function esSupabase(url) {
  return url.hostname.endsWith('.supabase.co');
}

// La clave del caché de datos incluye el header Accept, porque
// supabase-js pide la misma URL como lista o como "un solo objeto"
// (.single()) según ese header.
function claveDatos(request) {
  const accept = request.headers.get('Accept') || '';
  const u = new URL(request.url);
  u.searchParams.set('__accept', accept);
  return new Request(u.toString(), { method: 'GET' });
}

async function avisarClientes(mensaje) {
  const lista = await self.clients.matchAll({ includeUncontrolled: true });
  lista.forEach((c) => c.postMessage(mensaje));
}

function conTiempoLimite(promesa, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promesa.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/* Datos de Supabase: red primero, copia guardada si no hay red. */
async function datosRedPrimero(event) {
  const request = event.request;
  const clave = claveDatos(request);
  const cache = await caches.open(CACHE_DATOS);

  const pedidoRed = fetch(request).then(async (resp) => {
    if (resp.ok) {
      try { await cache.put(clave, resp.clone()); } catch (e) { /* caché lleno */ }
    }
    return resp;
  });
  // Que el guardado termine aunque la página ya haya usado la copia vieja.
  event.waitUntil(pedidoRed.catch(() => null));

  try {
    const resp = await conTiempoLimite(pedidoRed, ESPERA_RED_MS);
    return resp;
  } catch (err) {
    const guardado = await cache.match(clave);
    if (guardado) {
      avisarClientes({ tipo: 'datos-sin-conexion' });
      return guardado;
    }
    // Sin red y sin copia: responder al instante con un error claro
    // (si se deja fallar, la librería reintenta varios segundos).
    if (self.navigator && self.navigator.onLine === false) {
      return new Response(JSON.stringify({ code: 'OFFLINE', message: 'Sin internet y sin datos guardados para esta consulta', details: null, hint: null }),
        { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    throw err;
  }
}

/* Páginas HTML: red primero (para recibir cambios), copia si no hay red. */
async function paginaRedPrimero(event) {
  const cache = await caches.open(CACHE_APP);
  try {
    const resp = await conTiempoLimite(fetch(event.request), ESPERA_RED_MS);
    if (resp.ok) {
      const u = new URL(event.request.url);
      cache.put(u.pathname.endsWith('/') ? './' : u.pathname.split('/').pop(), resp.clone()).catch(() => {});
    }
    return resp;
  } catch (e) {
    const u = new URL(event.request.url);
    const nombre = u.pathname.split('/').pop() || 'index.html';
    return (await cache.match(nombre)) || (await cache.match(event.request, { ignoreSearch: true })) ||
      (await cache.match('index.html')) || Response.error();
  }
}

/* Estáticos (css/js/img y librerías CDN): copia guardada al instante,
   y se actualiza en segundo plano. */
async function estaticoGuardadoPrimero(event, nombreCache) {
  const cache = await caches.open(nombreCache);
  const guardado = await cache.match(event.request, { ignoreSearch: nombreCache === CACHE_APP });
  const red = fetch(event.request).then((resp) => {
    if (resp && (resp.ok || resp.type === 'opaque')) cache.put(event.request, resp.clone()).catch(() => {});
    return resp;
  }).catch(() => null);
  if (guardado) {
    event.waitUntil(red);
    return guardado;
  }
  const resp = await red;
  return resp || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (esSupabase(url)) {
    // Lecturas de tablas/vistas y "quién soy" → se guardan.
    if (request.method === 'GET' && (url.pathname.startsWith('/rest/v1/') || url.pathname === '/auth/v1/user')) {
      event.respondWith(datosRedPrimero(event));
      return;
    }
    // Renovar la sesión sin internet: supabase-js reintenta ~30 s antes
    // de cada consulta, y la app queda colgada. Si de verdad no hay red,
    // se responde al instante para que siga con los datos guardados.
    if (request.method === 'POST' && url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      event.respondWith(fetch(request).catch(() => {
        if (self.navigator && self.navigator.onLine === false) {
          return new Response(JSON.stringify({ error: 'offline', error_description: 'Sin conexión' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        throw new Error('network');
      }));
      return;
    }
    return; // escrituras, RPC y Edge Functions: directo a la red
  }

  if (request.method !== 'GET') return;

  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate' || url.pathname.endsWith('.html')) {
      event.respondWith(paginaRedPrimero(event));
    } else {
      event.respondWith(estaticoGuardadoPrimero(event, CACHE_APP));
    }
    return;
  }

  if (HOSTS_CDN.includes(url.hostname)) {
    event.respondWith(estaticoGuardadoPrimero(event, CACHE_CDN));
  }
});

/* ---------------- Notificaciones push ---------------- */

self.addEventListener('push', (event) => {
  let datos = {};
  try { datos = event.data ? event.data.json() : {}; } catch (e) {
    datos = { titulo: 'TESLAVI', cuerpo: event.data ? event.data.text() : '' };
  }
  const titulo = datos.titulo || 'TESLAVI';
  const opciones = {
    body: datos.cuerpo || '',
    icon: 'assets/img/icon-192.png',
    badge: 'assets/img/icon-96.png',
    tag: datos.tag || undefined,
    renotify: !!datos.tag,
    requireInteraction: !!datos.importante,
    data: { url: datos.url || './' },
    lang: 'es',
    vibrate: [200, 100, 200]
  };
  event.waitUntil(self.registration.showNotification(titulo, opciones));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of ventanas) {
      if (v.url.split('?')[0] === destino.split('?')[0] && 'focus' in v) return v.focus();
    }
    return self.clients.openWindow(destino);
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.tipo === 'borrar-datos-guardados') {
    event.waitUntil(caches.delete(CACHE_DATOS));
  }
});
