// Guarda MI avance en localStorage (solo en este navegador, nunca en el repo)
// y permite exportarlo / importarlo como archivo JSON.

import { PROGRAMA_POR_DEFECTO, validarPrograma } from './programa.js';

const CLAVE = 'pensum.avance';
const CLAVE_UI = 'pensum.ui';
export const VERSION = 1;

// Fase 3 agregó campos OPCIONALES (evaluaciones, objetivo, tareas) sin cambiar la versión:
// un avance guardado en la Fase 2 sigue siendo válido tal cual.
export function avanceVacio() {
  return { version: VERSION, materias: {}, tareas: [] };
}

// Fase 6: el avance también guarda el PROGRAMA (qué carreras y qué versión estudio). Va en el
// avance y no en las preferencias porque le da sentido a mis datos (las bolsas se guardan por
// carrera) y así viaja al exportar/importar entre celular y computador.
//
// Es un campo OPCIONAL (la versión sigue en 1). Un avance de antes no lo tiene: entonces asumo
// IELC + ISIS con Pre-Cálculo, que era lo único que existía. Devuelve true si lo agregó.
export function migrar(av) {
  if (av.programa !== undefined) return false;
  av.programa = structuredClone(PROGRAMA_POR_DEFECTO);
  return true;
}

const CLAVE_RESPALDO_MIGRACION = `${CLAVE}.antes-de-programa`;

export function cargar() {
  try {
    const texto = localStorage.getItem(CLAVE);
    if (!texto) return avanceVacio(); // primera vez: sin programa (se escoge en pantalla)
    const av = JSON.parse(texto);
    // Un programa dañado no debe arrastrar mis notas: lo descarto y se vuelve a asumir
    if (av?.programa !== undefined) {
      try {
        validarPrograma(av.programa);
      } catch (e) {
        console.warn('Programa guardado inválido, uso el de por defecto:', e.message);
        delete av.programa;
      }
    }
    validarAvance(av);
    if (migrar(av)) {
      // Migración silenciosa: copia intacta del avance de antes, por si acaso, y guardo el nuevo
      if (!localStorage.getItem(CLAVE_RESPALDO_MIGRACION)) localStorage.setItem(CLAVE_RESPALDO_MIGRACION, texto);
      guardar(av);
    }
    return av;
  } catch (e) {
    // No pierdo los datos: guardo una copia del texto original antes de empezar vacío
    console.error('No se pudo leer el avance guardado:', e);
    const texto = localStorage.getItem(CLAVE);
    if (texto) localStorage.setItem(`${CLAVE}.respaldo-${Date.now()}`, texto);
    return avanceVacio();
  }
}

export function guardar(avance) {
  localStorage.setItem(CLAVE, JSON.stringify(avance));
}

// Preferencias de la interfaz (carrera elegida, filtros...). No son datos académicos.
export function cargarUI() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_UI)) ?? {};
  } catch {
    return {};
  }
}
export function guardarUI(ui) {
  localStorage.setItem(CLAVE_UI, JSON.stringify(ui));
}

const esNota = (n) => typeof n === 'number' && n >= 0 && n <= 5;

