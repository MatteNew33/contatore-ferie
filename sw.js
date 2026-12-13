// Fa funzionare l'app anche senza internet: prima prova la versione online, altrimenti usa la copia salvata.
const COPIA = 'contatore-ferie-1';
const FILE = ['./', 'app.js', 'conti.js', 'drive.js', 'manifest.webmanifest', 'icona-192.png', 'icona-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(COPIA).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('contatore-ferie-') && x !== COPIA).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const nome = u.origin + u.pathname;
  e.respondWith((async () => {
    const copia = await caches.open(COPIA);
    try {
      const r = await fetch(nome, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
      if (r.ok) { await copia.put(nome, r.clone()); return r; }
      return await copia.match(nome) || r;
    } catch { return await copia.match(nome) || Response.error(); }
  })());
});
