// Planeador de semestres. Funciones puras (sin DOM): se prueban con Node.
//
// Idea central: NO escribo reglas de requisitos nuevas. Para revisar el periodo k "simulo"
// un avance donde:
//   - lo que estoy viendo hoy ya está aprobado (supongo que lo paso),
//   - lo planeado en periodos anteriores a k está aprobado,
//   - lo planeado en k está "en curso" (así los correquisitos del mismo periodo valen),
// y le pregunto a logica.js lo de siempre: evaluar(), cumple(), progreso().
// El avance simulado es una COPIA: nunca se guarda ni toca el real.
//
// avance.plan = {
//   limite: 18,                       // aviso de carga alta (no aplica a intersemestrales)
//   periodos: [ { id, nombre: '2027-1', intersemestral: false,
//                 items: [ { id, codigo: 'IELE-1082' },
//                          { id, cupo: true, nombre: 'CBU', creditos: 3, bolsas: { ielc: 'CBU', isis: 'CBU' } } ] } ]
// }

import * as L from './logica.js';
import { nuevoId } from './notas.js';

export const LIMITE_POR_DEFECTO = 18;

// ---------------------------------------------------------------------------
// Periodos: nombres y plan vacío
// ---------------------------------------------------------------------------

// Primer periodo a planear según la fecha: de enero a julio sigue el 2.º semestre del año;
// de agosto a diciembre, el 1.º del año siguiente.
export function periodoSiguiente(hoy = new Date()) {
  const a = hoy.getFullYear();
  return hoy.getMonth() <= 6 ? `${a}-2` : `${a + 1}-1`;
}

// '2027-1' → '2027-2' → '2028-1'. Mira solo el comienzo: '2027-2 (opción B)' → '2028-1'.
// Si el nombre no empieza así, devuelve ''.
export function nombreDespues(nombre) {
  const m = /^(\d{4})-([12])(?!\d)/.exec(nombre ?? '');
  if (!m) return '';
  const a = Number(m[1]);
  return m[2] === '1' ? `${a}-2` : `${a + 1}-1`;
}

export function planVacio(hoy = new Date()) {
  return { limite: LIMITE_POR_DEFECTO, periodos: [nuevoPeriodo(periodoSiguiente(hoy))] };
}

export function nuevoPeriodo(nombre, intersemestral = false) {
  return { id: nuevoId(), nombre, intersemestral, items: [] };
}

// Nombre para un semestre nuevo al final: el siguiente al último semestre normal
export function nombreParaNuevo(plan, hoy = new Date()) {
  const normales = plan.periodos.filter((p) => !p.intersemestral);
  return normales.length ? nombreDespues(normales.at(-1).nombre) || 'Nuevo semestre' : periodoSiguiente(hoy);
}

// ---------------------------------------------------------------------------
// Avance simulado
// ---------------------------------------------------------------------------

// Código con el que un ítem queda en el avance simulado (los cupos no tienen código real)
export const codigoDe = (item) => item.codigo ?? `PLAN:${item.id}`;

const pasa = (reg) => reg?.estado === 'vista' && !(typeof reg.intentos?.at(-1)?.nota === 'number' && reg.intentos.at(-1).nota < L.NOTA_APROBATORIA);

function comoAprobada(reg, extra) {
  if (pasa(reg)) return reg;
  // Perdida o en curso: le agrego un intento aprobado sin nota (no altera el promedio real porque es una copia)
  return { ...reg, ...extra, estado: 'vista', intentos: [...(reg?.intentos ?? []), { nota: null }] };
}

function comoEnCurso(reg, extra) {
  if (pasa(reg)) return reg;
  return { ...reg, ...extra, estado: 'curso', intentos: [...(reg?.intentos ?? [])] };
}

const datosCupo = (item) => (item.cupo ? { nombre: item.nombre, creditos: item.creditos, bolsas: { ...item.bolsas } } : {});

// k = índice del periodo que reviso. k = periodos.length → "todo el plan ya hecho".
export function avanceSimulado(avance, k) {
  const materias = {};
  for (const [c, reg] of Object.entries(avance.materias)) {
    materias[c] = reg.estado === 'curso' ? comoAprobada(reg) : reg;
  }
  const periodos = avance.plan?.periodos ?? [];
  periodos.forEach((p, i) => {
    if (i > k) return;
    for (const item of p.items) {
      const c = codigoDe(item);
      materias[c] = i < k ? comoAprobada(materias[c], datosCupo(item)) : comoEnCurso(materias[c], datosCupo(item));
    }
  });
  return { version: avance.version, materias, tareas: [] };
}

