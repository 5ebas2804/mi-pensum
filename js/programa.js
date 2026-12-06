// Programa = una carrera principal y, si quiero, una segunda (doble programa).
// Lógica pura (sin DOM ni fetch) para poder probarla con Node.
//
// Cada carrera vive en UN archivo: lo común a todas sus versiones y, en "variantes", solo lo que
// cambia en cada una (por ejemplo, iniciar con Pre-Cálculo o directo con Cálculo). Así no se
// duplica el JSON completo. resolverCarrera() arma la carrera "plana" de siempre, la que usa
// js/logica.js, de modo que la lógica no se entera de que existen variantes.

// Lo que se asume si hay un avance guardado de antes de que existiera el selector (es el mío).
export const PROGRAMA_POR_DEFECTO = Object.freeze({
  carreras: Object.freeze([
    Object.freeze({ id: 'ielc', variante: 'precalculo' }),
    Object.freeze({ id: 'isis', variante: 'precalculo' }),
  ]),
});

export const MAX_CARRERAS = 2;
const ID_VALIDO = /^[a-z]+$/;
const VARIANTE_VALIDA = /^[a-z0-9-]+$/;

// Revisa la forma de un programa guardado. Lanza Error con un mensaje claro si no sirve.
export function validarPrograma(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.carreras)) throw new Error('Programa inválido.');
  if (p.carreras.length < 1 || p.carreras.length > MAX_CARRERAS)
    throw new Error(`El programa debe tener 1 o ${MAX_CARRERAS} carreras.`);
  for (const c of p.carreras) {
    if (!c || !ID_VALIDO.test(c.id)) throw new Error(`Programa: carrera inválida "${c?.id}".`);
    if (c.variante !== undefined && !VARIANTE_VALIDA.test(c.variante))
      throw new Error(`Programa: versión inválida "${c.variante}" en ${c.id}.`);
  }
  if (new Set(p.carreras.map((c) => c.id)).size !== p.carreras.length)
    throw new Error('Programa: una carrera está repetida.');
  return p;
}

// "isis" o { id, variante } → { id, variante? }
export const normalizar = (c) => (typeof c === 'string' ? { id: c } : { ...c });

// Clave del archivo de una pareja: ids en orden alfabético, así IELC+ISIS = ISIS+IELC
export const clavePareja = (a, b) => [a, b].sort().join('+');

// Todos los programas posibles con N carreras: N solas + N·(N−1)/2 parejas (sin importar el orden)
export function combinaciones(ids) {
  const solas = ids.map((id) => [id]);
  const parejas = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b]));
  return [...solas, ...parejas];
}

// Mezcla una lista de objetos con "id" (bolsas, reglas) con los cambios de una variante:
//   { CLE: { creditos: 6 } } → cambia solo esos campos de CLE
//   { NUEVA: { ...todo... } } → la agrega        { VIEJA: null } → la quita
function mezclarPorId(lista, cambios = {}) {
  let salida = lista.map((x) => structuredClone(x));
  for (const [id, cambio] of Object.entries(cambios)) {
    const i = salida.findIndex((x) => x.id === id);
    if (cambio === null) salida = salida.filter((x) => x.id !== id);
    else if (i >= 0) salida[i] = { ...salida[i], ...structuredClone(cambio) };
    else salida.push({ id, ...structuredClone(cambio) });
  }
  return salida;
}

// Arma la carrera de una variante. Si la variante no existe, usa la primera (la de por defecto),
// para que un dato viejo o mal escrito nunca deje la app sin abrir.
//
// Cambios que puede traer una variante (todos opcionales):
//   version, fuente, creditosTotales, creditosPorSemestre (reemplazan)
//   quitar:  ["MATE-1201"]                        materias que no están en esta versión
//   cambiar: { "MATE-1203": { "semestre": 1 } }   campos de una materia que cambian
//   agregar: [ { codigo, semestre, area, ... } ]  materias que solo están en esta versión
//   bolsas, reglas: { ID: cambios | null }        ver mezclarPorId
export function resolverCarrera(base, varianteId) {
  const variantes = base.variantes ?? [];
  const v = variantes.find((x) => x.id === varianteId) ?? variantes[0] ?? null;
  const car = structuredClone(base);
  car.variantes = variantes.map((x) => ({ id: x.id, nombre: x.nombre }));
  car.variante = v ? { id: v.id, nombre: v.nombre } : null;
  if (!v) return car;

  for (const campo of ['version', 'fuente', 'creditosTotales', 'creditosPorSemestre'])
    if (v[campo] !== undefined) car[campo] = structuredClone(v[campo]);

  const quitar = new Set(v.quitar ?? []);
  car.materias = car.materias.filter((m) => !quitar.has(m.codigo));
  for (const [codigo, cambios] of Object.entries(v.cambiar ?? {})) {
    const m = car.materias.find((x) => x.codigo === codigo);
    if (!m) throw new Error(`${base.sigla} (${v.id}): no puedo cambiar ${codigo}, no está en la carrera.`);
    Object.assign(m, structuredClone(cambios));
  }
  car.materias.push(...structuredClone(v.agregar ?? []));
  car.bolsas = mezclarPorId(car.bolsas, v.bolsas);
  car.reglas = mezclarPorId(car.reglas, v.reglas);
  return car;
}
