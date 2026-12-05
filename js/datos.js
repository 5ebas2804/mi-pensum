// Carga los JSON del pénsum (data/). Rutas relativas: en GitHub Pages la app vive en /<repo>/.

async function leer(ruta) {
  const res = await fetch(ruta);
  if (!res.ok) throw new Error(`No se pudo cargar ${ruta} (${res.status})`);
  return res.json();
}

export async function cargarDatos() {
  const [materias, equivalencias, ielc, isis] = await Promise.all([
    leer('data/materias.json'),
    leer('data/equivalencias.json'),
    leer('data/carreras/ielc.json'),
    leer('data/carreras/isis.json'),
  ]);
  return {
    catalogo: materias.materias,
    equivalencias: equivalencias.equivalencias,
    externos: equivalencias.codigosExternos,
    carreras: { ielc, isis },
  };
}
