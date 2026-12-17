// Revisión del HTML que escriben las vistas (sin navegador).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);

// app.js busca el [data-accion], [data-materia] o [data-bolsa] más cercano a lo que toqué. Si uno de
// esos está en un contenedor, tocar un campo de adentro dispara la acción: así, al escribir la nota de
// ESCR-1101, se abría CCOM-1000.
test('data-accion, data-materia y data-bolsa solo van en botones, nunca en contenedores', () => {
  const archivos = ['index.html', ...readdirSync(new URL('js/vistas/', raiz)).map((f) => `js/vistas/${f}`)];
  let etiquetas = 0;
  for (const archivo of archivos) {
    const texto = readFileSync(new URL(archivo, raiz), 'utf8');
    for (const [, etiqueta, atributos] of texto.matchAll(/<(form|div|section|ul|ol|li|p|span|label|fieldset|details|header|dialog)\b([^>]*)/g)) {
      etiquetas++;
      assert.doesNotMatch(atributos, /\sdata-(accion|materia|bolsa)=/, `${archivo}: <${etiqueta}${atributos}`);
    }
  }
  assert.ok(etiquetas > 100);
});