const ctxDe = (datos, avance) => ({ datos, avance, contarCurso: false });

// ---------------------------------------------------------------------------
// Revisión del plan
// ---------------------------------------------------------------------------

export function creditosItem(datos, avance, item) {
  if (item.cupo) return Number(item.creditos) || 0;
  return L.creditosDe(ctxDe(datos, avance), item.codigo);
}

// Primer periodo j (desde k) en el que el requisito queda cumplido con lo planeado.
// Usa cumple(), así que también encuentra equivalencias (CCOM-1000 ↔ ESCR-1102) y el bloque de física.
// -1 = nada del plan lo cumple.
function dondeSeCumple(datos, avance, car, codigo, k) {
  for (let j = k; j < avance.plan.periodos.length; j++) {
    if (L.cumple(ctxDe(datos, avanceSimulado(avance, j + 1)), car, codigo)) return j;
  }
  return -1;
}

// Clave para detectar repetidas: MATE-2210 y su alternativa MATE-2211 son "la misma" materia
function claveMateria(datos, codigo) {
  for (const car of Object.values(datos.carreras)) {
    const e = L.entradaDe(car, codigo);
    if (e) return `${car.id}:${e.codigo}`;
  }
  return codigo;
}

function textoFalta(datos, avance, ctx, car, f, k) {
  if (f.grupo.some((o) => o.c.startsWith('@'))) {
    const n = f.detalle?.length;
    return `${f.texto ?? 'Regla especial'}${n ? ` (faltan ${n})` : ''}`;
  }
  const plan = avance.plan;
  const ops = f.grupo
    .map((o) => {
      const i = dondeSeCumple(datos, avance, car, o.c, k);
      const dondeTxt = i < 0 ? 'no está en el plan' : i === k ? 'está en este mismo periodo' : `está en ${plan.periodos[i].nombre}`;
      return `${o.c} ${L.nombreDe(ctx, o.c)} (${dondeTxt})`;
    })
    .join(' o ');
  const regla = f.regla ? ` — ${f.regla.nombre ?? f.regla.id}` : '';
  return `Falta antes: ${ops}${regla}`;
}

// Revisa una materia planeada en el periodo k y devuelve sus avisos
//   { nivel: 'error' | 'aviso' | 'info', texto }
function revisarMateria(datos, avance, sim, k, item, vistasAntes) {
  const real = ctxDe(datos, avance);
  const avisos = [];
  const codigo = item.codigo;

  const estadoReal = L.estadoDe(real, codigo);
  if (estadoReal === 'vista') avisos.push({ nivel: 'error', texto: 'Ya la aprobaste: puedes quitarla del plan.' });
  else if (estadoReal === 'curso') avisos.push({ nivel: 'error', texto: 'La estás viendo este semestre: puedes quitarla del plan.' });

  // La casilla ya está cubierta por otro curso (MATE-2303 en vez de MATE-2301, ESCR en vez de CCOM-1000…)
  else if (estadoReal === 'pendiente') {
    const cars = L.carrerasConMateria(datos, codigo);
    if (cars.length && cars.every((car) => L.cumple(real, car, codigo) || L.enCurso(real, car, codigo)))
      avisos.push({ nivel: 'error', texto: 'Ya la cubres con otro curso: puedes quitarla del plan.' });
  }

  const clave = claveMateria(datos, codigo);
  if (vistasAntes.has(clave)) avisos.push({ nivel: 'error', texto: `Ya está en el plan (${vistasAntes.get(clave)}).` });

  // Requisitos en cada carrera que la tiene; un texto que sale en todas se muestra una vez
  const carreras = L.carrerasConMateria(datos, codigo);
  const porTexto = new Map();
  const anotar = (nivel, texto, car) => {
    const x = porTexto.get(texto) ?? { nivel, carreras: [] };
    x.carreras.push(car.sigla);
    porTexto.set(texto, x);
  };
  for (const car of carreras) {
    const ev = L.evaluar(sim, car, codigo);
    for (const f of ev.faltan) anotar('error', textoFalta(datos, avance, sim, car, f, k), car);
    for (const c of ev.correquisitos)
      anotar('error', `Correquisito: ${c.opciones.join(' o ')} debe ir en este mismo periodo o antes.`, car);
    for (const a of ev.avisos) anotar('info', a, car);
  }
  for (const [texto, x] of porTexto) {
    const etiqueta = carreras.length > 1 && x.carreras.length < carreras.length ? `${x.carreras.join(', ')}: ` : '';
    avisos.push({ nivel: x.nivel, texto: etiqueta + texto });
  }
  return avisos;
}

