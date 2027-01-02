// Lässt street.wise auch ohne Netz aufgehen: Texte, Orte und schon gesehene Kartenteile kommen dann aus dem Speicher.
// Eine Stadt kommt in den Speicher, sobald sie einmal geöffnet war. Audios laufen bewusst nicht hierüber, sie werden immer frisch geladen.
// Wichtig: Wenn sich Bilder in m/ oder Dateien in lib/ ändern, die Nummer hochzählen.
const LAGER = 'street.wise-3';
const HUELLE = ['./', 'app.js', 'weg.js', 'staedte.json', 'manifest.webmanifest', 'lib/leaflet.js', 'lib/leaflet.css', 'lib/icon.svg', 'lib/icon-192.png',
  ...['500', '700', '800'].flatMap(w => [`lib/albert-sans-latin-${w}-normal.woff2`, `lib/albert-sans-latin-ext-${w}-normal.woff2`])];

self.addEventListener('install', e => e.waitUntil(caches.open(LAGER).then(c => c.addAll(HUELLE.map(d => new Request(d, {cache: 'reload'})))).then(() => self.skipWaiting())));
// Unter derselben Adresse liegen noch andere Projekte, darum nur die eigenen alten Lager löschen
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(n => Promise.all(n.filter(k => k.startsWith('street.wise-') && k !== LAGER).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), basis = new URL('./', self.location).pathname;
  if (r.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(basis)) return;
  const pfad = u.pathname.slice(basis.length);
  if (pfad.startsWith('preview/') || pfad.endsWith('.mp3') || r.headers.has('range')) return;
  const merke = a => { if (a.ok && a.status === 200) { const k = a.clone(); e.waitUntil(caches.open(LAGER).then(c => c.put(u.pathname, k)).catch(() => {})) } return a };
  const lager = () => caches.open(LAGER).then(c => c.match(u.pathname));
  // Karte und Schrift ändern sich nie: zuerst aus dem Speicher. Alles andere zuerst aus dem Netz, damit niemand eine alte Fassung sieht (no-cache: immer beim Server nachfragen).
  if (/^([a-z-]+\/m|lib)\//.test(pfad)) e.respondWith(lager().then(a => a || fetch(r).then(merke)));
  else e.respondWith(fetch(r, {cache: 'no-cache'}).then(merke).catch(() => lager().then(a => a || Response.error())));
});
