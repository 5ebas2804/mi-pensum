// Carga los JSON del pénsum (data/). Rutas relativas: en GitHub Pages la app vive en /<repo>/.

import { PROGRAMA_POR_DEFECTO, normalizar, resolverCarrera, parejaEnIndice, aplicarPareja, parejaAplica } from './programa.js';

async function leer(ruta) {
  const res = await fetch(ruta);
  if (!res.ok) throw new Error(`No se pudo cargar ${ruta} (${res.status})`);
  return res.json();
}

// Índice (data/carreras/index.json): { carreras: [...], dobles: [...] }
export async function cargarIndice() {
  const indice = await leer('data/carreras/index.json');
  return { carreras: indice.carreras, dobles: indice.dobles ?? [] };
}

// Versiones (variantes) de una carrera, para ofrecerlas al escoger el programa: [{ id, nombre }]
// indice: la lista de carreras (cargarIndice().carreras)
export async function cargarVariantes(indice, id) {
  const info = indice.find((x) => x.id === id);
  if (!info) throw new Error(`La carrera "${id}" no está en data/carreras/index.json`);
  return ((await leer(info.archivo)).variantes ?? []).map((v) => ({ id: v.id, nombre: v.nombre }));
}

// Carga solo las carreras del programa, cada una en su versión (variante).
// programa: [{ id, variante }] o ['isis']. El orden importa: la primera es la principal.
// indiceYa: opcional, lo que devolvió cargarIndice() (así no lo pido dos veces).
// Si son dos carreras y la pareja tiene archivo en data/dobles/, también lo carga y aplica.
export async function cargarDatos(programa = PROGRAMA_POR_DEFECTO.carreras, indiceYa = null) {
  const pedidas = programa.map(normalizar);
  if (!pedidas.length || pedidas.some((c) => !/^[a-z]+$/.test(c.id)))
    throw new Error(`Carreras inválidas: ${pedidas.map((c) => c.id).join(', ')}`);

  const [materias, equivalencias, { carreras: indice, dobles }] = await Promise.all([
    leer('data/materias.json'),
    leer('data/equivalencias.json'),
    indiceYa ?? cargarIndice(),
  ]);
  const archivos = pedidas.map((c) => {
    const info = indice.find((x) => x.id === c.id);
    if (!info) throw new Error(`La carrera "${c.id}" no está en data/carreras/index.json`);
    return info.archivo;
  });
  // La pareja solo se busca en el índice (nunca "a ver si existe"): sin internet, pedir un
  // archivo que no existe haría fallar toda la carga.
  const infoPareja = pedidas.length === 2 ? parejaEnIndice(dobles, pedidas[0].id, pedidas[1].id) : null;
  const [pareja, ...bases] = await Promise.all([infoPareja ? leer(infoPareja.archivo) : null, ...archivos.map(leer)]);
  const resueltas = Object.fromEntries(bases.map((base, i) => [base.id, resolverCarrera(base, pedidas[i].variante)]));
  // Object.fromEntries conserva el orden: la primera sigue siendo la principal
  // Una pareja que no vale para estas versiones no se aplica (se guarda aparte para avisarlo)
  const aplica = parejaAplica(pareja, resueltas);
  const carreras = aplica ? aplicarPareja(resueltas, pareja) : resueltas;

  return {
    catalogo: materias.materias,
    equivalencias: equivalencias.equivalencias,
    externos: equivalencias.codigosExternos,
    indice,
    pareja: aplica ? pareja : null, // excepciones del doble programa (null si no hay o si es una sola carrera)
    parejaSinAplicar: aplica ? null : pareja, // la pareja tiene archivo, pero no para estas versiones
    carreras,
  };
}
