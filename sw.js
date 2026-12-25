// Offline support. Always tries the network first, so a live connection always shows live data.
// Only when that fails does it fall back to the last saved copy, marked with the time it was saved.
const APP = 'mansfield-app-3', DATA = 'mansfield-data-3', SHELL = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const LIBS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
const FEEDS = ['api.open-meteo.com', 'ensemble-api.open-meteo.com', 'seasonal-api.open-meteo.com', 'api.weather.gov', 'data.rcc-acis.org', 'raw.githubusercontent.com', 'mesonet.agron.iastate.edu'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const timed = (req, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(req, { signal: c.signal }).finally(() => clearTimeout(t)); };
async function trim(c, max) { const k = await c.keys(); for (const r of k.slice(0, Math.max(0, k.length - max))) await c.delete(r); }
async function page(req) { // the app itself: newest version when online, saved one when not
  const c = await caches.open(APP); try { const r = await timed(new Request(req.url, { cache: 'no-cache' }), 5000); if (r.ok) c.put('./', r.clone()); return r; } catch { return (await c.match('./')) || Response.error(); }
}
async function lib(req) { const c = await caches.open(APP), hit = await c.match(req.url); if (hit) return hit; const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(req.url, r.clone()); return r; }
async function feed(req, url) {
  const key = url.origin + url.pathname + url.search.replace(/([?&])(v|cb)=\d+/, '$1'), c = await caches.open(DATA);
  // the daily station files put a moving window in some addresses, so those simply save under their own address
  try { const r = await timed(req, 11000); if (r.ok) { const h = new Headers({ 'content-type': r.headers.get('content-type') || 'application/json', 'x-saved-at': String(Date.now()) }); const copy = r.clone(); copy.blob().then(async b => { await c.delete(key); await c.put(key, new Response(b, { headers: h })); trim(c, 150); }).catch(() => {}); } return r; }
  catch (e) { const hit = await c.match(key); if (hit) return hit; throw e; }
}
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (r.mode === 'navigate') return e.respondWith(page(r));
  if (u.origin === location.origin || LIBS.includes(u.hostname)) return e.respondWith(lib(r));
  if (u.hostname === 'mesonet.agron.iastate.edu' && u.pathname.startsWith('/cgi-bin/request/')) return; // qa5: moving-window station requests: past.js keeps its own copy, so don't fill the cache with them
  if (FEEDS.includes(u.hostname) && !/tile\.py|\.png$/.test(u.pathname)) e.respondWith(feed(r, u)); // map pictures always come from the network
});
