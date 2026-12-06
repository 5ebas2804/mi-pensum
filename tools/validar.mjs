// Valida los datos del pénsum y genera docs/resumen-pensum.md
// Uso: node tools/validar.mjs
//
// Qué revisa:
//  1. Que todo código del pénsum exista en el catálogo (data/materias.json).
//  2. Que todo código mencionado en requisitos exista en el catálogo, en codigosExternos
//     (equivalencias.json) o sea una regla especial "@ALGO" definida en el pénsum.
//  3. Que los créditos por semestre y el total coincidan con lo que dice el PDF.
//  4. Que los prerrequisitos estén en un semestre anterior (solo advierte).
//  5. Que data/carreras/index.json coincida con los archivos de cada carrera.
//  6. Los archivos de pareja (data/dobles/): que estén en el índice, nombren carreras que existen,
//     su bolsa compartida exista en las dos y sus cambios se puedan aplicar. Con plan integrado
//     (un solo PDF para las dos), que la unión de las dos carreras dé sus créditos por semestre.
//  Todo lo de arriba se revisa en CADA variante (con Pre-Cálculo, con Cálculo…) ya armada.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolverCarrera, combinaciones, clavePareja, aplicarPareja, parejaAplica, CAMPOS_DE_CAMBIO, numeroDeSemestres } from '../js/programa.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (ruta) => JSON.parse(readFileSync(join(raiz, ruta), 'utf8'));

const catalogo = leer('data/materias.json').materias;
const equiv = leer('data/equivalencias.json');
const externos = equiv.codigosExternos;
const indice = leer('data/carreras/index.json').carreras;

// Ninguna carrera de Los Andes pasa de 10 semestres: más que eso es un error de digitación
const SEMESTRES_MAX = 10;

const errores = [];
const avisos = [];

// ---------- índice de carreras y variantes ----------
const bases = [];
for (const info of indice) {
  const pre = `[índice ${info.id}]`;
  let base;
  try {
    base = leer(info.archivo);
  } catch {
    errores.push(`${pre} no se pudo leer ${info.archivo}`);
    continue;
  }
  for (const campo of ['id', 'nombre', 'nombreCorto', 'sigla'])
    if (base[campo] !== info[campo]) errores.push(`${pre} "${campo}" no coincide: índice "${info[campo]}", archivo "${base[campo]}"`);
  const ids = (base.variantes ?? []).map((v) => v.id);
  if (!ids.length) errores.push(`${pre} no tiene variantes (al menos una, la de por defecto)`);
  if (new Set(ids).size !== ids.length) errores.push(`${pre} tiene variantes repetidas`);
  for (const v of base.variantes ?? []) if (!v.nombre) errores.push(`${pre} la variante ${v.id} no tiene nombre`);
  bases.push(base);
}
if (new Set(indice.map((c) => c.id)).size !== indice.length) errores.push('[índice] hay carreras repetidas');

// Cada variante se valida como una carrera completa
const carreras = [];
for (const base of bases) {
  for (const v of base.variantes ?? []) {
    try {
      const car = resolverCarrera(base, v.id);
      car._etiqueta = `${car.sigla}·${v.id}`;
      carreras.push(car);
    } catch (e) {
      errores.push(`[${base.sigla}·${v.id}] ${e.message}`);
    }
  }
}

// ---------- excepciones por pareja (data/dobles/) ----------
// Cada archivo de pareja debe estar en el índice y viceversa; sus carreras deben existir; la
// bolsa compartida debe existir en las dos carreras en TODAS sus variantes; y si trae cambios,
// cada combinación de variantes ya cambiada se valida como una carrera más (créditos, códigos…).
const dobles = leer('data/carreras/index.json').dobles ?? [];
const parejasLeidas = [];
const CAMPOS_PAREJA = ['_descripcion', 'id', 'carreras', 'nombre', 'fuente', 'nota', 'compartidas', 'cambios', 'soloConVariantes', 'notaVariantes', 'planIntegrado'];
const CAMPOS_COMPARTIDA = ['bolsa', 'nombre', 'creditos', 'ejemplos', 'nota', 'fuente', 'modo'];
const CAMPOS_PLAN = ['fuente', 'creditosTotales', 'creditosPorSemestre'];
const integrados = []; // combinaciones con plan integrado: se revisan después (necesitan los créditos)
const enCarpeta = existsSync(join(raiz, 'data/dobles'))
  ? readdirSync(join(raiz, 'data/dobles')).filter((f) => f.endsWith('.json'))
  : [];
