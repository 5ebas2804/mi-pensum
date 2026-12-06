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
  for (const id of ['ielc', 'iele', 'isis']) {
    const archivo = leer(`data/carreras/${id}.json`);
    const car = P.resolverCarrera(archivo, 'precalculo');
    assert.equal(car.variante.id, 'precalculo');
    assert.equal(car.materias.length, archivo.materias.length);
    assert.ok(car.materias.some((m) => m.codigo === 'MATE-1201'));
  }
  // El índice lista las carreras con su archivo, y cada archivo dice el mismo id
  const indice = leer('data/carreras/index.json').carreras;
  for (const quiero of ['ielc', 'iele', 'isis']) assert.ok(indice.some((c) => c.id === quiero), quiero);
  for (const c of indice) assert.equal(leer(c.archivo).id, c.id);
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

// ---------- escoger el programa (pantalla de primera vez y "Cambiar programa") ----------

const indicePrueba = [
  { id: 'ielc', nombre: 'Electrónica', sigla: 'IELC' },
  { id: 'isis', nombre: 'Sistemas', sigla: 'ISIS' },
  { id: 'iqui', nombre: 'Química', sigla: 'IQUI' },
];

test('armarPrograma: una carrera, doble programa y los errores que se ven en pantalla', () => {
  assert.deepEqual(P.armarPrograma({ principal: 'isis', varPrincipal: 'calculo', doble: false, segunda: 'ielc' }), {
    carreras: [{ id: 'isis', variante: 'calculo' }], // "no" a doble: la segunda escogida antes se ignora
  });
  assert.deepEqual(P.armarPrograma({ principal: 'ielc', varPrincipal: 'precalculo', doble: true, segunda: 'isis', varSegunda: 'precalculo' }), structuredClone(P.PROGRAMA_POR_DEFECTO));
  assert.throws(() => P.armarPrograma({}), /Escoge tu carrera/);
  assert.throws(() => P.armarPrograma({ principal: 'ielc', doble: true }), /segunda carrera/);
  assert.throws(() => P.armarPrograma({ principal: 'ielc', doble: true, segunda: 'ielc' }), /misma/);
});

test('borradorDesde: el formulario abre con mi programa y vuelve a dar lo mismo', () => {
  const b = P.borradorDesde(P.PROGRAMA_POR_DEFECTO);
  assert.deepEqual(b, { principal: 'ielc', varPrincipal: 'precalculo', doble: true, segunda: 'isis', varSegunda: 'precalculo' });
  assert.ok(P.mismoPrograma(P.armarPrograma(b), P.PROGRAMA_POR_DEFECTO));
  assert.deepEqual(P.borradorDesde(undefined).doble, false); // primera vez: todo vacío
});

test('opcionesSegunda y varianteSugerida', () => {
  assert.deepEqual(P.opcionesSegunda(indicePrueba, 'isis').map((c) => c.id), ['ielc', 'iqui']);
  const vs = [{ id: 'precalculo' }, { id: 'calculo' }];
  assert.equal(P.varianteSugerida(vs, 'calculo'), 'calculo'); // la misma que la otra carrera
  assert.equal(P.varianteSugerida(vs, 'no-tiene'), 'precalculo'); // si no, la primera
  assert.equal(P.varianteSugerida([], 'calculo'), undefined);
});

test('mismoPrograma y carrerasDesconocidas', () => {
  const a = { carreras: [{ id: 'ielc', variante: 'precalculo' }, { id: 'isis', variante: 'precalculo' }] };
  assert.ok(P.mismoPrograma(a, structuredClone(a)));
  assert.ok(!P.mismoPrograma(a, { carreras: [...a.carreras].reverse() })); // cambia la principal
  assert.ok(!P.mismoPrograma(a, { carreras: [a.carreras[0], { id: 'isis', variante: 'calculo' }] }));
  assert.deepEqual(P.carrerasDesconocidas(a, indicePrueba), []);
  assert.deepEqual(P.carrerasDesconocidas({ carreras: [{ id: 'imec' }, { id: 'isis' }] }, indicePrueba), ['imec']);
});

