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
//  Todo lo de arriba se revisa en CADA variante (con Pre-Cálculo, con Cálculo…) ya armada.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolverCarrera, combinaciones } from '../js/programa.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (ruta) => JSON.parse(readFileSync(join(raiz, ruta), 'utf8'));

const catalogo = leer('data/materias.json').materias;
const equiv = leer('data/equivalencias.json');
const externos = equiv.codigosExternos;
const indice = leer('data/carreras/index.json').carreras;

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
    if (!(m.semestre >= 1 && m.semestre <= 8)) errores.push(`${pre} ${m.codigo}: semestre inválido`);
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

  // Créditos por semestre. Las claves "7-8" agrupan varios semestres.
  const grupos = Object.keys(sumaSem).filter((k) => k.includes('-'));
  const enGrupo = new Set();
  for (const g of grupos) {
    const [a, b] = g.split('-').map(Number);
    const sems = Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
    sems.forEach((s) => enGrupo.add(s));
    const real = sems.reduce((t, s) => t + (sumaSem[s] ?? 0), sumaSem[g]);
    const pdf = sems.reduce((t, s) => t + car.creditosPorSemestre[s], 0);
    if (real !== pdf) errores.push(`${pre} semestres ${g}: suman ${real}, el PDF dice ${pdf}`);
  }
  for (const [s, pdf] of Object.entries(car.creditosPorSemestre)) {
    if (enGrupo.has(s)) continue;
    if ((sumaSem[s] ?? 0) !== pdf) errores.push(`${pre} semestre ${s}: suma ${sumaSem[s] ?? 0}, el PDF dice ${pdf}`);
  }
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
  for (const m of car.materias) [m.codigo, ...(m.alternativas ?? [])].forEach((c) => usados.add(c));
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
  for (let s = 1; s <= 8; s++) {
    const mats = car.materias.filter((m) => m.semestre === s);
    const bols = car.bolsas.filter((b) => String(s) in b.porSemestre);
    md += `### Semestre ${s} — PDF: ${car.creditosPorSemestre[s]} cr\n\n`;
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

md += `\n## Equivalencias\n\n`;
for (const e of equiv.equivalencias)
  md += `- **${e.materia}** se cumple con: ${e.seCumpleCon.map((o) => o.join(' + ')).join(' o ')}${e.pendiente ? ' ⚠️ pendiente' : ''}\n`;

md += `\n## Pendientes por confirmar\n\n`;
for (const [c, m] of Object.entries(catalogo)) if (m.provisional) md += `- ${c} ${m.nombre}: ${m.nota ?? 'código provisional'}\n`;
for (const e of equiv.equivalencias) if (e.pendiente) md += `- Equivalencia de ${e.materia}: ${e.nota}\n`;
for (const car of carreras) for (const r of car.reglas) if (r.porVerificar) md += `- [${car._etiqueta}] ${r.id}: ${r.texto}\n`;

mkdirSync(join(raiz, 'docs'), { recursive: true });
writeFileSync(join(raiz, 'docs/resumen-pensum.md'), md);

// ---------- salida ----------
for (const car of carreras)
  console.log(`${car._etiqueta}: ${car.materias.length} materias + ${car.bolsas.length} bolsas = ${car._total} créditos`);
for (const { A, B, compartidas, discrepancias } of parejas)
  console.log(`${A.sigla} + ${B.sigla}: ${compartidas.length} compartidas · ${discrepancias.length} con requisitos distintos`);
if (avisos.length) console.log(`\nAvisos (${avisos.length}):\n  ` + avisos.join('\n  '));
if (errores.length) {
  console.error(`\nERRORES (${errores.length}):\n  ` + errores.join('\n  '));
  process.exit(1);
}
console.log('\n✔ Datos válidos. Resumen en docs/resumen-pensum.md');
