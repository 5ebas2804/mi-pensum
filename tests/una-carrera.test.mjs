// La app ya no supone "siempre IELC + ISIS": estas pruebas cargan UNA sola carrera.
// Datos INVENTADOS (nunca notas reales: el repo es público).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logica.js';
import { cargarDatos, cargarIndice, cargarVariantes } from '../js/datos.js';

const raiz = new URL('../', import.meta.url);

// datos.js usa fetch(); en Node lo reemplazo por una lectura del archivo y anoto qué se pidió
const pedidos = [];
globalThis.fetch = async (ruta) => {
  pedidos.push(ruta);
  try {
    const texto = readFileSync(new URL(ruta, raiz), 'utf8');
    return { ok: true, json: async () => JSON.parse(texto) };
  } catch {
    return { ok: false, status: 404 };
  }
};

const vista = (nota = 4.0) => ({ estado: 'vista', intentos: [{ nota }] });

test('cargarDatos: por defecto IELC + ISIS, en ese orden (la primera es la principal)', async () => {
  const datos = await cargarDatos();
  assert.deepEqual(Object.keys(datos.carreras), ['ielc', 'isis']);
});

test('cargarDatos: con una sola carrera no pide el archivo de la otra', async () => {
  pedidos.length = 0;
  const datos = await cargarDatos(['isis']);
  assert.deepEqual(Object.keys(datos.carreras), ['isis']);
  assert.ok(!pedidos.some((r) => r.includes('ielc')));
  await assert.rejects(cargarDatos(['../secreto']), /inválidas/);
  await assert.rejects(cargarDatos(['noexiste']), /no está en data\/carreras\/index.json/);
});

test('solo IELC: compartidas, progreso, disponibles y bolsas funcionan sin ISIS', async () => {
  const datos = await cargarDatos(['ielc']);
  const ctx = { datos, avance: { version: 1, materias: { 'MATE-1201': vista(), 'ISIS-1221': vista() } }, contarCurso: false };
  const car = datos.carreras.ielc;
  // ISIS-1221 está en los dos pénsums, pero con una sola carrera cargada solo cuenta en IELC
  assert.deepEqual(L.carrerasConMateria(datos, 'ISIS-1221').map((c) => c.id), ['ielc']);
  assert.equal(L.progreso(ctx, car).aprobados, 6);
  assert.ok(L.pendientesConEvaluacion(ctx, car).some((p) => p.entrada.codigo === 'MATE-1203' && p.estado === 'disponible'));
});

test('solo ISIS: el bloque de física y los requisitos siguen funcionando', async () => {
  const datos = await cargarDatos(['isis']);
  const ctx = { datos, avance: { version: 1, materias: { 'FISI-1518': vista(), 'FISI-1528': vista() } }, contarCurso: false };
  assert.equal(L.cumple(ctx, datos.carreras.isis, 'FISI-B'), true);
  assert.equal(L.progreso(ctx, datos.carreras.isis).aprobados, 6);
});

test('una carrera: el verificador CLE compartido no aplica y las bolsas de otra carrera no cuentan', async () => {
  const datos = await cargarDatos(['isis']);
  const deporte = { estado: 'vista', intentos: [{ nota: null }], nombre: 'Inventada', creditos: 1 };
  const ctx = {
    datos,
    avance: {
      version: 1,
      materias: {
        'XDEP-1000': { ...deporte, bolsas: { ielc: 'CLE', isis: 'CLE' } },
        'XDEP-2000': { ...deporte, bolsas: { ielc: 'CLE' } }, // solo en una carrera que no cargué
      },
    },
    contarCurso: false,
  };
  assert.equal(L.verificadorCLE(ctx), null);
  assert.equal(L.progreso(ctx, datos.carreras.isis).bolsas.find((b) => b.bolsa.id === 'CLE').aprobados, 1);
  assert.deepEqual(L.sinAsignar(ctx), ['XDEP-2000']); // aparece en "Otras materias"

  // Con las dos carreras, el verificador vuelve
  const dos = { ...ctx, datos: await cargarDatos() };
  assert.equal(L.verificadorCLE(dos).aprobados, 2);
  assert.deepEqual(L.sinAsignar(dos), []);
});