for (const f of enCarpeta)
  if (!dobles.some((d) => d.archivo === `data/dobles/${f}`)) errores.push(`[dobles] data/dobles/${f} no está en el índice ("dobles")`);
if (new Set(dobles.map((d) => d.id)).size !== dobles.length) errores.push('[dobles] hay parejas repetidas en el índice');

for (const d of dobles) {
  const pre = `[pareja ${d.id}]`;
  const [a, b] = String(d.id).split('+');
  if (!a || !b || a === b || clavePareja(a, b) !== d.id) {
    errores.push(`${pre} el id debe ser "a+b" con dos carreras distintas en orden alfabético`);
    continue;
  }
  if (d.archivo !== `data/dobles/${d.id}.json`) errores.push(`${pre} el archivo debe llamarse data/dobles/${d.id}.json`);
  const basesPar = [a, b].map((id) => bases.find((x) => x.id === id));
  if (basesPar.some((x) => !x)) {
    errores.push(`${pre} nombra una carrera que no está en el índice`);
    continue;
  }
  let par;
  try {
    par = leer(d.archivo);
  } catch {
    errores.push(`${pre} no se pudo leer ${d.archivo}`);
    continue;
  }
  if (par.id !== d.id) errores.push(`${pre} el archivo dice id "${par.id}"`);
  if (JSON.stringify(par.carreras) !== JSON.stringify([a, b])) errores.push(`${pre} "carreras" debe ser ["${a}", "${b}"]`);
  if (typeof par.nombre !== 'string' || !par.nombre) errores.push(`${pre} falta "nombre"`);
  for (const k of Object.keys(par)) if (!CAMPOS_PAREJA.includes(k)) errores.push(`${pre} campo desconocido "${k}"`);
  for (const [id, cambios] of Object.entries(par.cambios ?? {})) {
    if (![a, b].includes(id)) errores.push(`${pre} trae cambios para "${id}", que no está en la pareja`);
    for (const k of Object.keys(cambios)) if (!CAMPOS_DE_CAMBIO.includes(k)) errores.push(`${pre} cambios de ${id}: campo desconocido "${k}"`);
  }
  for (const comp of par.compartidas ?? []) {
    for (const k of Object.keys(comp)) if (!CAMPOS_COMPARTIDA.includes(k)) errores.push(`${pre} compartida ${comp.bolsa}: campo desconocido "${k}"`);
    if (!(Number.isInteger(comp.creditos) && comp.creditos > 0)) errores.push(`${pre} compartida ${comp.bolsa}: créditos inválidos`);
    if (comp.modo !== undefined && !['mismos', 'suma'].includes(comp.modo)) errores.push(`${pre} compartida ${comp.bolsa}: modo "${comp.modo}" (mismos o suma)`);
  }
  for (const [id, v] of Object.entries(par.soloConVariantes ?? {})) {
    const base = basesPar[[a, b].indexOf(id)];
    if (!base) errores.push(`${pre} soloConVariantes nombra "${id}", que no está en la pareja`);
    else if (!(base.variantes ?? []).some((x) => x.id === v)) errores.push(`${pre} soloConVariantes: ${base.sigla} no tiene la variante "${v}"`);
  }
  if (par.soloConVariantes && !par.notaVariantes) errores.push(`${pre} con soloConVariantes falta "notaVariantes" (qué ve quien tiene otra versión)`);
  if (par.planIntegrado) {
    const plan = par.planIntegrado;
    for (const k of Object.keys(plan)) if (!CAMPOS_PLAN.includes(k)) errores.push(`${pre} planIntegrado: campo desconocido "${k}"`);
    const suma = Object.values(plan.creditosPorSemestre ?? {}).reduce((s, x) => s + x, 0);
    if (suma !== plan.creditosTotales) errores.push(`${pre} planIntegrado: los semestres suman ${suma}, el total dice ${plan.creditosTotales}`);
  }

  // Todas las combinaciones de variantes de las dos carreras, con los cambios de la pareja
  for (const va of basesPar[0].variantes ?? [])
    for (const vb of basesPar[1].variantes ?? []) {
      const etiqueta = `${basesPar[0].sigla}·${va.id} + ${basesPar[1].sigla}·${vb.id}`;
      let resultado;
      try {
        const resueltas = { [a]: resolverCarrera(basesPar[0], va.id), [b]: resolverCarrera(basesPar[1], vb.id) };
        // Con otra versión la pareja no se aplica: esas carreras ya se validaron solas
        if (!parejaAplica(par, resueltas)) continue;
        resultado = aplicarPareja(resueltas, par);
      } catch (e) {
        errores.push(`${pre} ${etiqueta}: ${e.message}`);
        continue;
      }
      for (const comp of par.compartidas ?? [])
        for (const car of Object.values(resultado))
          if (!car.bolsas.some((x) => x.id === comp.bolsa))
            errores.push(`${pre} ${etiqueta}: la bolsa compartida ${comp.bolsa} no existe en ${car.sigla}`);
      if (par.planIntegrado) integrados.push({ par, resultado, pre: `${pre} ${etiqueta}` });
      // Solo las carreras que la pareja cambia se validan otra vez como carreras completas
      for (const id of Object.keys(par.cambios ?? {})) {
        if (!resultado[id]) continue;
        resultado[id]._etiqueta = `${resultado[id].sigla}·${resultado[id].variante.id} (en ${etiqueta})`;
        carreras.push(resultado[id]);
      }
    }
  parejasLeidas.push(par);
}