export function revisarPlan(datos, avance) {
  const plan = avance.plan;
  if (!plan) return { periodos: [] };
  const vistasAntes = new Map(); // clave → nombre del periodo donde apareció primero

  const periodos = plan.periodos.map((p, k) => {
    const sim = ctxDe(datos, avanceSimulado(avance, k));
    const items = p.items.map((item) => {
      const creditos = creditosItem(datos, avance, item);
      const avisos = item.cupo ? [] : revisarMateria(datos, avance, sim, k, item, vistasAntes);
      if (item.codigo) {
        const clave = claveMateria(datos, item.codigo);
        if (!vistasAntes.has(clave)) vistasAntes.set(clave, p.nombre);
      }
      return { item, creditos, avisos };
    });
    const creditos = items.reduce((t, x) => t + x.creditos, 0);
    const cargaAlta = !p.intersemestral && creditos > plan.limite;
    const errores = items.reduce((t, x) => t + x.avisos.filter((a) => a.nivel === 'error').length, 0);
    return { periodo: p, items, creditos, cargaAlta, errores };
  });
  return { periodos };
}

// ---------------------------------------------------------------------------
// Resumen: cómo quedo en cada carrera si cumplo todo el plan
// ---------------------------------------------------------------------------

export function resumenPlan(datos, avance) {
  const real = ctxDe(datos, avance);
  const fin = ctxDe(datos, avanceSimulado(avance, avance.plan?.periodos.length ?? 0));
  return Object.values(datos.carreras).map((car) => {
    const hoy = L.progreso(real, car);
    const conPlan = L.progreso(fin, car);
    const sinUbicar = car.materias
      .filter((m) => !L.cumple(fin, car, m.codigo))
      .map((m) => m.codigo);
    const bolsas = conPlan.bolsas.map((b, i) => {
      const h = hoy.bolsas[i];
      const planeados = b.aprobados - h.aprobados - h.curso;
      const cupos = (avance.plan?.periodos ?? []).flatMap((p) =>
        p.items
          .filter((it) => it.cupo && it.bolsas?.[car.id] === b.bolsa.id)
          .map((it) => ({ periodo: p.nombre, nombre: it.nombre, creditos: it.creditos }))
      );
      return {
        bolsa: b.bolsa,
        requeridos: h.requeridos,
        materias: h.asignadas.map((c) => ({ codigo: c, nombre: L.nombreDe(real, c), creditos: L.creditosDe(real, c), estado: L.estadoDe(real, c) })),
        cupos,
        aprobados: h.aprobados,
        curso: h.curso,
        planeados: Math.max(0, planeados),
        completaHoy: h.aprobados >= h.requeridos,
        completaConPlan: b.aprobados >= b.requeridos,
      };
    });
    return {
      carrera: car,
      total: car.creditosTotales,
      aprobados: hoy.aprobados,
      curso: hoy.curso,
      planeados: Math.max(0, conPlan.aprobados - hoy.aprobados - hoy.curso),
      conPlan: conPlan.aprobados,
      sinUbicar,
      bolsas,
    };
  });
}

// ---------------------------------------------------------------------------
// Candidatas para agregar al periodo k
// ---------------------------------------------------------------------------

const ORDEN = { disponible: 0, correquisito: 1, bloqueada: 2 };

// Con qué curso (o cursos) puedo llenar esta casilla. De una equivalencia a medias (ya vi o planeé
// ESCR-1101) solo ofrezco lo que falta.
function opcionesCandidata(datos, todo, entrada) {
  return L.opcionesDeEntrada(datos, entrada)
    .map((o) => ({ ...o, faltan: o.codigos.filter((c) => L.estadoDe(todo, c) !== 'vista') }))
    .filter((o) => o.faltan.length)
    .map((o) => ({
      codigos: o.faltan,
      nombre: o.faltan.map((c) => L.nombreDe(todo, c)).join(' + '),
      creditos: o.faltan.reduce((t, c) => t + L.creditosDe(todo, c), 0),
      enVezDe: o.eq ? o.eq.materia : null,
    }));
}

