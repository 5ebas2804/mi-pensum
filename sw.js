// Service worker: deja abrir la app sin internet.
//
// Estrategia "primero la red": si hay internet, siempre traigo la versión más nueva (y la guardo);
// si no hay o tarda más de ESPERA_MS, uso la copia guardada. Así una actualización que suba a
// GitHub llega sola la próxima vez que abra la app con internet, sin cambiar números de versión.
//
// Ojo: 5ebas2804.github.io es UN solo origen para todos mis proyectos de GitHub Pages, así que
// mis cachés llevan el prefijo "mi-pensum-" y solo borro las mías.

const PREFIJO = 'mi-pensum-';
const CACHE = `${PREFIJO}v1`;
const ESPERA_MS = 4000;

// Todo lo que la app necesita para arrancar (lo revisa tests/sw.test.mjs contra los archivos reales)
const ARCHIVOS = [
  'index.html',
  'manifest.webmanifest',
  'css/estilos.css',
  'js/almacen.js',
  'js/app.js',
  'js/datos.js',
  'js/logica.js',
  'js/notas.js',
  'js/plan.js',
  'js/programa.js',
  'js/tema.js',
  'js/tutorial.js',
  'js/vistas/elegir.js',
  'js/ui.js',
  'js/vistas/avance.js',
  'js/vistas/disponibles.js',
  'js/vistas/hojas.js',
  'js/vistas/pensum.js',
  'js/vistas/plan.js',
  'js/vistas/semestre.js',
  'data/materias.json',
  'data/equivalencias.json',
  'data/carreras/index.json',
  'data/dobles/ielc+iele.json',
  'data/dobles/ielc+isis.json',
  'data/carreras/ielc.json',
  'data/carreras/iele.json',
  'data/carreras/iqui.json',
  'data/carreras/isis.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

const alcance = () => new URL(self.registration.scope);

self.addEventListener('install', (ev) => {
  // cache: 'reload' = pedirlos al servidor, no a la caché HTTP del navegador (podría estar vieja)
  ev.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(new URL(a, alcance()), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith(PREFIJO) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(alcance().pathname)) return;
  ev.respondWith(primeroLaRed(req, url));
});

// Clave en la caché: abrir la app (/, /index.html, /?v=3) siempre es index.html; sin ?parámetros
function claveDe(req, url) {
  if (req.mode === 'navigate') return new URL('index.html', alcance()).href;
  return url.origin + url.pathname;
}

function conLimite(promesa, ms) {
  return Promise.race([promesa, new Promise((_, rechazar) => setTimeout(() => rechazar(new Error('lento')), ms))]);
}

async function primeroLaRed(req, url) {
  const cache = await caches.open(CACHE);
  const clave = claveDe(req, url);
  // cache: 'no-cache' = el navegador debe confirmar con el servidor que su copia sigue vigente
  const red = fetch(req.mode === 'navigate' ? url.href : req, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(clave, res.clone());
    return res;
  });
  try {
    return await conLimite(red, ESPERA_MS);
  } catch {
    const guardada = await cache.match(clave);
    if (guardada) {
      red.catch(() => {}); // si la red responde tarde, igual actualiza la copia guardada
      return guardada;
    }
    return red; // no hay copia: espero a la red (o falla)
  }
}
