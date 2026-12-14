// Lets Focal open with no connection once it has been loaded one time. It caches only Focal's own files;
// photos are never sent anywhere and never stored by this worker.
const CACHE = 'focal-v9';
// The detection models are large and never change within a version, so they are kept apart and not fetched again.
const MODELS = 'focal-models-1';
const SHELL = ['./', 'index.html', 'how-it-works.html', 'manifest.webmanifest', 'css/style.css', 'css/theme.css', 'css/studio.css', 'learn.html', 'js/learn.js', 'js/legend.js', 'js/library.js', 'js/display.js', 'js/bridge.js', 'js/pathway.js', 'assets/samples/portrait.jpg', 'assets/samples/animal.jpg', 'assets/samples/launch.jpg', 'assets/samples/food.jpg', 'fonts/IBMPlexMono-400.woff2', 'fonts/IBMPlexMono-500.woff2', 'fonts/IBMPlexMono-600.woff2', 'assets/icon.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-180.png',
  'js/app.js', 'js/vision.js', 'js/aesthetic.js', 'js/people.js', 'js/scene.js', 'js/knowledge.js', 'js/gemini.js', 'js/habits.js', 'js/forensics.js', 'js/inspect.js', 'vendor/chart.umd.min.js', 'js/analyze.js', 'js/checks.js', 'js/crops.js', 'js/exif.js', 'js/extras.js', 'js/edits.js', 'js/lens.js', 'js/faces.js', 'js/zip.js', 'js/drills.js', 'js/lessons.js', 'js/checklists.js', 'js/tour.js', 'js/geometry.js', 'js/guide.js', 'js/history.js', 'js/impact.js', 'js/intent.js', 'js/multi.js', 'js/overlay.js', 'js/pixels.js', 'js/scenes.js', 'js/settings.js',
  'fonts/Inter-Regular.woff', 'fonts/Inter-Medium.woff', 'fonts/Inter-SemiBold.woff', 'fonts/Inter-Bold.woff'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('focal-') && k !== CACHE && k !== MODELS).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first, so a new version shows straight away. The saved copy is used offline, or if the network takes over 3 seconds.
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (new URL(r.url).pathname.includes('/vision/')) {
    e.respondWith(caches.open(MODELS).then(async (c) => (await c.match(r)) || fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const net = fetch(r.url, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(r, res.clone()); return res; });
    const saved = () => c.match(r, { ignoreSearch: true });
    const slow = new Promise((done) => setTimeout(done, 3000)).then(saved);
    try { return (await Promise.race([net, slow])) || (await net); } catch { return (await saved()) || Response.error(); }
  }));
});
