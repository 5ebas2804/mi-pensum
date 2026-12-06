// Carga los JSON del pénsum (data/). Rutas relativas: en GitHub Pages la app vive en /<repo>/.

import { PROGRAMA_POR_DEFECTO, normalizar, resolverCarrera } from './programa.js';

async function leer(ruta) {
  const res = await fetch(ruta);
  if (!res.ok) throw new Error(`No se pudo cargar ${ruta} (${res.status})`);
  return res.json();
}

// Lista de carreras disponibles (data/carreras/index.json)
export async function cargarIndice() {
  return (await leer('data/carreras/index.json')).carreras;
}

// Carga solo las carreras del programa, cada una en su versión (variante).
// programa: [{ id, variante }] o ['isis']. El orden importa: la primera es la principal.
export async function cargarDatos(programa = PROGRAMA_POR_DEFECTO.carreras) {
  const pedidas = programa.map(normalizar);
  if (!pedidas.length || pedidas.some((c) => !/^[a-z]+$/.test(c.id)))
    throw new Error(`Carreras inválidas: ${pedidas.map((c) => c.id).join(', ')}`);

  const [materias, equivalencias, indice] = await Promise.all([
    leer('data/materias.json'),
    leer('data/equivalencias.json'),
    cargarIndice(),
  ]);
  const archivos = pedidas.map((c) => {
    const info = indice.find((x) => x.id === c.id);
    if (!info) throw new Error(`La carrera "${c.id}" no está en data/carreras/index.json`);
    return info.archivo;
  });
  const bases = await Promise.all(archivos.map(leer));
  const carreras = bases.map((base, i) => resolverCarrera(base, pedidas[i].variante));

  return {
    catalogo: materias.materias,
    equivalencias: equivalencias.equivalencias,
    externos: equivalencias.codigosExternos,
    indice,
    carreras: Object.fromEntries(carreras.map((car) => [car.id, car])),
  };
}
