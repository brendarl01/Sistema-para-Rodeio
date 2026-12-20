/* Guarda os arquivos do sistema para ele abrir sem internet (depois da primeira visita com internet). */
const V = 'rodeio-v4';
const ARQ = ['./', 'index.html', 'style.css', 'app.js', 'sumulas.js', 'sync.js', 'impressao.js', 'supabase.js', 'assets/logo.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => Promise.allSettled(ARQ.map(a => c.add(a))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