// ---------- utilidades ----------
const nombre = (c) => catalogo[c]?.nombre ?? externos[c] ?? c;
const creditos = (c) => catalogo[c]?.creditos ?? 0;

// Recorre todos los códigos de una lista de requisitos (grupos Y de opciones O)
function* codigosDe(requisitos = []) {
  for (const grupo of requisitos) for (const op of grupo) yield op;
}

// "A y (B o C) y D (co)" — formato legible para el resumen
function textoRequisitos(requisitos) {
  if (!requisitos?.length) return '—';
  return requisitos
    .map((grupo) => {
      const ops = grupo.map((o) => (o.co ? `${o.c}*` : o.c));
      return ops.length > 1 ? `(${ops.join(' o ')})` : ops[0];
    })
    .join(' y ');
}

function codigoValido(c, carrera) {
  if (c.startsWith('@')) {
    return carrera.reglas.some((r) => r.tipo === 'token' && r.id === c.slice(1));
  }
  return c in catalogo || c in externos;
}

// Compara los créditos sumados por semestre con los del PDF. Las claves "7-8" (bolsas repartidas
// entre varios semestres) agrupan esos semestres: se compara la suma del grupo.
function revisarSemestres(sumaSem, porSemestrePdf, pre) {
  const enGrupo = new Set();
  for (const g of Object.keys(sumaSem).filter((k) => k.includes('-'))) {
    const [a, b] = g.split('-').map(Number);
    const sems = Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
    sems.forEach((s) => enGrupo.add(s));
    const real = sems.reduce((t, s) => t + (sumaSem[s] ?? 0), sumaSem[g]);
    const pdf = sems.reduce((t, s) => t + porSemestrePdf[s], 0);
    if (real !== pdf) errores.push(`${pre} semestres ${g}: suman ${real}, el PDF dice ${pdf}`);
  }
  for (const [s, pdf] of Object.entries(porSemestrePdf)) {
    if (enGrupo.has(s)) continue;
    if ((sumaSem[s] ?? 0) !== pdf) errores.push(`${pre} semestre ${s}: suma ${sumaSem[s] ?? 0}, el PDF dice ${pdf}`);
  }
}

