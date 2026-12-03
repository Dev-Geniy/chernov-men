/* Service worker кабінету партнера: потрібен, щоб браузер дозволив встановити кабінет як програму.
   Кабінет завжди береться з мережі (свіжі дані); копія сторінки — лише на випадок, якщо інтернет зник. */
const CACHE = 'ca-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !/\/partners\.html$/.test(u.pathname)) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok && r.type === 'basic') { const c = r.clone(); caches.open(CACHE).then(x => x.put('partners.html', c)); }
      return r;
    }).catch(() => caches.match('partners.html'))
  );
});
