// Carga los JSON del pénsum (data/). Rutas relativas: en GitHub Pages la app vive en /<repo>/.

async function leer(ruta) {
  const res = await fetch(ruta);
  if (!res.ok) throw new Error(`No se pudo cargar ${ruta} (${res.status})`);
  return res.json();
}

// Mientras no exista el selector de programa (fase B), estas son las carreras de siempre
export const CARRERAS_POR_DEFECTO = ['ielc', 'isis'];

// Carga solo las carreras pedidas (una o dos). El orden importa: la primera es la principal.
export async function cargarDatos(ids = CARRERAS_POR_DEFECTO) {
  if (!ids.length || ids.some((id) => !/^[a-z]+$/.test(id))) throw new Error(`Carreras inválidas: ${ids.join(', ')}`);
  const [materias, equivalencias, ...lista] = await Promise.all([
    leer('data/materias.json'),
    leer('data/equivalencias.json'),
    ...ids.map((id) => leer(`data/carreras/${id}.json`)),
  ]);
  return {
    catalogo: materias.materias,
    equivalencias: equivalencias.equivalencias,
    externos: equivalencias.codigosExternos,
    carreras: Object.fromEntries(lista.map((car) => [car.id, car])),
  };
}