test('cargarVariantes: las versiones de una carrera para el formulario de escoger programa', async () => {
  const { carreras: indice } = await cargarIndice();
  assert.deepEqual(await cargarVariantes(indice, 'isis'), [
    { id: 'precalculo', nombre: 'Iniciando con Pre-Cálculo' },
    { id: 'calculo', nombre: 'Iniciando con Cálculo' },
  ]);
  await assert.rejects(cargarVariantes(indice, 'noexiste'), /no está en data\/carreras\/index.json/);
});

test('cargarDatos: con el índice ya cargado no lo vuelve a pedir', async () => {
  const indice = await cargarIndice();
  pedidos.length = 0;
  await cargarDatos(['isis'], indice);
  assert.ok(!pedidos.some((r) => r.includes('index.json')));
});

test('pareja: IELC + ISIS carga data/dobles/ielc+isis.json, en cualquier orden; una sola carrera no lo pide', async () => {
  pedidos.length = 0;
  const datos = await cargarDatos(['isis', 'ielc']);
  assert.equal(datos.pareja.id, 'ielc+isis');
  assert.deepEqual(Object.keys(datos.carreras), ['isis', 'ielc']); // ISIS sigue siendo la principal
  assert.ok(pedidos.includes('data/dobles/ielc+isis.json'));

  pedidos.length = 0;
  const sola = await cargarDatos(['ielc']);
  assert.equal(sola.pareja, null);
  assert.ok(!pedidos.some((r) => r.includes('dobles')));
});

test('pareja sin archivo: las dos tienen CLE, pero no hay verificador compartido (reglas normales)', async () => {
  // Índice de mentira: las mismas dos carreras, sin la lista de dobles
  const { carreras } = await cargarIndice();
  pedidos.length = 0;
  const datos = await cargarDatos(['ielc', 'isis'], { carreras, dobles: [] });
  assert.equal(datos.pareja, null);
  assert.ok(!pedidos.some((r) => r.includes('dobles'))); // nunca "a ver si existe"
  const cle = { estado: 'vista', intentos: [{ nota: null }], nombre: 'Inventada', creditos: 2, bolsas: { ielc: 'CLE', isis: 'CLE' } };
  const ctx = { datos, avance: { version: 1, materias: { 'XDEP-1000': cle } }, contarCurso: false };
  assert.equal(L.verificadorCLE(ctx), null);
  assert.deepEqual(L.verificadoresCompartidos(ctx), []);
  // Cada carrera cuenta su bolsa por su lado
  assert.equal(L.progreso(ctx, datos.carreras.isis).bolsas.find((b) => b.bolsa.id === 'CLE').aprobados, 2);
});

test('requisitos sin créditos: solo los que pide mi programa (y los que ya marqué)', async () => {
  const quimica = await cargarDatos([{ id: 'iqui' }]);
  const ctx = (datos, materias = {}) => ({ datos, avance: { version: 1, materias }, contarCurso: false });
  assert.deepEqual(L.requisitosSinCreditos(ctx(quimica)), ['EXAM-CLASIF']);
  // Marcar el examen cumple Cálculo Diferencial sin haber visto Pre-Cálculo
  const conExamen = ctx(quimica, { 'EXAM-CLASIF': { estado: 'vista', intentos: [{ nota: null }] } });
  assert.equal(L.evaluar(conExamen, quimica.carreras.iqui, 'MATE-1203').estado, 'disponible');
  assert.equal(L.evaluar(ctx(quimica), quimica.carreras.iqui, 'MATE-1203').estado, 'bloqueada');
  // IELC + ISIS piden inglés e idiomas, no el examen
  const mio = await cargarDatos();
  assert.deepEqual(L.requisitosSinCreditos(ctx(mio)).sort(), ['REQ-IDIOMAS', 'RLEC']);
  assert.ok(L.requisitosSinCreditos(ctx(mio, { 'EXAM-CLASIF': { estado: 'vista', intentos: [{ nota: null }] } })).includes('EXAM-CLASIF'));
});