// Revisa que un objeto tenga la forma de un avance válido. Lanza Error con un mensaje claro si no.
export function validarAvance(av) {
  if (!av || typeof av !== 'object') throw new Error('El archivo no contiene un objeto JSON.');
  if (av.version !== VERSION) throw new Error(`Versión de datos no soportada: ${av.version}.`);
  if (!av.materias || typeof av.materias !== 'object' || Array.isArray(av.materias))
    throw new Error('Falta el campo "materias".');

  for (const [codigo, r] of Object.entries(av.materias)) {
    if (!/^[A-Z0-9-]{2,20}$/.test(codigo)) throw new Error(`Código inválido: ${codigo}`);
    if (r.estado !== 'curso' && r.estado !== 'vista') throw new Error(`${codigo}: estado inválido "${r.estado}".`);
    if (!Array.isArray(r.intentos)) throw new Error(`${codigo}: falta la lista de intentos.`);
    for (const i of r.intentos) {
      const ok = i.nota === null || (typeof i.nota === 'number' && i.nota >= 0 && i.nota <= 5);
      if (!ok) throw new Error(`${codigo}: nota inválida ${i.nota}.`);
    }
    if (r.estado === 'vista' && r.intentos.length === 0) throw new Error(`${codigo}: está vista pero no tiene intentos.`);
    if (r.creditos !== undefined && !(Number.isInteger(r.creditos) && r.creditos >= 0 && r.creditos <= 20))
      throw new Error(`${codigo}: créditos inválidos.`);
    if (r.objetivo !== undefined && !esNota(r.objetivo)) throw new Error(`${codigo}: objetivo inválido.`);
    if (r.evaluaciones !== undefined) {
      if (!Array.isArray(r.evaluaciones)) throw new Error(`${codigo}: evaluaciones inválidas.`);
      for (const e of r.evaluaciones) {
        if (typeof e.id !== 'string' || typeof e.nombre !== 'string') throw new Error(`${codigo}: evaluación sin id o nombre.`);
        if (!(typeof e.porcentaje === 'number' && e.porcentaje >= 0 && e.porcentaje <= 100))
          throw new Error(`${codigo}: porcentaje inválido en "${e.nombre}".`);
        if (!(e.nota === null || esNota(e.nota))) throw new Error(`${codigo}: nota inválida en "${e.nombre}".`);
      }
    }
  }

  av.tareas ??= [];
  if (!Array.isArray(av.tareas)) throw new Error('El campo "tareas" debe ser una lista.');
  for (const t of av.tareas) {
    if (typeof t.id !== 'string' || typeof t.titulo !== 'string' || !t.titulo.trim()) throw new Error('Tarea sin id o título.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.fecha)) throw new Error(`Tarea "${t.titulo}": fecha inválida.`);
    if (typeof t.hecha !== 'boolean') throw new Error(`Tarea "${t.titulo}": falta si está hecha.`);
    if (!(t.codigo === null || typeof t.codigo === 'string')) throw new Error(`Tarea "${t.titulo}": materia inválida.`);
  }
  if (av.plan !== undefined) validarPlan(av.plan);
  if (av.programa !== undefined) validarPrograma(av.programa);
  return av;
}

// El plan (Fase 4) es opcional: un avance sin plan sigue siendo válido
function validarPlan(plan) {
  if (!plan || typeof plan !== 'object') throw new Error('Plan inválido.');
  if (!(Number.isInteger(plan.limite) && plan.limite >= 1 && plan.limite <= 40))
    throw new Error('Plan: límite de créditos inválido.');
  if (!Array.isArray(plan.periodos)) throw new Error('Plan: "periodos" debe ser una lista.');
  for (const p of plan.periodos) {
    if (typeof p.id !== 'string' || typeof p.nombre !== 'string' || !p.nombre.trim())
      throw new Error('Plan: periodo sin id o nombre.');
    if (typeof p.intersemestral !== 'boolean') throw new Error(`Plan, ${p.nombre}: falta si es intersemestral.`);
    if (!Array.isArray(p.items)) throw new Error(`Plan, ${p.nombre}: faltan sus materias.`);
    for (const it of p.items) {
      if (typeof it.id !== 'string') throw new Error(`Plan, ${p.nombre}: ítem sin id.`);
      if (it.cupo === true) {
        if (typeof it.nombre !== 'string') throw new Error(`Plan, ${p.nombre}: cupo sin nombre.`);
        if (!(Number.isInteger(it.creditos) && it.creditos >= 0 && it.creditos <= 20))
          throw new Error(`Plan, ${p.nombre}: créditos inválidos en "${it.nombre}".`);
        if (!it.bolsas || typeof it.bolsas !== 'object' || Object.values(it.bolsas).some((b) => typeof b !== 'string'))
          throw new Error(`Plan, ${p.nombre}: bolsas inválidas en "${it.nombre}".`);
      } else if (!(typeof it.codigo === 'string' && /^[A-Z0-9-]{2,20}$/.test(it.codigo))) {
        throw new Error(`Plan, ${p.nombre}: ítem sin código válido.`);
      }
    }
  }
}

// Descarga un archivo mis-datos-pensum-AAAA-MM-DD.json (el .gitignore ignora "mis-datos*.json")
export function exportar(avance) {
  const fecha = new Date().toLocaleDateString('sv'); // AAAA-MM-DD en hora local (no UTC)
  const contenido = { app: 'pensum', exportado: new Date().toISOString(), avance };
  const blob = new Blob([JSON.stringify(contenido, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mis-datos-pensum-${fecha}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  // Liberar la URL un poco después: hacerlo de inmediato puede cancelar la descarga en algunos navegadores
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Lee el texto de un archivo exportado y devuelve el avance (o lanza Error).
export function leerExportado(texto) {
  let obj;
  try {
    obj = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (obj?.app !== 'pensum') throw new Error('Este archivo no fue exportado por esta app.');
  const av = validarAvance(obj.avance);
  migrar(av); // un archivo exportado antes de existir el programa es de IELC + ISIS
  return av;
}