// Plan integrado de una pareja: las dos carreras juntas, contando cada materia UNA vez (las que tienen
// alternativas, como IELE-1118/1218, son una sola casilla) y cada bolsa una vez. Una bolsa compartida
// en modo "suma" (Electivas IELE: 8 de cada carrera = 16) cuenta con los créditos de la pareja.
// Debe dar los créditos por semestre y el total del PDF integrado.
function revisarPlanIntegrado(par, resultado, pre) {
  const plan = par.planIntegrado;
  const suma = {};
  const sumar = (k, cr) => (suma[k] = (suma[k] ?? 0) + cr);
  const materias = new Map(); // "IELE-1118|IELE-1218" -> semestre
  const bolsas = new Map(); // id -> porSemestre
  const orden = (o) => JSON.stringify(Object.entries(o).sort());
  for (const car of Object.values(resultado)) {
    for (const m of car.materias) {
      const clave = [m.codigo, ...(m.alternativas ?? [])].sort().join('|');
      if (!materias.has(clave)) {
        materias.set(clave, m.semestre);
        sumar(String(m.semestre), creditos(m.codigo));
      } else if (materias.get(clave) !== m.semestre) errores.push(`${pre} ${m.codigo} va en semestres distintos en cada carrera`);
    }
    for (const b of car.bolsas) {
      if (!bolsas.has(b.id)) bolsas.set(b.id, b.porSemestre);
      else if (orden(bolsas.get(b.id)) !== orden(b.porSemestre)) errores.push(`${pre} la bolsa ${b.id} va en semestres distintos en cada carrera`);
    }
  }
  for (const [id, porSem] of bolsas) {
    const comp = (par.compartidas ?? []).find((c) => c.bolsa === id);
    if (comp?.modo !== 'suma') {
      for (const [k, cr] of Object.entries(porSem)) sumar(k, cr);
      continue;
    }
    const claves = Object.keys(porSem);
    if (claves.length === 1) sumar(claves[0], comp.creditos);
    else errores.push(`${pre} la bolsa compartida ${id} debe ir en una sola casilla (por ejemplo "7-9") para sumarla`);
  }
  revisarSemestres(suma, plan.creditosPorSemestre, `${pre} plan integrado`);
  const total = Object.values(suma).reduce((a, b) => a + b, 0);
  if (total !== plan.creditosTotales) errores.push(`${pre} plan integrado: total ${total}, el PDF dice ${plan.creditosTotales}`);
  return total;
}

// ---------- validación por carrera ----------
for (const car of carreras) {
  const pre = `[${car._etiqueta}]`;
  const enPlan = new Map(); // codigo -> entrada
  const sumaSem = {}; // "1" -> créditos, "7-8" -> créditos

  const sumar = (clave, cr) => (sumaSem[clave] = (sumaSem[clave] ?? 0) + cr);

  for (const m of car.materias) {
    if (!(m.codigo in catalogo)) errores.push(`${pre} ${m.codigo} no está en el catálogo`);
    for (const alt of m.alternativas ?? [])
      if (!(alt in catalogo)) errores.push(`${pre} alternativa ${alt} de ${m.codigo} no está en el catálogo`);
    if (!(m.area in car.areas)) errores.push(`${pre} ${m.codigo}: área "${m.area}" no definida`);
    if (!(Number.isInteger(m.semestre) && m.semestre >= 1 && m.semestre <= SEMESTRES_MAX)) errores.push(`${pre} ${m.codigo}: semestre inválido`);
    if (m.ciclo !== undefined && !['8A', '8B'].includes(m.ciclo)) errores.push(`${pre} ${m.codigo}: ciclo inválido "${m.ciclo}" (8A u 8B)`);
    if (enPlan.has(m.codigo)) errores.push(`${pre} ${m.codigo} está repetida`);
    enPlan.set(m.codigo, m);
    sumar(String(m.semestre), creditos(m.codigo));

    for (const op of codigosDe(m.requisitos))
      if (!codigoValido(op.c, car)) errores.push(`${pre} ${m.codigo}: requisito desconocido "${op.c}"`);
  }

  for (const b of car.bolsas) {
    if (!(b.area in car.areas)) errores.push(`${pre} bolsa ${b.id}: área "${b.area}" no definida`);
    let suma = 0;
    for (const [clave, cr] of Object.entries(b.porSemestre)) {
      sumar(clave, cr);
      suma += cr;
    }
    if (suma !== b.creditos) errores.push(`${pre} bolsa ${b.id}: porSemestre suma ${suma}, pero creditos = ${b.creditos}`);
  }

  for (const r of car.reglas)
    for (const op of codigosDe(r.requisitos))
      if (!codigoValido(op.c, car)) errores.push(`${pre} regla ${r.id}: requisito desconocido "${op.c}"`);

  // Créditos por semestre. En un plan integrado son los de las dos carreras juntas: se revisan
  // con la unión de las dos (revisarPlanIntegrado), no aquí.
  if (!car.planIntegrado) revisarSemestres(sumaSem, car.creditosPorSemestre, pre);
  // Cada semestre que aparece debe tener sus créditos (si no, la vista mostraría "undefined cr")
  for (let s = 1; s <= numeroDeSemestres(car); s++)
    if (!Number.isInteger(car.creditosPorSemestre[s])) errores.push(`${pre} semestre ${s}: falta en creditosPorSemestre`);
  const total = Object.values(sumaSem).reduce((a, b) => a + b, 0);
  if (total !== car.creditosTotales) errores.push(`${pre} total ${total}, el PDF dice ${car.creditosTotales}`);
  car._total = total;
  car._sumaSem = sumaSem;

  // Orden: un prerrequisito debería ir antes (o el mismo semestre si es correquisito).
  // En un grupo "O" basta con que UNA opción quede antes.
  for (const m of car.materias) {
    for (const grupo of m.requisitos ?? []) {
      const enEstePlan = grupo.filter((op) => enPlan.has(op.c));
      if (!enEstePlan.length) continue;
      const algunaAntes = enEstePlan.some((op) => {
        const s = enPlan.get(op.c).semestre;
        return op.co ? s <= m.semestre : s < m.semestre;
      });
      if (!algunaAntes)
        avisos.push(`${pre} ${m.codigo} (sem ${m.semestre}) pide ${textoRequisitos([grupo])}, que va en el mismo semestre o después`);
    }
  }
  car._enPlan = enPlan;
}

