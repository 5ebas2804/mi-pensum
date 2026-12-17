// Pruebas del planeador (js/plan.js). Datos INVENTADOS.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../js/plan.js';
import { validarAvance } from '../js/almacen.js';

const leer = (ruta) => JSON.parse(readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8'));
const eq = leer('data/equivalencias.json');
const datos = {
  catalogo: leer('data/materias.json').materias,
  equivalencias: eq.equivalencias,
  externos: eq.codigosExternos,
  carreras: { ielc: leer('data/carreras/ielc.json'), isis: leer('data/carreras/isis.json') },
};

const vista = (nota = 4.0) => ({ estado: 'vista', intentos: [{ nota }] });
const curso = () => ({ estado: 'curso', intentos: [] });
let n = 0;
const mat = (codigo) => ({ id: `i${++n}`, codigo });
const cupo = (creditos, bolsas, nombre = 'Cupo') => ({ id: `i${++n}`, cupo: true, nombre, creditos, bolsas });
const periodo = (nombre, items, intersemestral = false) => ({ id: `p${++n}`, nombre, intersemestral, items });
const avanceCon = (materias, periodos, limite = 18) => ({ version: 1, materias, tareas: [], plan: { limite, periodos } });

const avisosDe = (av, codigo) =>
  P.revisarPlan(datos, av)
    .periodos.flatMap((p) => p.items)
    .filter((x) => x.item.codigo === codigo)
    .flatMap((x) => x.avisos);
const errores = (av, codigo) => avisosDe(av, codigo).filter((a) => a.nivel === 'error');

test('nombres de periodos', () => {
  assert.equal(P.periodoSiguiente(new Date(2026, 11, 4)), '2027-1');
  assert.equal(P.periodoSiguiente(new Date(2027, 2, 1)), '2027-2');
  assert.equal(P.nombreDespues('2027-1'), '2027-2');
  assert.equal(P.nombreDespues('2027-2'), '2028-1');
  assert.equal(P.nombreDespues('Vacaciones'), '');
  assert.equal(P.nombreDespues('2027-2 (opción B)'), '2028-1');
  assert.equal(P.nombreDespues('2027-20'), '');
  const plan = { periodos: [periodo('2027-1', []), periodo('Intersemestral 2027', [], true)] };
  assert.equal(P.nombreParaNuevo(plan), '2027-2');
});

test('prerrequisito: antes ✓, en el mismo periodo ✗, después ✗, sin planear ✗', () => {
  const ccom = { 'CCOM-1000': vista() }; // IELE-1082 también pide el requisito de español
  const antes = avanceCon(ccom, [periodo('2027-1', [mat('IELE-1081')]), periodo('2027-2', [mat('IELE-1082')])]);
  assert.deepEqual(errores(antes, 'IELE-1082'), []);

  const mismo = avanceCon(ccom, [periodo('2027-1', [mat('IELE-1081'), mat('IELE-1082')])]);
  assert.match(errores(mismo, 'IELE-1082')[0].texto, /IELE-1081.*este mismo periodo/);

  const despues = avanceCon(ccom, [periodo('2027-1', [mat('IELE-1082')]), periodo('2027-2', [mat('IELE-1081')])]);
  assert.match(errores(despues, 'IELE-1082')[0].texto, /está en 2027-2/);

  const sin = avanceCon(ccom, [periodo('2027-1', [mat('IELE-1082')])]);
  assert.match(errores(sin, 'IELE-1082')[0].texto, /no está en el plan/);
});

test('el aviso encuentra requisitos cumplidos por equivalencia planeada después', () => {
  // ISIS-1511 pide ESCR-1102, que se cumple con CCOM-1000
  const av = avanceCon({ 'ISIS-1225': vista() }, [periodo('2027-1', [mat('ISIS-1511')]), periodo('2027-2', [mat('CCOM-1000')])]);
  const e = errores(av, 'ISIS-1511');
  assert.equal(e.length, 1);
  assert.match(e[0].texto, /ESCR-1102.*está en 2027-2/);
});

test('correquisito: en el mismo periodo ✓, en uno posterior ✗', () => {
  const base = { 'IELE-1002': vista(), 'MATE-1203': vista(), 'FISI-1518': vista(), 'CCOM-1000': vista() };
  const juntas = avanceCon(base, [periodo('2027-1', [mat('IELE-2206'), mat('MATE-1214'), mat('FISI-1528')])]);
  assert.deepEqual(errores(juntas, 'IELE-2206'), []);

  const tarde = avanceCon(base, [
    periodo('2027-1', [mat('IELE-2206'), mat('FISI-1528')]),
    periodo('2027-2', [mat('MATE-1214')]),
  ]);
  const e = errores(tarde, 'IELE-2206');
  assert.equal(e.length, 1);
  assert.match(e[0].texto, /Correquisito: MATE-1214/);
});

test('lo que veo hoy se da por aprobado, y el avance real no se modifica', () => {
  const av = avanceCon({ 'IELE-1081': curso(), 'CCOM-1000': vista() }, [periodo('2027-1', [mat('IELE-1082')])]);
  const copia = structuredClone(av);
  assert.deepEqual(errores(av, 'IELE-1082'), []);
  P.resumenPlan(datos, av);
  P.candidatas(datos, av, 0);
  assert.deepEqual(av, copia);
});

test('carga alta: 18 créditos no avisa, 19 sí; los intersemestrales no tienen tope', () => {
  const b = { ielc: 'CBU' };
  const av = avanceCon({}, [
    periodo('2027-1', [cupo(10, b), cupo(8, b)]),
    periodo('2027-2', [cupo(10, b), cupo(9, b)]),
    periodo('Intersemestral', [cupo(10, b), cupo(9, b)], true),
  ]);
  const r = P.revisarPlan(datos, av).periodos;
  assert.deepEqual(r.map((p) => [p.creditos, p.cargaAlta]), [[18, false], [19, true], [19, false]]);
});

test('repetidas: la misma materia (o su alternativa) dos veces, o una ya aprobada', () => {
  const av = avanceCon({ 'MATE-1201': vista() }, [
    periodo('2027-1', [mat('MATE-2210'), mat('MATE-1201')]),
    periodo('2027-2', [mat('MATE-2211')]),
  ]);
  assert.ok(errores(av, 'MATE-2211').some((a) => /Ya está en el plan \(2027-1\)/.test(a.texto)));
  assert.ok(errores(av, 'MATE-1201').some((a) => /Ya la aprobaste/.test(a.texto)));
  assert.ok(!errores(av, 'MATE-2210').some((a) => /Ya está en el plan/.test(a.texto)));
});

test('repetir una perdida: planearla de nuevo la cuenta como aprobada después', () => {
  const av = avanceCon({ 'MATE-1201': vista(), 'MATE-1203': vista(2.0) }, [
    periodo('2027-1', [mat('MATE-1203')]),
    periodo('2027-2', [mat('MATE-1214')]),
  ]);
  assert.deepEqual(errores(av, 'MATE-1203'), []);
  assert.deepEqual(errores(av, 'MATE-1214'), []);
});

test('física en ISIS: Física I y II planeadas cubren Física A y B', () => {
  const av = avanceCon({}, [periodo('2027-1', [mat('FISI-1518')]), periodo('2027-2', [mat('FISI-1528')])]);
  const cands = P.candidatas(datos, av, 2).map((c) => c.codigo);
  assert.ok(!cands.includes('FISI-1418') && !cands.includes('FISI-B'));
  const isis = P.resumenPlan(datos, av).find((r) => r.carrera.id === 'isis');
  assert.ok(!isis.sinUbicar.includes('FISI-B'));
});

test('requisitos de 0 créditos (RLEC) se pueden planear y cumplen la regla de inglés', () => {
  assert.ok(P.candidatas(datos, avanceCon({}, [periodo('2027-1', [])]), 0).some((c) => c.codigo === 'RLEC'));
  const base = { 'IELE-1200': vista(), 'IELE-2202': vista(), 'CCOM-1000': vista() };
  const sinRlec = avanceCon(base, [periodo('2027-1', [mat('IELE-3222')])]);
  assert.ok(errores(sinRlec, 'IELE-3222').some((a) => /inglés/i.test(a.texto)));
  const conRlec = avanceCon(base, [periodo('2027-1', [mat('RLEC')]), periodo('2027-2', [mat('IELE-3222')])]);
  assert.ok(!errores(conRlec, 'IELE-3222').some((a) => /inglés/i.test(a.texto)));
});

test('cupos de bolsa: aprobado, en curso y planeado se cuentan por separado', () => {
  const cbuReal = { estado: 'vista', intentos: [{ nota: 4 }], nombre: 'CBU inventado', creditos: 3, bolsas: { ielc: 'CBU', isis: 'CBU' } };
  const cbuCurso = { ...cbuReal, estado: 'curso', intentos: [] };
  const av = avanceCon({ 'XCBU-0001': cbuReal, 'XCBU-0002': cbuCurso }, [
    periodo('2027-1', [cupo(3, { ielc: 'CBU', isis: 'CBU' }, 'CBU'), cupo(3, { ielc: 'CLE' }, 'Curso libre')]),
  ]);
  const ielc = P.resumenPlan(datos, av).find((r) => r.carrera.id === 'ielc');
  const cbu = ielc.bolsas.find((b) => b.bolsa.id === 'CBU');
  assert.deepEqual([cbu.aprobados, cbu.curso, cbu.planeados], [3, 3, 3]);
  const cle = ielc.bolsas.find((b) => b.bolsa.id === 'CLE');
  assert.deepEqual([cle.completaHoy, cle.completaConPlan], [false, true]);
  // En ISIS el cupo libre no se asignó: su CLE sigue sin planear
  const isis = P.resumenPlan(datos, av).find((r) => r.carrera.id === 'isis');
  assert.equal(isis.bolsas.find((b) => b.bolsa.id === 'CLE').planeados, 0);
});

test('candidatas: primero las disponibles; no aparecen las aprobadas ni las ya planeadas', () => {
  const av = avanceCon({ 'MATE-1201': vista(), 'CCOM-1000': vista() }, [periodo('2027-1', [mat('IELE-1081')])]);
  const c = P.candidatas(datos, av, 0);
  assert.equal(c[0].estado, 'disponible');
  assert.ok(!c.some((x) => x.codigo === 'MATE-1201' || x.codigo === 'IELE-1081'));
  // En el periodo siguiente, IELE-1082 ya está disponible porque IELE-1081 va antes
  const sig = P.candidatas({ ...datos }, { ...av, plan: { ...av.plan, periodos: [...av.plan.periodos, periodo('2027-2', [])] } }, 1);
  assert.equal(sig.find((x) => x.codigo === 'IELE-1082').estado, 'disponible');
});

test('almacenamiento: un avance sin plan sigue siendo válido; un plan mal formado no', () => {
  assert.doesNotThrow(() => validarAvance({ version: 1, materias: {}, tareas: [] }));
  const ok = avanceCon({}, [periodo('2027-1', [mat('IELE-1081'), cupo(3, { ielc: 'CBU' }, 'CBU')])]);
  assert.doesNotThrow(() => validarAvance(structuredClone(ok)));
  const mal = (cambio) => {
    const x = structuredClone(ok);
    cambio(x);
    return () => validarAvance(x);
  };
  assert.throws(mal((x) => (x.plan.limite = -1)), /límite/);
  assert.throws(mal((x) => (x.plan.periodos = {})), /periodos/);
  assert.throws(mal((x) => (x.plan.periodos[0].items[1].creditos = 'tres')), /créditos/);
  assert.throws(mal((x) => delete x.plan.periodos[0].items[0].codigo), /ítem/);
});

// ---------- Escoger con qué curso lleno una casilla, y empezar lo planeado ----------

const L = await import('../js/logica.js');
const codigos = (av, i = 0) => av.plan.periodos[i].items.map((x) => x.codigo ?? 'CUPO');

test('candidatas: cada código y cada equivalencia es una opción (MATE-2303; ESCR-1101 + ESCR-1102)', () => {
  const c = P.candidatas(datos, avanceCon({}, [periodo('2027-1', [])]), 0);
  const ops = (codigo) => c.find((x) => x.codigo === codigo).opciones.map((o) => [o.codigos.join('+'), o.creditos]);
  assert.deepEqual(ops('MATE-2301'), [['MATE-2301', 3], ['MATE-2303', 3]]);
  assert.deepEqual(ops('CCOM-1000'), [['CCOM-1000', 3], ['ESCR-1101+ESCR-1102', 4]]);
  // Si ya vi ESCR-1101, de esa opción solo falta ESCR-1102
  const d = P.candidatas(datos, avanceCon({ 'ESCR-1101': vista() }, [periodo('2027-1', [])]), 0);
  assert.deepEqual(d.find((x) => x.codigo === 'CCOM-1000').opciones[1].codigos, ['ESCR-1102']);
});

test('cambiarCurso: otro código, o CCOM-1000 por los dos de escritura y de vuelta', () => {
  const av = avanceCon({}, [periodo('2027-1', [mat('MATE-2301'), mat('CCOM-1000')]), periodo('2027-2', [])]);
  const [ecu, ccom] = av.plan.periodos[0].items.map((x) => x.id);
  assert.equal(P.cambiarCurso(datos, av, ecu, ['MATE-2303']), true);
  assert.equal(P.cambiarCurso(datos, av, ccom, ['ESCR-1101', 'ESCR-1102']), true);
  assert.deepEqual(codigos(av), ['MATE-2303', 'ESCR-1101', 'ESCR-1102']);
  assert.equal(P.revisarPlan(datos, av).periodos[0].creditos, 3 + 2 + 2);
  assert.ok(!P.resumenPlan(datos, av)[0].sinUbicar.some((c) => c === 'CCOM-1000' || c === 'MATE-2301'));
  // ESCR-1102 en el semestre siguiente: al volver a CCOM-1000 salen los dos
  av.plan.periodos[1].items.push(av.plan.periodos[0].items.pop());
  assert.equal(P.cambiarCurso(datos, av, ccom, ['CCOM-1000']), true);
  assert.deepEqual([codigos(av), codigos(av, 1)], [['MATE-2303', 'CCOM-1000'], []]);
  validarAvance(av);
});

test('cambiarCurso: no repite lo que ya vi', () => {
  const av = avanceCon({ 'ESCR-1101': vista() }, [periodo('2027-1', [mat('CCOM-1000')])]);
  P.cambiarCurso(datos, av, av.plan.periodos[0].items[0].id, ['ESCR-1101', 'ESCR-1102']);
  assert.deepEqual(codigos(av), ['ESCR-1102']);
});

test('pasarACurso: sale del plan y queda En curso; una perdida conserva su nota y una aprobada no se toca', () => {
  const av = avanceCon({ 'IELE-1082': vista(2.1), 'IELE-1081': vista(4.5) }, [periodo('2027-1', [mat('MATE-2303'), mat('IELE-1082'), mat('IELE-1081')])]);
  const [a, b, c] = av.plan.periodos[0].items.map((x) => x.id);
  assert.equal(P.pasarACurso(av, a), true);
  assert.equal(P.pasarACurso(av, b), true);
  assert.equal(P.pasarACurso(av, c), false);
  assert.deepEqual(av.materias['MATE-2303'], { estado: 'curso', intentos: [] });
  assert.deepEqual(av.materias['IELE-1082'], { estado: 'curso', intentos: [{ nota: 2.1 }] });
  assert.deepEqual(av.materias['IELE-1081'], vista(4.5));
  assert.deepEqual(codigos(av), ['IELE-1081']);
  validarAvance(av);
});

test('un cupo que pasa a En curso cuenta una sola vez en su bolsa', () => {
  const av = avanceCon({}, [periodo('2027-1', [cupo(3, { ielc: 'CBU', isis: 'CBU' })])]);
  const cbu = () => P.resumenPlan(datos, av)[0].bolsas.find((x) => x.bolsa.id === 'CBU');
  assert.deepEqual([cbu().curso, cbu().planeados], [0, 3]);
  av.materias['CBCA-1000'] = { ...curso(), nombre: 'Inventada', creditos: 3, bolsas: { ielc: 'CBU', isis: 'CBU' } };
  P.quitarDelPlan(av, av.plan.periodos[0].items[0].id);
  assert.deepEqual([cbu().curso, cbu().planeados], [3, 0]);
  validarAvance(av);
});

test('plan: avisa si la casilla ya se cubre con otro curso', () => {
  const p = () => [periodo('2027-1', [mat('MATE-2301'), mat('CCOM-1000')])];
  const av = avanceCon({ 'MATE-2303': curso(), 'ESCR-1101': vista(), 'ESCR-1102': curso() }, p());
  for (const c of ['MATE-2301', 'CCOM-1000']) assert.match(errores(av, c)[0].texto, /cubres con otro curso/);
  assert.ok(!errores(avanceCon({ 'ESCR-1101': vista() }, p()), 'CCOM-1000').length);
});

test('equivalencia en curso: todos los cursos vistos o en curso, y al menos uno en curso', () => {
  const en = (materias) => L.enCurso({ datos, avance: { version: 1, materias } }, datos.carreras.isis, 'CCOM-1000');
  assert.equal(en({ 'ESCR-1101': curso() }), false);
  assert.equal(en({ 'ESCR-1101': vista(), 'ESCR-1102': curso() }), true);
  assert.equal(en({ 'ESCR-1101': vista(2), 'ESCR-1102': curso() }), false);
  // El avance suma la casilla (3), no los créditos reales (4); y vale como correquisito
  const ctx = { datos, avance: { version: 1, materias: { 'ESCR-1101': curso(), 'ESCR-1102': curso() } } };
  assert.equal(L.progreso(ctx, datos.carreras.isis).curso, 3);
  assert.ok(!L.evaluar(ctx, datos.carreras.isis, 'ISIS-1611').correquisitos.length);
});

test('al reemplazar un curso se conservan solo sus intentos perdidos', () => {
  assert.equal(L.soloPerdidas(vista(4)), null);
  const r = L.soloPerdidas({ estado: 'curso', intentos: [{ nota: 2.5 }], evaluaciones: [], objetivo: 4 });
  assert.deepEqual(r, { estado: 'vista', intentos: [{ nota: 2.5 }] });
});