// Cambia con qué curso lleno una casilla del plan (MATE-2301 → MATE-2303, CCOM-1000 → ESCR-1101 +
// ESCR-1102 o al revés). Modifica el plan: el ítem conserva su lugar, se quitan los otros cursos de la
// opción anterior y los nuevos quedan en el mismo periodo. Lo que ya vi, estoy viendo o planeé no se
// repite. Devuelve false si no hay nada que poner.
export function cambiarCurso(datos, avance, itemId, codigos) {
  const real = ctxDe(datos, avance);
  const periodo = avance.plan.periodos.find((p) => p.items.some((i) => i.id === itemId));
  const item = periodo?.items.find((i) => i.id === itemId);
  if (!item?.codigo) return false;
  const anteriores = L.opcionesDeCodigo(datos, item.codigo)?.actual.codigos ?? [item.codigo];
  const planeados = new Set(avance.plan.periodos.flatMap((p) => p.items).map((i) => i.codigo));
  const nuevos = codigos.filter((c) => !planeados.has(c) && !['vista', 'curso'].includes(L.estadoDe(real, c)));
  if (!nuevos.length) return false;
  periodo.items.splice(periodo.items.indexOf(item), 1, ...nuevos.map((codigo, i) => ({ id: i ? nuevoId() : item.id, codigo })));
  for (const p of avance.plan.periodos)
    p.items = p.items.filter((i) => !i.codigo || codigos.includes(i.codigo) || !anteriores.includes(i.codigo));
  return true;
}

// El ítem empieza de verdad: sale del plan y la materia queda En curso, en un solo paso (si quedara
// en los dos lados contaría doble). Para un cupo, la materia se crea aparte con su código real.
export function quitarDelPlan(avance, itemId) {
  for (const p of avance.plan?.periodos ?? []) p.items = p.items.filter((i) => i.id !== itemId);
}

export function pasarACurso(avance, itemId) {
  const item = (avance.plan?.periodos ?? []).flatMap((p) => p.items).find((i) => i.id === itemId);
  // Si ya la aprobé, pasarla a En curso le borraría la nota
  if (!item?.codigo || pasa(avance.materias[item.codigo])) return false;
  avance.materias[item.codigo] = L.aplicarEstado(avance.materias[item.codigo], 'curso');
  quitarDelPlan(avance, itemId);
  return true;
}

// Materias de los pénsums que aún no tengo cubiertas (ni aprobadas, ni en curso, ni planeadas).
// Para cada una: cómo quedaría si la pongo en el periodo k.
export function candidatas(datos, avance, k) {
  const todo = ctxDe(datos, avanceSimulado(avance, avance.plan?.periodos.length ?? 0));
  const enK = ctxDe(datos, avanceSimulado(avance, k));
  const porCodigo = new Map();
  for (const car of Object.values(datos.carreras)) {
    for (const m of car.materias) {
      if (L.cumple(todo, car, m.codigo)) continue;
      const ev = L.evaluar(enK, car, m.codigo);
      const clave = L.claveDeEntrada(m);
      const x = porCodigo.get(clave) ?? {
        codigo: m.codigo,
        codigos: L.codigosDeEntrada(m),
        nombre: L.nombreDe(enK, m.codigo),
        creditos: L.creditosDe(enK, m.codigo),
        opciones: opcionesCandidata(datos, todo, m),
        semestre: m.semestre,
        carreras: [],
        estado: 'bloqueada',
      };
      x.carreras.push(car.sigla);
      x.semestre = Math.min(x.semestre, m.semestre);
      if (ORDEN[ev.estado] < ORDEN[x.estado]) x.estado = ev.estado;
      porCodigo.set(clave, x);
    }
  }
  return [...porCodigo.values()].sort(
    (a, b) => ORDEN[a.estado] - ORDEN[b.estado] || a.semestre - b.semestre || a.codigo.localeCompare(b.codigo)
  );
}
