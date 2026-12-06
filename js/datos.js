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

// Versiones (variantes) de una carrera, para ofrecerlas al escoger el programa: [{ id, nombre }]
export async function cargarVariantes(indice, id) {
  const info = indice.find((x) => x.id === id);
  if (!info) throw new Error(`La carrera "${id}" no está en data/carreras/index.json`);
  return ((await leer(info.archivo)).variantes ?? []).map((v) => ({ id: v.id, nombre: v.nombre }));
}

// Carga solo las carreras del programa, cada una en su versión (variante).
// programa: [{ id, variante }] o ['isis']. El orden importa: la primera es la principal.
// indice: opcional, si ya lo tengo cargado (así no lo pido dos veces).
export async function cargarDatos(programa = PROGRAMA_POR_DEFECTO.carreras, indiceYa = null) {
  const pedidas = programa.map(normalizar);
  if (!pedidas.length || pedidas.some((c) => !/^[a-z]+$/.test(c.id)))
    throw new Error(`Carreras inválidas: ${pedidas.map((c) => c.id).join(', ')}`);

  const [materias, equivalencias, indice] = await Promise.all([
    leer('data/materias.json'),
    leer('data/equivalencias.json'),
    indiceYa ?? cargarIndice(),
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
