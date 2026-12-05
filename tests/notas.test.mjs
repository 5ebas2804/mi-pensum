// Pruebas de la calculadora de notas, fechas, transiciones y validación del almacenamiento.
// Todas las notas son INVENTADAS.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularNotas, redondear2, diasHasta, fechaLocal, nuevoId } from '../js/notas.js';
import { aplicarEstado } from '../js/logica.js';
import { validarAvance } from '../js/almacen.js';

const ev = (porcentaje, nota = null) => ({ id: String(Math.random()), nombre: 'x', porcentaje, nota });

test('redondeo a dos decimales: 2.976 → 2.98 y 2.995 → 3.00 (aunque la coma flotante diga 2.99499…)', () => {
  assert.equal(redondear2(2.976), 2.98);
  assert.equal(redondear2(1.5 + 2.99 * 0.5), 3.0);
  assert.equal(redondear2(2.994), 2.99);
});

test('sin notas todavía: no divide por cero y necesita 3.00 en todo', () => {
  const c = calcularNotas([ev(30), ev(70)]);
  assert.equal(c.acumulada, null);
  assert.equal(c.restante, 100);
  assert.equal(c.necesita, 3.0);
  assert.equal(c.estado, 'posible');
});

test('parcialmente evaluada, con porcentajes sin registrar', () => {
  // 30 % con 4.0 y 30 % con 2.0 → aporta 1.8; faltan 40 % (sin registrar aún)
  const c = calcularNotas([ev(30, 4.0), ev(30, 2.0)]);
  assert.equal(c.acumulada, 3.0);
  assert.equal(c.pctEvaluado, 60);
  assert.equal(c.restante, 40);
  assert.equal(c.faltaRegistrar, 40);
  assert.equal(c.minimo, 1.8);
  assert.equal(c.maximo, 3.8);
  // 1.8 + 2.99·0.4 = 2.996 → 3.00 ✓ ; con 2.98 → 2.992 → 2.99 ✗
  assert.equal(c.necesita, 2.99);
});

test('nota objetivo distinta de 3.0', () => {
  // 50 % con 4.5 → 2.25. Para 4.0: 2.25 + 3.49·0.5 = 3.995 → 4.00
  assert.equal(calcularNotas([ev(50, 4.5)], 4.0).necesita, 3.49);
});

test('ya asegurada e imposible', () => {
  assert.equal(calcularNotas([ev(60, 5.0)]).estado, 'asegurada');
  const imposible = calcularNotas([ev(80, 1.0)]); // 0.8 + 5·0.2 = 1.8 como máximo
  assert.equal(imposible.estado, 'imposible');
  assert.equal(imposible.maximo, 1.8);
});

test('todo evaluado: nota final y si alcanza la meta', () => {
  const perdida = calcularNotas([ev(50, 3.0), ev(50, 2.95)]); // 2.975 → 2.98
  assert.equal(perdida.estado, 'cerrada');
  assert.equal(perdida.final, 2.98);
  assert.equal(perdida.alcanzaMeta, false);
  assert.equal(perdida.necesita, null);

  const pasa = calcularNotas([ev(50, 3.0), ev(50, 2.99)]); // 2.995 → 3.00
  assert.equal(pasa.final, 3.0);
  assert.equal(pasa.alcanzaMeta, true);
});

test('porcentajes que suman más de 100 % generan advertencia', () => {
  const c = calcularNotas([ev(60, 4), ev(50, 4)]);
  assert.equal(c.excede, true);
  assert.equal(c.pctTotal, 110);
});

test('tercios: 33.33 + 33.33 + 33.34 = 100 exacto; tres de 33.33 dejan 0.01 % pendiente', () => {
  const exacto = calcularNotas([ev(33.33, 3), ev(33.33, 3), ev(33.34, 3)]);
  assert.equal(exacto.estado, 'cerrada');
  assert.equal(exacto.final, 3.0);
  const casi = calcularNotas([ev(33.33, 3), ev(33.33, 3), ev(33.33, 3)]);
  assert.equal(casi.restante, 0.01);
  assert.equal(casi.estado, 'asegurada'); // 2.9997 → 3.00 aun sacando 0 en el 0.01 %
});

test('fechas en hora local y días restantes', () => {
  const hoy = new Date(2026, 11, 4, 23, 30); // 4 dic, 11:30 p. m.
  assert.equal(fechaLocal(hoy), '2026-12-04');
  assert.equal(diasHasta('2026-12-04', hoy), 0);
  assert.equal(diasHasta('2026-12-05', hoy), 1);
  assert.equal(diasHasta('2026-12-01', hoy), -3);
  assert.equal(diasHasta('2027-01-04', hoy), 31);
  assert.notEqual(nuevoId(), nuevoId());
});

test('transiciones y evaluaciones: repetir empieza limpio, corregir las conserva', () => {
  const evals = [ev(30, 4)];
  // Aprobada por error → En curso: conserva evaluaciones
  const aprobada = { estado: 'vista', intentos: [{ nota: 4 }], evaluaciones: evals, objetivo: 4 };
  assert.deepEqual(aplicarEstado(aprobada, 'curso').evaluaciones, evals);
  // Perdida → En curso (la repito): evaluaciones y objetivo se borran, la nota perdida queda
  const perdida = { estado: 'vista', intentos: [{ nota: 2.1 }], evaluaciones: evals, objetivo: 4 };
  const repite = aplicarEstado(perdida, 'curso');
  assert.equal(repite.evaluaciones, undefined);
  assert.equal(repite.objetivo, undefined);
  assert.deepEqual(repite.intentos, [{ nota: 2.1 }]);
  // En curso → Vista (cerrar materia): conserva las evaluaciones como referencia
  const cerrada = aplicarEstado({ estado: 'curso', intentos: [], evaluaciones: evals }, 'vista', 3.8);
  assert.deepEqual(cerrada.intentos, [{ nota: 3.8 }]);
  assert.deepEqual(cerrada.evaluaciones, evals);
});

test('almacenamiento: un avance de la Fase 2 sigue siendo válido y recibe tareas vacías', () => {
  const fase2 = { version: 1, materias: { 'MATE-1201': { estado: 'vista', intentos: [{ nota: 4.1 }] } } };
  const v = validarAvance(structuredClone(fase2));
  assert.deepEqual(v.tareas, []);
  assert.deepEqual(v.materias, fase2.materias);
});

test('almacenamiento: valida evaluaciones, objetivo y tareas', () => {
  const ok = {
    version: 1,
    materias: { 'IELE-1002': { estado: 'curso', intentos: [], objetivo: 4, evaluaciones: [ev(30, 4.2), ev(20)] } },
    tareas: [{ id: 'a1', titulo: 'Taller 3', codigo: 'IELE-1002', fecha: '2026-12-10', hecha: false }],
  };
  assert.doesNotThrow(() => validarAvance(structuredClone(ok)));

  const mal = (cambio) => {
    const x = structuredClone(ok);
    cambio(x);
    return () => validarAvance(x);
  };
  assert.throws(mal((x) => (x.materias['IELE-1002'].evaluaciones[0].porcentaje = 150)), /porcentaje/);
  assert.throws(mal((x) => (x.materias['IELE-1002'].evaluaciones[0].nota = 6)), /nota/);
  assert.throws(mal((x) => (x.materias['IELE-1002'].objetivo = 9)), /objetivo/);
  assert.throws(mal((x) => (x.tareas[0].fecha = '10/12/2026')), /fecha/);
  assert.throws(mal((x) => (x.tareas = {})), /tareas/);
});
