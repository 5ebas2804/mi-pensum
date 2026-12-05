// El service worker debe guardar TODOS los archivos que la app necesita para abrir sin internet.
// Si agrego un archivo y olvido listarlo en sw.js, esta prueba falla.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));

function archivos(carpeta, extension) {
  const salida = [];
  for (const nombre of readdirSync(join(raiz, carpeta))) {
    const ruta = join(raiz, carpeta, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...archivos(relative(raiz, ruta), extension));
    else if (nombre.endsWith(extension)) salida.push(relative(raiz, ruta).split(sep).join('/'));
  }
  return salida;
}

test('sw.js guarda exactamente los archivos de la app', () => {
  const sw = readFileSync(join(raiz, 'sw.js'), 'utf8');
  const lista = sw.match(/const ARCHIVOS = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  const esperados = [
    'index.html',
    'manifest.webmanifest',
    ...archivos('css', '.css'),
    ...archivos('js', '.js'),
    ...archivos('data', '.json'),
    ...archivos('icons', '.png'),
  ];
  assert.deepEqual([...lista].sort(), [...esperados].sort());
});

test('el manifest usa rutas relativas (la app vive en /mi-pensum/) y sus íconos existen', () => {
  const m = JSON.parse(readFileSync(join(raiz, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  for (const icono of m.icons) {
    assert.ok(!icono.src.startsWith('/'), icono.src);
    assert.ok(statSync(join(raiz, icono.src)).isFile(), icono.src);
  }
  assert.ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
});