// ---------- planes integrados de parejas ----------
for (const it of integrados) it.total = revisarPlanIntegrado(it.par, it.resultado, it.pre);

// ---------- equivalencias ----------
for (const e of equiv.equivalencias) {
  for (const c of [e.materia, ...e.seCumpleCon.flat()])
    if (!(c in catalogo) && !(c in externos)) errores.push(`[equivalencias] código desconocido "${c}"`);
  // detalle = nombre y créditos de cada curso para la hoja "La cumplí con…"
  for (const [c, d] of Object.entries(e.detalle ?? {})) {
    if (!e.seCumpleCon.flat().includes(c)) errores.push(`[equivalencias] ${e.materia}: detalle de "${c}", que no está en seCumpleCon`);
    if (typeof d.nombre !== 'string' || !Number.isInteger(d.creditos)) errores.push(`[equivalencias] ${e.materia}: detalle de "${c}" sin nombre o créditos`);
  }
  if (e.detalle) for (const c of e.seCumpleCon.flat()) if (!(c in e.detalle)) errores.push(`[equivalencias] ${e.materia}: falta el detalle de "${c}"`);
}

// ---------- catálogo sin usar ----------
const usados = new Set();
for (const car of carreras)
  for (const m of car.materias) {
    [m.codigo, ...(m.alternativas ?? [])].forEach((c) => usados.add(c));
    // Un requisito sin créditos (RLEC, examen de clasificación…) cuenta como usado si alguien lo pide
    for (const op of (m.requisitos ?? []).flat()) if (catalogo[op.c]?.tipo === 'requisito') usados.add(op.c);
  }
for (const c of Object.keys(catalogo)) if (!usados.has(c)) avisos.push(`[catálogo] ${c} no aparece en ningún pénsum`);

// ---------- resumen en Markdown ----------
// Para comparar carreras uso la variante de por defecto (la primera) de cada una
const porDefecto = Object.fromEntries(
  bases.map((b) => [b.id, carreras.find((c) => c.id === b.id)]).filter(([, c]) => c)
);
const parejas = combinaciones(Object.keys(porDefecto))
  .filter((p) => p.length === 2)
  .map(([a, b]) => {
    const [A, B] = [porDefecto[a], porDefecto[b]];
    const compartidas = [...A._enPlan.keys()].filter((c) => B._enPlan.has(c));
    const discrepancias = compartidas.filter(
      (c) => textoRequisitos(A._enPlan.get(c).requisitos) !== textoRequisitos(B._enPlan.get(c).requisitos)
    );
    return { A, B, compartidas, discrepancias };
  });