test('cambiar de programa y volver deja el avance EXACTAMENTE igual (no se borra nada)', () => {
  const original = {
    ...avanceViejo(),
    programa: structuredClone(P.PROGRAMA_POR_DEFECTO),
    materias: {
      'MATE-1201': { estado: 'vista', intentos: [{ nota: 4.2 }] },
      'XDEP-1000': { estado: 'vista', intentos: [{ nota: null }], nombre: 'Inventada', creditos: 1, bolsas: { ielc: 'CLE', isis: 'CLE' } },
    },
    tareas: [{ id: 't1', titulo: 'Taller', fecha: '2026-12-10', hecha: false, codigo: null }],
    plan: { limite: 20, periodos: [{ id: 'p1', nombre: '2027-1', intersemestral: false, items: [{ id: 'i1', cupo: true, nombre: 'CLE', creditos: 3, bolsas: { ielc: 'CLE' } }] }] },
  };
  const soloIsis = P.conPrograma(original, { carreras: [{ id: 'isis', variante: 'precalculo' }] });
  assert.deepEqual(soloIsis.programa, { carreras: [{ id: 'isis', variante: 'precalculo' }] });
  assert.deepEqual(soloIsis.materias, original.materias); // las bolsas de IELC siguen ahí
  assert.deepEqual(soloIsis.plan, original.plan);
  const deVuelta = P.conPrograma(soloIsis, P.PROGRAMA_POR_DEFECTO);
  assert.deepEqual(deVuelta, original);
  assert.doesNotThrow(() => almacen.validarAvance(structuredClone(soloIsis)));
  assert.throws(() => P.conPrograma(original, { carreras: [] }), /1 o 2/);
});

// ---------- excepciones por pareja ----------

test('aplicarPareja: cambia solo lo que dice el archivo de la pareja, después de la variante', () => {
  const otra = { ...structuredClone(base), id: 'otra', sigla: 'OTR', variantes: [{ id: 'normal', nombre: 'Normal' }] };
  const carreras = { prueba: P.resolverCarrera(base, 'normal'), otra: P.resolverCarrera(otra, 'normal') };
  const pareja = {
    id: 'otra+prueba',
    cambios: { prueba: { cambiar: { 'BBBB-1000': { area: 'y' } }, bolsas: { CLE: { creditos: 1 } } } },
  };
  const r = P.aplicarPareja(carreras, pareja);
  assert.equal(r.prueba.materias.find((m) => m.codigo === 'BBBB-1000').area, 'y');
  assert.equal(r.prueba.bolsas.find((b) => b.id === 'CLE').creditos, 1);
  assert.equal(r.otra, carreras.otra); // la otra carrera no se toca
  assert.equal(carreras.prueba.bolsas.find((b) => b.id === 'CLE').creditos, 3); // ni la original
  assert.deepEqual(Object.keys(r), ['prueba', 'otra']); // la principal sigue de primera
  assert.deepEqual(P.aplicarPareja(carreras, null), carreras); // sin pareja: igual
  assert.throws(() => P.aplicarPareja(carreras, { id: 'x', cambios: { nadie: {} } }), /nadie/);
});

test('parejaEnIndice: no importa el orden en que escojo las carreras', () => {
  const dobles = [{ id: 'ielc+isis', archivo: 'data/dobles/ielc+isis.json' }];
  assert.equal(P.parejaEnIndice(dobles, 'isis', 'ielc'), dobles[0]);
  assert.equal(P.parejaEnIndice(dobles, 'ielc', 'isis'), dobles[0]);
  assert.equal(P.parejaEnIndice(dobles, 'ielc', 'iele'), null); // sin archivo: reglas normales
  assert.equal(P.parejaEnIndice(undefined, 'ielc', 'isis'), null);
});

// ---------- pénsums nuevos (fase E) ----------

test('IELC iniciando con Cálculo: sin Pre-Cálculo, CLE de 6 y todo corrido un semestre antes', () => {
  const car = P.resolverCarrera(leer('data/carreras/ielc.json'), 'calculo');
  const sem = (c) => car.materias.find((m) => m.codigo === c)?.semestre;
  assert.equal(car.variante.nombre, 'Iniciando con Cálculo');
  assert.equal(sem('MATE-1201'), undefined);
  assert.equal(sem('MATE-1203'), 1);
  assert.equal(sem('FISI-1528'), 3);
  assert.equal(sem('IELE-3218'), 8);
  assert.equal(car.materias.find((m) => m.codigo === 'MATE-1203').nota, null); // la nota de Pre-Cálculo no aplica
  assert.equal(car.bolsas.find((b) => b.id === 'CLE').creditos, 6);
  assert.deepEqual(car.bolsas.find((b) => b.id === 'EFI').porSemestre, { 6: 3 });
  // Los requisitos no cambian entre versiones
  const pc = P.resolverCarrera(leer('data/carreras/ielc.json'), 'precalculo');
  for (const m of car.materias)
    assert.deepEqual(m.requisitos, pc.materias.find((x) => x.codigo === m.codigo).requisitos, m.codigo);
});