test('pareja Eléctrica + Electrónica con Cálculo: plan integrado de 9 semestres, sin CLE, 16 de electivas entre las dos', async () => {
  const datos = await cargarDatos([{ id: 'iele', variante: 'calculo' }, { id: 'ielc', variante: 'calculo' }]);
  assert.equal(datos.pareja.id, 'ielc+iele');
  assert.equal(datos.parejaSinAplicar, null);
  const { ielc, iele } = datos.carreras;
  for (const car of [ielc, iele]) {
    assert.equal(car.planIntegrado.creditosTotales, 149);
    assert.equal(car.creditosPorSemestre['9'], 11);
    assert.equal(car.creditosTotales, 128);
    assert.ok(!car.bolsas.some((b) => b.id === 'CLE'));
    assert.deepEqual(car.bolsas.find((b) => b.id === 'ELECTIVAS-IELE').porSemestre, { '7-9': 8 });
  }
  assert.equal(iele.materias.find((m) => m.codigo === 'IELE-3118').semestre, 9);
  // En 7–9 las electivas van en una casilla "7-9", así que el validador solo suma el grupo: fijo cada semestre
  const en = (car, s) => car.materias.filter((m) => m.semestre === s).map((m) => m.codigo).sort();
  assert.deepEqual(en(ielc, 7), ['IELE-2009', 'IELE-3402', 'IELE-3502']);
  assert.deepEqual(en(ielc, 8), ['IELE-3006', 'IELE-3218']);
  assert.deepEqual(en(ielc, 9), []);
  assert.deepEqual(en(iele, 7), ['IELE-2009', 'IELE-3106', 'IELE-3402', 'IELE-3502']);
  assert.deepEqual(en(iele, 8), ['IELE-3006']);
  assert.deepEqual(en(iele, 9), ['IELE-3118']);
  assert.deepEqual(ielc.materias.find((m) => m.codigo === 'IELE-1218').alternativas, ['IELE-1118']);

  // Electivas: la verificación compartida suma las dos carreras; un curso puesto en las dos cuenta una vez
  const el = (bolsas) => ({ estado: 'vista', intentos: [{ nota: 4 }], nombre: 'Inventada', creditos: 3, bolsas });
  const ctx = {
    datos,
    avance: { version: 1, materias: { 'IELE-3600': el({ ielc: 'ELECTIVAS-IELE' }), 'IELE-3700': el({ iele: 'ELECTIVAS-IELE', ielc: 'ELECTIVAS-IELE' }) } },
    contarCurso: false,
  };
  const v = L.verificadorCompartido(ctx, 'ELECTIVAS-IELE');
  assert.equal(v.requeridos, 16);
  assert.equal(v.modo, 'suma');
  assert.equal(v.aprobados, 6);
});

test('pareja Eléctrica + Electrónica con Pre-Cálculo: no se aplica (no hay PDF integrado) y se avisa', async () => {
  const datos = await cargarDatos([{ id: 'ielc', variante: 'precalculo' }, { id: 'iele', variante: 'calculo' }]);
  assert.equal(datos.pareja, null);
  assert.equal(datos.parejaSinAplicar.id, 'ielc+iele');
  assert.ok(datos.carreras.ielc.bolsas.some((b) => b.id === 'CLE'));
  assert.equal(datos.carreras.ielc.creditosTotales, 134);
  assert.equal(datos.carreras.iele.planIntegrado, undefined);
});

test('Proyecto Retos IELX: una sola casilla (IELE-1118 / IELE-1218) en el planeador aunque cada carrera la escriba al revés', async () => {
  const { candidatas } = await import('../js/plan.js');
  const datos = await cargarDatos([{ id: 'iele', variante: 'calculo' }, { id: 'ielc', variante: 'calculo' }]);
  const lista = candidatas(datos, { version: 1, materias: {}, tareas: [] }, 0);
  const retos = lista.filter((x) => x.codigos.includes('IELE-1118') || x.codigos.includes('IELE-1218'));
  assert.equal(retos.length, 1);
  assert.deepEqual(retos[0].carreras, ['IELE', 'IELC']);
  assert.equal(L.claveDeEntrada({ codigo: 'IELE-1218', alternativas: ['IELE-1118'] }), 'IELE-1118|IELE-1218');
});
