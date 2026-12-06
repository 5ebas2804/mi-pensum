// Pruebas de js/logica.js con datos INVENTADOS (nunca notas reales: el repo es público).
// Uso: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logica.js';

const leer = (ruta) => JSON.parse(readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8'));
const eq = leer('data/equivalencias.json');
const datos = {
  catalogo: leer('data/materias.json').materias,
  equivalencias: eq.equivalencias,
  externos: eq.codigosExternos,
  carreras: { ielc: leer('data/carreras/ielc.json'), isis: leer('data/carreras/isis.json') },
  pareja: leer('data/dobles/ielc+isis.json'), // los 6 créditos de CLE compartidos
};
const { ielc, isis } = datos.carreras;

// Atajos para armar un avance de prueba
const vista = (nota = 4.0) => ({ estado: 'vista', intentos: [{ nota }] });
const curso = () => ({ estado: 'curso', intentos: [] });
const ctxCon = (materias, contarCurso = false) => ({ datos, avance: { version: 1, materias }, contarCurso });

test('sin avance: materias de primer semestre disponibles, las demás bloqueadas', () => {
  const ctx = ctxCon({});
  assert.equal(L.evaluar(ctx, ielc, 'IELE-1218').estado, 'disponible');
  const r = L.evaluar(ctx, ielc, 'IELE-1082');
  assert.equal(r.estado, 'bloqueada');
  assert.deepEqual(r.faltan[0].grupo.map((o) => o.c), ['IELE-1081']);
});

test('estados: vista, perdida, curso, aprobada sin nota', () => {
  const ctx = ctxCon({
    'MATE-1201': vista(3.0),
    'MATE-1203': vista(2.9),
    'ISIS-1221': curso(),
    RLEC: { estado: 'vista', intentos: [{ nota: null }] },
  });
  assert.equal(L.estadoDe(ctx, 'MATE-1201'), 'vista');
  assert.equal(L.estadoDe(ctx, 'MATE-1203'), 'perdida');
  assert.equal(L.estadoDe(ctx, 'ISIS-1221'), 'curso');
  assert.equal(L.estadoDe(ctx, 'RLEC'), 'vista');
  assert.equal(L.estadoDe(ctx, 'DERE-1300'), 'pendiente');
});

test('alternativas: MATE-2211 cumple el correquisito MATE-2210 de IELE-2100', () => {
  const ctx = ctxCon({ 'MATE-2211': vista(), 'IELE-1002': vista(), 'FISI-1528': vista(), 'CCOM-1000': vista() });
  assert.equal(L.cumple(ctx, ielc, 'MATE-2210'), true);
  assert.equal(L.evaluar(ctx, ielc, 'IELE-2100').estado, 'disponible');
});

test('equivalencias: ESCR-1101 + ESCR-1102 cumplen CCOM-1000 (y no hay ciclo infinito)', () => {
  assert.equal(L.cumple(ctxCon({ 'ESCR-1101': vista() }), isis, 'CCOM-1000'), false);
  const ctx = ctxCon({ 'ESCR-1101': vista(), 'ESCR-1102': vista() });
  assert.equal(L.cumple(ctx, isis, 'CCOM-1000'), true);
  assert.equal(L.cumple(ctx, ielc, 'CCOM-1000'), true);
  // Al revés: quien vio CCOM-1000 cumple el ESCR-1102 que pide ISIS-1511
  assert.equal(L.cumple(ctxCon({ 'CCOM-1000': vista() }), isis, 'ESCR-1102'), true);
});

test('bloque de física en ISIS: Física I + II cubren Física A y Física B', () => {
  const soloI = ctxCon({ 'FISI-1518': vista() });
  assert.equal(L.cumple(soloI, isis, 'FISI-1418'), true);
  assert.equal(L.cumple(soloI, isis, 'FISI-B'), false);

  const ctx = ctxCon({ 'FISI-1518': vista(), 'FISI-1528': vista() });
  assert.equal(L.cumple(ctx, isis, 'FISI-1418'), true);
  assert.equal(L.cumple(ctx, isis, 'FISI-B'), true);
  // ...y cuentan 6 créditos en el progreso de ISIS
  assert.equal(L.progreso(ctx, isis).aprobados, 6);
  // Viendo Física II con Física I aprobada: el cupo de Física B queda "en curso" (3 cr, no 6)
  const viendoII = ctxCon({ 'FISI-1518': vista(), 'FISI-1528': curso() });
  assert.equal(L.enCurso(viendoII, isis, 'FISI-B'), true);
  assert.equal(L.progreso(viendoII, isis).curso, 3);
  // En IELC no existe esa homologación
  assert.equal(L.cumple(ctxCon({ 'FISI-1418': vista() }), ielc, 'FISI-1518'), false);
});

test('reglas generales: RLEC para IELE-3xxx desde 5.º semestre y CCOM-1000 para IELE desde 3.º', () => {
  const base = { 'IELE-1200': vista(), 'IELE-2202': vista() };
  const r = L.evaluar(ctxCon(base), ielc, 'IELE-3222');
  assert.equal(r.estado, 'bloqueada');
  assert.ok(r.faltan.some((f) => f.regla?.id === 'INGLES'));

  const r2 = L.evaluar(ctxCon({ 'IELE-1200': vista() }), ielc, 'IELE-2202');
  assert.ok(r2.faltan.some((f) => f.regla?.id === 'ESPANOL'));
  assert.equal(L.evaluar(ctxCon({ 'IELE-1200': vista(), 'CCOM-1000': vista() }), ielc, 'IELE-2202').estado, 'disponible');

  // ISIS semestre 6+: RLEC y CCOM-1000
  const r3 = L.evaluar(ctxCon({ 'ISIS-1107': vista(), 'ISIS-1226': vista(), 'IIND-2106': vista() }), isis, 'ISIS-2112');
  assert.deepEqual(r3.faltan.map((f) => f.regla?.id).sort(), ['SEMESTRES-6-8', 'SEMESTRES-6-8']);
});

test('@NIVEL2 solo avisa; @NIVEL-1-2 bloquea Proyecto de Grado', () => {
  const ctx = ctxCon({});
  const r = L.evaluar(ctx, ielc, 'IELE-3218');
  assert.ok(r.avisos.length === 1);
  assert.ok(!r.faltan.some((f) => f.grupo.some((o) => o.c === '@NIVEL2')));

  const r2 = L.evaluar(ctx, isis, 'ISIS-3007');
  const nivel = r2.faltan.find((f) => f.grupo.some((o) => o.c === '@NIVEL-1-2'));
  assert.ok(nivel && nivel.detalle.includes('ISIS-1001'));
});

test('correquisitos: se pueden inscribir juntas si el correquisito está disponible', () => {
  // IELE-2206 pide IELE-1002 y los correquisitos MATE-1214* y FISI-1528*
  const conFisicaI = ctxCon({ 'IELE-1002': vista(), 'MATE-1203': vista(), 'FISI-1518': vista(), 'CCOM-1000': vista() });
  const r = L.evaluar(conFisicaI, ielc, 'IELE-2206');
  assert.equal(r.estado, 'correquisito');
  assert.deepEqual(r.correquisitos.flatMap((c) => c.opciones).sort(), ['FISI-1528', 'MATE-1214']);

  // Sin Física I, Física II no está disponible → el correquisito bloquea
  const sinFisicaI = ctxCon({ 'IELE-1002': vista(), 'MATE-1203': vista(), 'CCOM-1000': vista() });
  assert.equal(L.evaluar(sinFisicaI, ielc, 'IELE-2206').estado, 'bloqueada');

  // Un correquisito que estoy viendo ya no bloquea
  const viendo = ctxCon({ 'IELE-1002': vista(), 'MATE-1214': curso(), 'FISI-1528': curso(), 'CCOM-1000': vista() });
  assert.equal(L.evaluar(viendo, ielc, 'IELE-2206').estado, 'disponible');
});

test('contarCurso: lo que estoy viendo cuenta para planear el próximo semestre', () => {
  const materias = { 'MATE-1203': curso() };
  assert.equal(L.evaluar(ctxCon(materias, false), ielc, 'MATE-1214').estado, 'bloqueada');
  assert.equal(L.evaluar(ctxCon(materias, true), ielc, 'MATE-1214').estado, 'disponible');
});

test('requisitos distintos por carrera: IIND-2401', () => {
  const ctx = ctxCon({ 'MATE-1203': vista() });
  assert.equal(L.evaluar(ctx, ielc, 'IIND-2401').estado, 'disponible');
  assert.equal(L.evaluar(ctx, isis, 'IIND-2401').estado, 'bloqueada');
});

test('promedio: cuentan todos los intentos, ponderados por créditos; sin nota no cuenta', () => {
  const ctx = ctxCon({
    'MATE-1203': { estado: 'vista', intentos: [{ nota: 2.5 }, { nota: 4.0 }] }, // 3 cr
    'IELE-1200': vista(5.0), // 2 cr
    RLEC: { estado: 'vista', intentos: [{ nota: null }] }, // 0 cr
    'ISIS-1221': curso(), // sin intentos
  });
  const p = L.promedio(ctx);
  assert.equal(p.creditos, 8);
  assert.equal(p.promedio, (2.5 * 3 + 4.0 * 3 + 5.0 * 2) / 8);
});

test('una materia perdida no cumple y vuelve a aparecer como pendiente', () => {
  const ctx = ctxCon({ 'MATE-1201': vista(2.0) });
  assert.equal(L.cumple(ctx, ielc, 'MATE-1201'), false);
  assert.ok(L.pendientesConEvaluacion(ctx, ielc).some((p) => p.entrada.codigo === 'MATE-1201'));
});

test('bolsas: cuentan hasta su tope y por carrera', () => {
  const cbu = (cr) => ({ estado: 'vista', intentos: [{ nota: 4 }], creditos: cr, nombre: 'CBU inventado', bolsas: { ielc: 'CBU', isis: 'CBU' } });
  const ctx = ctxCon({ 'XCBU-0001': cbu(9), 'XCBU-0002': cbu(9) });
  const p = L.progreso(ctx, ielc);
  const b = p.bolsas.find((x) => x.bolsa.id === 'CBU');
  assert.equal(b.aprobados, 15);
  assert.equal(b.sobrantes, 3);
  assert.equal(p.aprobados, 15);
  assert.equal(L.progreso(ctx, isis).aprobados, 15);
});

// Todo el pénsum de una carrera aprobado + todas sus bolsas llenas (datos inventados)
function todoAprobado(car, extra = {}) {
  const materias = {};
  for (const m of car.materias) materias[m.codigo] = { estado: 'vista', intentos: [{ nota: 4 }] };
  for (const b of car.bolsas)
    materias[`X${b.id.replace(/[^A-Z]/g, '').slice(0, 3)}-9${car.id === 'ielc' ? 1 : 2}00`] = {
      estado: 'vista', intentos: [{ nota: 4 }], creditos: b.creditos, nombre: 'Inventada', bolsas: { [car.id]: b.id },
    };
  return { ...materias, ...extra };
}

test('cuenta como: Pre-Cálculo cumple su casilla y además la Electiva en Ciencias de ISIS', () => {
  // Con todo aprobado cada carrera llega exacto a su total
  for (const car of [ielc, isis]) assert.equal(L.progreso(ctxCon(todoAprobado(car)), car).aprobados, car.creditosTotales);

  // Pre-Cálculo como Electiva en Ciencias en ISIS (sin otra electiva inventada)
  const materias = todoAprobado(isis);
  delete materias['XECI-9200'];
  materias['MATE-1201'] = { estado: 'vista', intentos: [{ nota: 4 }], bolsas: { isis: 'ECIENCIAS' } };
  const ctx = ctxCon(materias);
  const p = L.progreso(ctx, isis);
  const eciencias = p.bolsas.find((b) => b.bolsa.id === 'ECIENCIAS');
  assert.equal(eciencias.requeridos, 3); // la bolsa sigue pidiendo lo del PDF
  assert.equal(eciencias.aprobados, 3);
  assert.equal(p.aprobados, isis.creditosTotales); // casilla + bolsa: llega a 134

  // Para los prerrequisitos sigue aprobada en ISIS, y en IELC no cambia nada
  assert.equal(L.cumple(ctx, isis, 'MATE-1201'), true);
  assert.equal(L.evaluar(ctxCon({ 'MATE-1201': materias['MATE-1201'], 'ISIS-1221': vista() }), isis, 'ISIS-1107').estado, 'disponible');
  assert.equal(L.progreso(ctxCon({ 'MATE-1201': materias['MATE-1201'] }), ielc).aprobados, 3);

  // Solo Pre-Cálculo: 3 por su casilla + 3 por la electiva
  const solo = L.progreso(ctxCon({ 'MATE-1201': materias['MATE-1201'] }), isis);
  assert.equal(solo.aprobados, 6);
  assert.equal(solo.bolsas.find((b) => b.bolsa.id === 'ECIENCIAS').aprobados, 3);
});

test('verificador CLE: 6 créditos, los mismos cursos para las dos carreras', () => {
  const cle = (cr, bolsas, estado = 'vista') => ({ estado, intentos: estado === 'vista' ? [{ nota: null }] : [], creditos: cr, nombre: 'Inventada', bolsas });
  const ctx = ctxCon({
    'XDEP-1000': cle(1, { ielc: 'CLE', isis: 'CLE' }),
    'XLEN-1000': cle(2, { ielc: 'CLE', isis: 'CLE' }),
    'IELE-2202': { estado: 'vista', intentos: [{ nota: 4 }], bolsas: { isis: 'CLE' } }, // en IELC es del pénsum
    'XLEN-2000': cle(1, { ielc: 'CLE', isis: 'CLE' }, 'curso'),
  });
  const v = L.verificadorCLE(ctx);
  assert.equal(v.requeridos, 6);
  assert.equal(v.aprobados, 5); // 1 + 2 + 2, cada curso una sola vez
  assert.equal(v.curso, 1);
  assert.equal(v.completo, false);
  // IELE-2202 sigue contando en su cupo de IELC y como libre elección en ISIS
  assert.equal(L.cumple(ctx, ielc, 'IELE-2202'), true);
  assert.equal(L.progreso(ctx, ielc).bolsas.find((b) => b.bolsa.id === 'CLE').aprobados, 3); // tope de IELC
  assert.equal(L.progreso(ctx, isis).bolsas.find((b) => b.bolsa.id === 'CLE').aprobados, 5);
  ctx.avance.materias['XLEN-2000'] = cle(1, { ielc: 'CLE', isis: 'CLE' });
  assert.equal(L.verificadorCLE(ctx).completo, true);
});

test('materias sin asignar: no están en ningún pénsum ni bolsa', () => {
  const ctx = ctxCon({
    'XXXX-1234': { estado: 'vista', intentos: [{ nota: 4 }], creditos: 3, nombre: 'Inventada' },
    'ESCR-1101': vista(),
    'MATE-1203': vista(),
  });
  assert.deepEqual(L.sinAsignar(ctx), ['XXXX-1234']);
});

test('aplicarEstado: transiciones al marcar una materia', () => {
  // Pendiente → Vista: primer intento
  let r = L.aplicarEstado(undefined, 'vista', 4.0);
  assert.deepEqual(r, { estado: 'vista', intentos: [{ nota: 4.0 }] });

  // Vista → Vista: corrige la nota, no agrega intento
  r = L.aplicarEstado(r, 'vista', 4.3);
  assert.deepEqual(r.intentos, [{ nota: 4.3 }]);

  // Aprobada → En curso: era un error, se quita la nota (no queda fantasma en el promedio)
  const corregida = L.aplicarEstado(r, 'curso');
  assert.deepEqual(corregida, { estado: 'curso', intentos: [] });

  // Perdida → En curso → Vista: las dos notas quedan en el historial
  let rep = L.aplicarEstado(undefined, 'vista', 2.5);
  rep = L.aplicarEstado(rep, 'curso');
  assert.deepEqual(rep.intentos, [{ nota: 2.5 }]);
  rep = L.aplicarEstado(rep, 'vista', 3.8);
  assert.deepEqual(rep.intentos, [{ nota: 2.5 }, { nota: 3.8 }]);

  // Cualquier estado → Pendiente: se borra
  assert.equal(L.aplicarEstado(rep, 'pendiente'), null);

  // Conserva nombre, créditos y bolsas, y no modifica el original
  const propia = { estado: 'curso', intentos: [], nombre: 'X', creditos: 2, bolsas: { isis: 'EP' } };
  const vista = L.aplicarEstado(propia, 'vista', null);
  assert.deepEqual(vista, { estado: 'vista', intentos: [{ nota: null }], nombre: 'X', creditos: 2, bolsas: { isis: 'EP' } });
  assert.equal(propia.estado, 'curso');
});
