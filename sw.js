const CACHE_NAME = 'ai-bunk-pwa-v5';
const CORE_ASSETS = [
  'index.html',
  'home.html',
  'choose-fuel.html',
  'fuel-bunks.html',
  'payment-method.html',
  'payment-summary.html',
  'fuel-filling-status.html',
  'fastag-register.html',
  'fastag-recharge.html',
  'offers-rewards.html',
  'transaction-history.html',
  'digital-bill.html',
  'customer-profile.html',
  'login.html',
  'register.html',
  'assets/css/styles.css',
  'assets/js/tailwind-config.js',
  'assets/js/store.js',
  'assets/js/three-scenes.js',
  'manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.includes('/admintamil') || event.request.url.includes('/api/')) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