let md = `# Resumen del pénsum (generado por tools/validar.mjs)\n\n`;
md += `> No editar a mano: se regenera con \`node tools/validar.mjs\`.\n`;
md += `> \`*\` = correquisito (antes o el mismo semestre). \`@ALGO\` = regla especial.\n\n`;

for (const car of carreras) {
  md += `## ${car.nombre} (${car.sigla}) · ${car.variante.nombre} — ${car._total} créditos\n\n_${car.version}_\n\n`;
  for (let s = 1; s <= numeroDeSemestres(car); s++) {
    const mats = car.materias.filter((m) => m.semestre === s);
    const bols = car.bolsas.filter((b) => String(s) in b.porSemestre);
    md += `### Semestre ${s} — ${car.planIntegrado ? 'plan integrado (las dos carreras)' : 'PDF'}: ${car.creditosPorSemestre[s]} cr\n\n`;
    md += `| Código | Materia | Cr | Requisitos | Área |\n|---|---|---|---|---|\n`;
    for (const m of mats) {
      const cod = [m.codigo, ...(m.alternativas ?? [])].join(' / ');
      const marca = catalogo[m.codigo]?.provisional ? ' ⚠️' : '';
      md += `| ${cod}${marca} | ${nombre(m.codigo)} | ${creditos(m.codigo)} | ${textoRequisitos(m.requisitos)} | ${car.areas[m.area]} |\n`;
    }
    for (const b of bols)
      md += `| _${b.id}_ | ${b.nombre} (bolsa) | ${b.porSemestre[s]} | — | ${car.areas[b.area]} |\n`;
    md += `\n`;
  }
  const rangos = car.bolsas.filter((b) => Object.keys(b.porSemestre).some((k) => k.includes('-')));
  if (rangos.length) {
    md += `### Repartidas entre varios semestres\n\n`;
    for (const b of rangos)
      for (const [k, cr] of Object.entries(b.porSemestre))
        if (k.includes('-')) md += `- **${b.nombre}** (${b.id}): ${cr} cr en semestres ${k}\n`;
    md += `\n`;
  }
  md += `### Bolsas de créditos\n\n`;
  for (const b of car.bolsas) md += `- **${b.nombre}** (${b.id}): ${b.creditos} cr${b.nota ? ` — ${b.nota}` : ''}\n`;
  md += `\n### Reglas especiales\n\n`;
  for (const r of car.reglas)
    md += `- **${r.id}**${r.porVerificar ? ' ⚠️ por verificar' : ''}: ${r.texto}\n`;
  md += `\n`;
}

for (const { A, B, compartidas, discrepancias } of parejas) {
  md += `## ${A.sigla} + ${B.sigla}: materias en los dos pénsum (${compartidas.length})\n\n`;
  for (const c of compartidas) {
    md += `- **${c}** ${nombre(c)} — ${A.sigla} sem ${A._enPlan.get(c).semestre}, ${B.sigla} sem ${B._enPlan.get(c).semestre}\n`;
  }
  md += `\n### Requisitos distintos según la carrera\n\n`;
  md += `| Materia | ${A.sigla} | ${B.sigla} |\n|---|---|---|\n`;
  for (const c of discrepancias)
    md += `| ${c} ${nombre(c)} | ${textoRequisitos(A._enPlan.get(c).requisitos)} | ${textoRequisitos(B._enPlan.get(c).requisitos)} |\n`;
  md += `\n`;
}

