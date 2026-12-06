// Programa (una o dos carreras), variantes de una carrera y migración del avance guardado.
// Datos INVENTADOS (nunca notas reales: el repo es público).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../js/programa.js';

const leer = (ruta) => JSON.parse(readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8'));

// localStorage de mentira para probar almacen.js en Node
const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => guardado.set(k, String(v)),
  removeItem: (k) => guardado.delete(k),
};
const almacen = await import('../js/almacen.js');

const avanceViejo = () => ({
  version: 1,
  materias: { 'MATE-1201': { estado: 'vista', intentos: [{ nota: 4.2 }] } },
  tareas: [],
});

// ---------- variantes ----------

const base = {
  id: 'prueba',
  sigla: 'PRB',
  creditosTotales: 10,
  creditosPorSemestre: { 1: 6, 2: 4 },
  materias: [
    { codigo: 'AAAA-1000', semestre: 1, area: 'x' },
    { codigo: 'BBBB-1000', semestre: 2, area: 'x', requisitos: [[{ c: 'AAAA-1000' }]] },
  ],
  bolsas: [{ id: 'CLE', creditos: 3, porSemestre: { 2: 3 } }, { id: 'VIEJA', creditos: 2, porSemestre: { 1: 2 } }],
  reglas: [],
  variantes: [
    { id: 'normal', nombre: 'Normal' },
    {
      id: 'otra',
      nombre: 'Otra versión',
      version: 'PDF de la otra',
      creditosPorSemestre: { 1: 3, 2: 7 },
      quitar: ['AAAA-1000'],
      cambiar: { 'BBBB-1000': { semestre: 1, requisitos: [] } },
      agregar: [{ codigo: 'CCCC-1000', semestre: 2, area: 'x' }],
      bolsas: { CLE: { creditos: 6 }, VIEJA: null, NUEVA: { creditos: 1, porSemestre: { 2: 1 } } },
    },
  ],
};

test('resolverCarrera: la variante de por defecto es la primera y no cambia nada', () => {
  const car = P.resolverCarrera(base, undefined);
  assert.deepEqual(car.variante, { id: 'normal', nombre: 'Normal' });
  assert.deepEqual(car.materias.map((m) => m.codigo), ['AAAA-1000', 'BBBB-1000']);
  assert.deepEqual(car.variantes.map((v) => v.id), ['normal', 'otra']);
  // Una variante que no existe (dato viejo o mal escrito) no rompe: usa la de por defecto
  assert.equal(P.resolverCarrera(base, 'no-existe').variante.id, 'normal');
});

test('resolverCarrera: una variante solo trae lo que cambia', () => {
  const car = P.resolverCarrera(base, 'otra');
  assert.equal(car.version, 'PDF de la otra');
  assert.deepEqual(car.creditosPorSemestre, { 1: 3, 2: 7 });
  assert.deepEqual(car.materias.map((m) => `${m.codigo}@${m.semestre}`), ['BBBB-1000@1', 'CCCC-1000@2']);
  assert.deepEqual(car.materias[0].requisitos, []);
  assert.deepEqual(car.bolsas.map((b) => `${b.id}:${b.creditos}`), ['CLE:6', 'NUEVA:1']);
  assert.deepEqual(car.bolsas[0].porSemestre, { 2: 3 }); // lo que no cambia se conserva
  // El archivo original queda intacto (otra variante no se contamina)
  assert.equal(base.materias.length, 2);
  assert.equal(base.bolsas[0].creditos, 3);
  assert.throws(() => P.resolverCarrera({ ...base, variantes: [{ id: 'x', nombre: 'X', cambiar: { 'ZZZZ-1000': {} } }] }, 'x'), /ZZZZ-1000/);
});

test('las carreras reales tienen la variante con Pre-Cálculo y siguen iguales', () => {
  for (const id of ['ielc', 'isis']) {
    const archivo = leer(`data/carreras/${id}.json`);
    const car = P.resolverCarrera(archivo, 'precalculo');
    assert.equal(car.variante.id, 'precalculo');
    assert.equal(car.materias.length, archivo.materias.length);
    assert.ok(car.materias.some((m) => m.codigo === 'MATE-1201'));
  }
  // El índice lista las dos carreras con su archivo
  const indice = leer('data/carreras/index.json').carreras;
  assert.deepEqual(indice.map((c) => c.id), ['ielc', 'isis']);
});

