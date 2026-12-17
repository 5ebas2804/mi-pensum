// El recorrido de bienvenida debe apuntar a pestañas que existen en la navegación.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pasos } from '../js/tutorial.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const rutas = [...html.matchAll(/data-ruta="([^"]+)"/g)].map((m) => m[1]);

test('el recorrido pasa por todas las pestañas, y solo por pestañas que existen', () => {
  const visitadas = new Set(pasos.map((p) => p.ruta).filter(Boolean));
  for (const r of visitadas) assert.ok(rutas.includes(r), `ruta desconocida: ${r}`);
  for (const r of rutas) assert.ok(visitadas.has(r), `el recorrido no explica la pestaña ${r}`);
});

test('cada paso tiene título y texto', () => {
  const app = { datos: { carreras: { a: {}, b: {} } } };
  for (const p of pasos) {
    assert.ok(p.titulo.trim());
    assert.ok(p.texto(app).trim());
  }
});
