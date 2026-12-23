// Service worker: permite usar la app sin conexión.
// IMPORTANTE: cambia el número de versión cada vez que publiques cambios,
// para que el iPhone descargue la nueva versión (y el mismo en APP_VERSION, en app.js).
const CACHE = 'gastos-v41';
const LOGO_CACHE = 'gastos-logos'; // se conserva entre versiones
const LIB_CACHE = 'gastos-firebase'; // librería de Firebase (cada versión tiene su propia URL)
const LOGO_HOSTS = ['financialmodelingprep.com', 'coin-images.coingecko.com', 'assets.coingecko.com'];
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './market-list.js',
  './firebase-config.js',
  './motion.js',
  './sync.js',
  './app.js',
  './cloud.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  // 'reload': siempre de internet. GitHub Pages deja guardar los archivos 10 minutos y, sin esto,
  // la versión nueva podía quedarse con archivos de la anterior.
  const fresh = ASSETS.map((u) => new Request(u, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== LOGO_CACHE && k !== LIB_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Estrategia "stale-while-revalidate": responde al instante desde la caché
// y actualiza en segundo plano si hay conexión.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Logos de empresas y criptos: primero la caché, para que se vean sin conexión
  if (req.destination === 'image' && LOGO_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(LOGO_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Librería de Firebase: primero la caché, para que la app abra sin conexión
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    event.respondWith(
      caches.open(LIB_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Solo se cachean los archivos de la propia app (no las búsquedas en internet)
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has('fresh')) return; // la app pide lo publicado, no lo guardado

  // La configuración de la nube, primero de internet: así un cambio se aplica al momento
  if (url.pathname.endsWith('/firebase-config.js')) {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        fetch(req)
          .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
          .catch(() => cache.match(req, { ignoreSearch: true })))
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req, { cache: 'no-cache' }) // pregunta al servidor si ha cambiado
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