test('ISIS iniciando con Cálculo: sin Pre-Cálculo, Cálculo sin requisitos y dos Electivas en Ciencias', () => {
  const car = P.resolverCarrera(leer('data/carreras/isis.json'), 'calculo');
  const m = (c) => car.materias.find((x) => x.codigo === c);
  assert.equal(m('MATE-1201'), undefined);
  assert.equal(m('MATE-1203').semestre, 1);
  assert.deepEqual(m('MATE-1203').requisitos, []);
  assert.equal(m('MATE-1214').semestre, 2);
  assert.deepEqual(car.bolsas.find((b) => b.id === 'ECIENCIAS').porSemestre, { 2: 3, 3: 3 });
  // Tal cual el PDF: ISIS-1107 sigue pidiendo MATE-1201 (duda anotada en la nota)
  assert.deepEqual(m('ISIS-1107').requisitos, [[{ c: 'ISIS-1221' }], [{ c: 'MATE-1201' }]]);
  assert.match(m('ISIS-1107').nota, /por confirmar/);
});

test('IELE con Pre-Cálculo: proyectos propios (IELE-1118, IELE-3118) y Transición Energética con dos códigos', () => {
  const car = P.resolverCarrera(leer('data/carreras/iele.json'), 'precalculo');
  const m = (c) => car.materias.find((x) => x.codigo === c);
  assert.equal(car.creditosTotales, 134);
  assert.equal(m('IELE-1118').semestre, 1);
  assert.deepEqual(m('IELE-2110').alternativas, ['CBCO-1468']);
  assert.ok(m('IELE-3118').requisitos.some((g) => g[0].c === '@NIVEL2'));
  assert.equal(m('IELE-1218'), undefined); // el proyecto de IELC no está en IELE
});

test('IELE iniciando con Cálculo: requisitos de segundo semestre como en las otras versiones, con la duda anotada', () => {
  const car = P.resolverCarrera(leer('data/carreras/iele.json'), 'calculo');
  const m = (c) => car.materias.find((x) => x.codigo === c);
  assert.equal(m('MATE-1201'), undefined);
  for (const c of ['IELE-1002', 'MATE-1214', 'MATE-1105', 'FISI-1518']) {
    assert.equal(m(c).semestre, 2, c);
    assert.deepEqual(m(c).requisitos, [[{ c: 'MATE-1203' }]], c); // nunca la materia misma
    assert.match(m(c).nota, /Por confirmar/, c);
  }
  assert.equal(m('IELE-2010').semestre, 7);
  assert.equal(car.bolsas.find((b) => b.id === 'CLE').creditos, 6);
});

test('IQUI: ciclos 8A/8B, correquisitos punteados y Cálculo con examen de clasificación o Pre-Cálculo', () => {
  const car = P.resolverCarrera(leer('data/carreras/iqui.json'), undefined);
  const m = (c) => car.materias.find((x) => x.codigo === c);
  assert.equal(car.creditosTotales, 134);
  assert.equal(m('ESCR-1101').ciclo, '8A');
  assert.deepEqual(m('ESCR-1102').requisitos, [[{ c: 'ESCR-1101', co: true }]]);
  assert.deepEqual(m('MATE-1203').requisitos, [[{ c: 'MATE-1201' }, { c: 'EXAM-CLASIF' }]]);
  // Los laboratorios y talleres de 0 créditos no son materias aparte
  assert.ok(!car.materias.some((x) => /L$|T$/.test(x.codigo)));
  assert.equal(car.bolsas.reduce((s, b) => s + b.creditos, 0), 14 + 12 + 3 + 3 + 3 + 6);
});

test('numeroDeSemestres: sale de los datos (8 en las carreras de hoy; un rango "7-9" llega a 9)', () => {
  for (const id of ['ielc', 'iele', 'isis', 'iqui']) {
    const base = leer(`data/carreras/${id}.json`);
    for (const v of base.variantes) assert.equal(P.numeroDeSemestres(P.resolverCarrera(base, v.id)), 8, `${id}·${v.id}`);
  }
  const inventada = { materias: [{ semestre: 2 }], bolsas: [{ porSemestre: { '7-9': 8 } }], creditosPorSemestre: { 1: 3 } };
  assert.equal(P.numeroDeSemestres(inventada), 9);
});
