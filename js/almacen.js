// Guarda MI avance en localStorage (solo en este navegador, nunca en el repo)
// y permite exportarlo / importarlo como archivo JSON.

const CLAVE = 'pensum.avance';
const CLAVE_UI = 'pensum.ui';
export const VERSION = 1;

export function avanceVacio() {
  return { version: VERSION, materias: {} };
}

export function cargar() {
  try {
    const texto = localStorage.getItem(CLAVE);
    if (!texto) return avanceVacio();
    return validarAvance(JSON.parse(texto));
  } catch (e) {
    console.error('No se pudo leer el avance guardado:', e);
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
  }
  return av;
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
  return validarAvance(obj.avance);
}