// ---------- combinaciones ----------

test('combinaciones: con N carreras salen N solas y N·(N−1)/2 dobles', () => {
  const ids = ['ielc', 'isis', 'iele', 'iqui'];
  const todas = P.combinaciones(ids);
  assert.equal(todas.length, 4 + 6);
  const claves = todas.map((c) => c.join('+'));
  for (const quiero of ['ielc+isis', 'ielc+iele', 'ielc', 'isis', 'iele', 'iqui']) assert.ok(claves.includes(quiero), quiero);
  // El archivo de una pareja no depende del orden en que la escojo
  assert.equal(P.clavePareja('isis', 'ielc'), P.clavePareja('ielc', 'isis'));
  assert.equal(P.clavePareja('isis', 'ielc'), 'ielc+isis');
});

test('validarPrograma: una o dos carreras, sin repetir, con ids válidos', () => {
  assert.doesNotThrow(() => P.validarPrograma({ carreras: [{ id: 'isis' }] }));
  assert.doesNotThrow(() => P.validarPrograma(structuredClone(P.PROGRAMA_POR_DEFECTO)));
  assert.throws(() => P.validarPrograma({ carreras: [] }), /1 o 2/);
  assert.throws(() => P.validarPrograma({ carreras: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }), /1 o 2/);
  assert.throws(() => P.validarPrograma({ carreras: [{ id: 'isis' }, { id: 'isis' }] }), /repetida/);
  assert.throws(() => P.validarPrograma({ carreras: [{ id: '../x' }] }), /inválida/);
  assert.throws(() => P.validarPrograma({ carreras: [{ id: 'isis', variante: 'a b' }] }), /inválida/);
});

// ---------- migración de MI avance (no se puede perder) ----------

test('migración silenciosa: un avance de antes queda como IELC + ISIS, con copia de respaldo', () => {
  guardado.clear();
  const texto = JSON.stringify(avanceViejo());
  localStorage.setItem('pensum.avance', texto);
  const av = almacen.cargar();
  assert.deepEqual(av.programa, structuredClone(P.PROGRAMA_POR_DEFECTO));
  assert.equal(av.materias['MATE-1201'].intentos[0].nota, 4.2); // las notas siguen ahí
  // Quedó guardado con el programa, y el texto original intacto en un respaldo
  assert.deepEqual(JSON.parse(localStorage.getItem('pensum.avance')).programa, av.programa);
  assert.equal(localStorage.getItem('pensum.avance.antes-de-programa'), texto);
  // Una segunda carga no vuelve a migrar ni pisa el respaldo
  localStorage.setItem('pensum.avance', JSON.stringify({ ...av, programa: { carreras: [{ id: 'isis' }] } }));
  assert.deepEqual(almacen.cargar().programa, { carreras: [{ id: 'isis' }] });
  assert.equal(localStorage.getItem('pensum.avance.antes-de-programa'), texto);
});

test('primera vez (nada guardado): sin programa, para que se escoja en pantalla', () => {
  guardado.clear();
  assert.equal(almacen.cargar().programa, undefined);
});

test('un programa guardado dañado no se lleva mis notas', () => {
  guardado.clear();
  localStorage.setItem('pensum.avance', JSON.stringify({ ...avanceViejo(), programa: { carreras: 'basura' } }));
  const av = almacen.cargar();
  assert.deepEqual(av.programa, structuredClone(P.PROGRAMA_POR_DEFECTO));
  assert.equal(av.materias['MATE-1201'].intentos[0].nota, 4.2);
});

test('importar: un archivo exportado antes del cambio sigue sirviendo; uno nuevo trae su programa', () => {
  const archivo = (avance) => JSON.stringify({ app: 'pensum', exportado: '2026-12-01T00:00:00Z', avance });
  const viejo = almacen.leerExportado(archivo(avanceViejo()));
  assert.deepEqual(viejo.programa, structuredClone(P.PROGRAMA_POR_DEFECTO));
  assert.equal(viejo.materias['MATE-1201'].intentos[0].nota, 4.2);

  const soloIsis = { ...avanceViejo(), programa: { carreras: [{ id: 'isis', variante: 'precalculo' }] } };
  assert.deepEqual(almacen.leerExportado(archivo(soloIsis)).programa, soloIsis.programa);

  assert.throws(() => almacen.leerExportado(archivo({ ...avanceViejo(), programa: { carreras: [] } })), /1 o 2/);
});