md += `\n## Excepciones por pareja (data/dobles/)\n\n`;
if (!parejasLeidas.length) md += `Ninguna: cada doble programa usa las reglas normales de cada carrera.\n`;
for (const par of parejasLeidas) {
  md += `### ${par.nombre} (${par.id})\n\n`;
  if (par.nota) md += `- ${par.nota}\n`;
  if (par.soloConVariantes)
    md += `- Solo con: ${Object.entries(par.soloConVariantes).map(([id, v]) => `${id}·${v}`).join(' + ')}. ${par.notaVariantes}\n`;
  if (par.planIntegrado)
    md += `- Plan integrado: ${Object.keys(par.planIntegrado.creditosPorSemestre).length} semestres, ${par.planIntegrado.creditosTotales} cr (${Object.values(par.planIntegrado.creditosPorSemestre).join(', ')}) — ${par.planIntegrado.fuente}\n`;
  for (const comp of par.compartidas ?? [])
    md += `- **${comp.nombre ?? comp.bolsa}** compartida: ${comp.creditos} cr en total, ${comp.modo === 'suma' ? 'sumando las dos carreras' : 'los mismos cursos para las dos'}${comp.nota ? ` — ${comp.nota}` : ''}\n`;
  for (const [id, cambios] of Object.entries(par.cambios ?? {}))
    md += `- Cambios en ${id}: ${Object.keys(cambios).join(', ')}\n`;
  md += `\n`;
}

md += `\n## Equivalencias\n\n`;
for (const e of equiv.equivalencias)
  md += `- **${e.materia}** se cumple con: ${e.seCumpleCon.map((o) => o.join(' + ')).join(' o ')}${e.pendiente ? ' ⚠️ pendiente' : ''}\n`;

md += `\n## Pendientes por confirmar\n\n`;
for (const [c, m] of Object.entries(catalogo)) if (m.provisional) md += `- ${c} ${m.nombre}: ${m.nota ?? 'código provisional'}\n`;
for (const e of equiv.equivalencias) if (e.pendiente) md += `- Equivalencia de ${e.materia}: ${e.nota}\n`;
// Reglas por verificar y notas de materias que dicen "por confirmar" (dudas al transcribir el PDF).
// La misma duda en varias versiones de una carrera sale una vez, con todas sus versiones.
const dudas = new Map(); // "IELC|NIVEL2|texto" -> { versiones, que, texto }
const anotar = (car, que, texto) => {
  const clave = `${car.sigla}|${que}|${texto}`;
  const version = car._etiqueta.replace(/ \(en .+\)$/, ' (doble)');
  const d = dudas.get(clave) ?? { versiones: [], que, texto };
  if (!d.versiones.includes(version)) d.versiones.push(version);
  dudas.set(clave, d);
};
for (const car of carreras) for (const r of car.reglas) if (r.porVerificar) anotar(car, r.id, r.texto);
for (const car of carreras) for (const m of car.materias) if (/por confirmar/i.test(m.nota ?? '')) anotar(car, m.codigo, m.nota);
for (const d of dudas.values()) md += `- [${d.versiones.join(', ')}] ${d.que}: ${d.texto}\n`;

for (const par of parejasLeidas) {
  if (/por confirmar/i.test(par.nota ?? '')) md += `- [pareja ${par.id}] ${par.nota}\n`;
  for (const comp of par.compartidas ?? [])
    if (/por confirmar/i.test(comp.nota ?? '')) md += `- [pareja ${par.id}] ${comp.bolsa}: ${comp.nota}\n`;
}

mkdirSync(join(raiz, 'docs'), { recursive: true });
writeFileSync(join(raiz, 'docs/resumen-pensum.md'), md);

// ---------- salida ----------
for (const car of carreras)
  console.log(`${car._etiqueta}: ${car.materias.length} materias + ${car.bolsas.length} bolsas = ${car._total} créditos`);
for (const { A, B, compartidas, discrepancias } of parejas)
  console.log(`${A.sigla} + ${B.sigla}: ${compartidas.length} compartidas · ${discrepancias.length} con requisitos distintos`);
for (const par of parejasLeidas)
  console.log(`Pareja ${par.id}: ${(par.compartidas ?? []).map((c) => `${c.bolsa} compartida ${c.creditos} cr`).join(', ') || 'sin compartidas'}${par.cambios ? ` · cambios en ${Object.keys(par.cambios).join(', ')}` : ''}`);
for (const it of integrados) console.log(`${it.pre}: plan integrado = ${it.total} créditos`);
if (avisos.length) console.log(`\nAvisos (${avisos.length}):\n  ` + avisos.join('\n  '));
if (errores.length) {
  console.error(`\nERRORES (${errores.length}):\n  ` + errores.join('\n  '));
  process.exit(1);
}
console.log('\n✔ Datos válidos. Resumen en docs/resumen-pensum.md');
