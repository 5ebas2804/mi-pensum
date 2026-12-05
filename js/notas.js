// Calculadora de notas del semestre y utilidades de fechas. Funciones puras (se prueban con Node).
//
// Una evaluación: { id, nombre, porcentaje, nota }  — nota null = aún no la tengo.
// La nota definitiva de Los Andes se redondea a DOS decimales (2.976 → 2.98, 2.995 → 3.00).

import { NOTA_APROBATORIA, creditosDe, estadoDe } from './logica.js';

const EPS = 1e-9; // tolerancia para errores de coma flotante (0.1 + 0.2 = 0.30000000000000004)

// Redondeo "hacia arriba desde la mitad" a 2 decimales, robusto a coma flotante
export function redondear2(x) {
  return Math.round((x + EPS) * 100) / 100;
}

// Calcula todo lo que la vista necesita a partir de las evaluaciones y una nota meta.
//   puntos      → lo que ya aporté a la definitiva (sobre 5). Ej.: 4.0 en un 30 % aporta 1.2
//   acumulada   → promedio ponderado SOLO de lo evaluado ("cómo voy")
//   restante    → % que aún no tiene nota (100 − evaluado; incluye lo que no he registrado)
//   minimo      → definitiva si saco 0 en todo lo que falta
//   maximo      → definitiva si saco 5 en todo lo que falta
//   necesita    → nota mínima (2 decimales, redondeada hacia arriba) en lo restante para llegar a la meta
//   estado      → 'cerrada' | 'asegurada' | 'posible' | 'imposible'
export function calcularNotas(evaluaciones, meta = NOTA_APROBATORIA) {
  let pctTotal = 0;
  let pctEvaluado = 0;
  let puntos = 0;
  for (const e of evaluaciones) {
    const p = Number(e.porcentaje) || 0;
    pctTotal += p;
    if (typeof e.nota === 'number') {
      pctEvaluado += p;
      puntos += (e.nota * p) / 100;
    }
  }
  const restante = Math.max(0, 100 - pctEvaluado);
  const r = restante / 100;
  const res = {
    pctTotal: redondear2(pctTotal),
    pctEvaluado: redondear2(pctEvaluado),
    restante: redondear2(restante),
    faltaRegistrar: redondear2(Math.max(0, 100 - pctTotal)),
    excede: pctTotal > 100 + EPS,
    puntos,
    acumulada: pctEvaluado > EPS ? redondear2(puntos / (pctEvaluado / 100)) : null,
    minimo: redondear2(puntos),
    maximo: redondear2(puntos + 5 * r),
    meta,
    necesita: null,
    estado: null,
    final: null,
  };

  if (restante <= EPS) {
    res.final = redondear2(puntos);
    res.estado = 'cerrada';
    res.alcanzaMeta = res.final >= meta;
    return res;
  }
  if (redondear2(puntos) >= meta) {
    res.estado = 'asegurada';
    res.necesita = 0;
    return res;
  }
  // Menor nota n (múltiplo de 0.01) tal que redondear2(puntos + n·r) >= meta
  let n = Math.ceil(((meta - 0.005 - puntos) / r) * 100 - EPS) / 100;
  n = Math.max(0, n);
  while (redondear2(puntos + n * r) < meta) n = redondear2(n + 0.01);
  while (n > 0 && redondear2(puntos + (n - 0.01) * r) >= meta) n = redondear2(n - 0.01);
  res.necesita = n;
  res.estado = n > 5 ? 'imposible' : 'posible';
  return res;
}

// Promedio del semestre con lo evaluado hasta ahora (proyección; NO entra al promedio acumulado)
export function proyeccionSemestre(ctx) {
  let suma = 0;
  let creditos = 0;
  for (const [codigo, reg] of Object.entries(ctx.avance.materias)) {
    if (estadoDe(ctx, codigo) !== 'curso') continue;
    const c = calcularNotas(reg.evaluaciones ?? []);
    const cr = creditosDe(ctx, codigo);
    if (c.acumulada == null || !cr) continue;
    suma += c.acumulada * cr;
    creditos += cr;
  }
  return creditos ? { promedio: redondear2(suma / creditos), creditos } : { promedio: null, creditos: 0 };
}

// ---------------------------------------------------------------------------
// Fechas (siempre en hora LOCAL: new Date('2026-12-10') sería medianoche UTC = 9 dic en Colombia)
// ---------------------------------------------------------------------------

export function fechaLocal(fecha) {
  const d = fecha ?? new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parsearFecha(texto) {
  const [a, m, d] = texto.split('-').map(Number);
  return new Date(a, m - 1, d);
}

// Días entre hoy y la fecha (negativo = vencida). `hoy` se pasa como parámetro para poder probarlo.
export function diasHasta(texto, hoy = new Date()) {
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((parsearFecha(texto) - inicio) / 86400000);
}

// Identificador corto y único. No uso crypto.randomUUID porque no existe en http:// de una IP local.
export function nuevoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
