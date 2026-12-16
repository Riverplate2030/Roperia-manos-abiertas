const CACHE_NAME = 'obra-banadores-salta-v40';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest?v=40',
  './icons/icon.svg?v=40',
  './icons/icon-192.png?v=40',
  './icons/icon-512.png?v=40',
  './icons/apple-touch-icon.png?v=40',
  './docs/manual-obra-banadores.pdf',
  './docs/anexo-iv-servicio-de-merienda.pdf'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((c) => c.addAll(ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Nunca cachear llamadas a Supabase ni a otros dominios
  if (url.hostname.includes('supabase.co') || url.origin !== self.location.origin) {
    return;
  }

  // Navegación / HTML principal: SIEMPRE pedir red fresca sin caché HTTP (evita pantalla blanca en el ícono PWA)
  const isNav = e.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html');
  if (isNav) {
    e.respondWith(
      fetch(new Request(e.request.url, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Resto de recursos propios: network-first con respaldo offline seguro
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
