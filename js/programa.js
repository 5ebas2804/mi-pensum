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

// Cambios que puede traer una variante o un archivo de pareja (todos opcionales):
//   version, fuente, creditosTotales, creditosPorSemestre (reemplazan)
//   quitar:  ["MATE-1201"]                        materias que no están en esta versión
//   cambiar: { "MATE-1203": { "semestre": 1 } }   campos de una materia que cambian
//   agregar: [ { codigo, semestre, area, ... } ]  materias que solo están en esta versión
//   bolsas, reglas: { ID: cambios | null }        ver mezclarPorId
export const CAMPOS_DE_CAMBIO = ['version', 'fuente', 'creditosTotales', 'creditosPorSemestre', 'quitar', 'cambiar', 'agregar', 'bolsas', 'reglas'];

// Devuelve una copia de la carrera con los cambios aplicados (la original no se toca).
// "donde" solo sirve para el mensaje de error.
export function aplicarCambios(carrera, cambios, donde) {
  const car = structuredClone(carrera);
  for (const campo of ['version', 'fuente', 'creditosTotales', 'creditosPorSemestre'])
    if (cambios[campo] !== undefined) car[campo] = structuredClone(cambios[campo]);

  const quitar = new Set(cambios.quitar ?? []);
  car.materias = car.materias.filter((m) => !quitar.has(m.codigo));
  for (const [codigo, cambio] of Object.entries(cambios.cambiar ?? {})) {
    const m = car.materias.find((x) => x.codigo === codigo);
    if (!m) throw new Error(`${donde}: no puedo cambiar ${codigo}, no está en la carrera.`);
    Object.assign(m, structuredClone(cambio));
  }
  car.materias.push(...structuredClone(cambios.agregar ?? []));
  car.bolsas = mezclarPorId(car.bolsas, cambios.bolsas);
  car.reglas = mezclarPorId(car.reglas, cambios.reglas);
  return car;
}

// Cuántos semestres tiene una carrera ya armada: el último que nombra cualquiera de sus datos
// (casi siempre 8; el plan integrado Eléctrica + Electrónica llega a 9). Un rango "7-9" cuenta hasta 9.
export function numeroDeSemestres(car) {
  const claves = [
    ...car.materias.map((m) => m.semestre),
    ...car.bolsas.flatMap((b) => Object.keys(b.porSemestre ?? {})),
    ...Object.keys(car.creditosPorSemestre ?? {}),
  ];
  return Math.max(0, ...claves.map((k) => Number(String(k).split('-').at(-1))).filter(Number.isFinite));
}

// Arma la carrera de una variante. Si la variante no existe, usa la primera (la de por defecto),
// para que un dato viejo o mal escrito nunca deje la app sin abrir.
export function resolverCarrera(base, varianteId) {
  const variantes = base.variantes ?? [];
  const v = variantes.find((x) => x.id === varianteId) ?? variantes[0] ?? null;
  const car = v ? aplicarCambios(base, v, `${base.sigla} (${v.id})`) : structuredClone(base);
  car.variantes = variantes.map((x) => ({ id: x.id, nombre: x.nombre }));
  car.variante = v ? { id: v.id, nombre: v.nombre } : null;
  return car;
}

// ---------- Excepciones por pareja (data/dobles/<a>+<b>.json) ----------
// Un doble programa puede tener reglas propias: créditos compartidos entre las dos carreras
// ("compartidas", como los 6 de CLE de IELC + ISIS) y cambios a cada carrera ("cambios", mismo
// formato que una variante), que se aplican DESPUÉS de la variante. Sin archivo, nada cambia.

// Archivo de la pareja, si existe en el índice ({ id, archivo }) o null
export const parejaEnIndice = (dobles, a, b) => (dobles ?? []).find((d) => d.id === clavePareja(a, b)) ?? null;

// Algunas parejas solo valen para ciertas versiones de cada carrera ("soloConVariantes"):
// el plan integrado Eléctrica + Electrónica es para quienes empiezan con Cálculo. Con otra
// versión no se aplica nada y cada carrera sigue sus reglas normales.
export const parejaAplica = (pareja, carreras) =>
  Object.entries(pareja?.soloConVariantes ?? {}).every(([id, v]) => carreras[id]?.variante?.id === v);

// Aplica los cambios de la pareja a cada carrera: { ielc: car, isis: car } → copia con los cambios.
// Con "planIntegrado" (un solo PDF con las materias de las dos en N semestres), cada carrera toma
// los créditos por semestre de ese plan: son de las dos juntas, no de cada una (car.planIntegrado lo dice).
export function aplicarPareja(carreras, pareja) {
  const salida = { ...carreras };
  for (const [id, cambios] of Object.entries(pareja?.cambios ?? {})) {
    if (!salida[id]) throw new Error(`Pareja ${pareja.id}: trae cambios para "${id}", que no está en la pareja.`);
    salida[id] = aplicarCambios(salida[id], cambios, `Pareja ${pareja.id} → ${salida[id].sigla}`);
  }
  const plan = pareja?.planIntegrado;
  if (plan)
    for (const id of Object.keys(salida)) {
      salida[id] = { ...salida[id], creditosPorSemestre: structuredClone(plan.creditosPorSemestre) };
      salida[id].planIntegrado = { nombre: pareja.nombre, creditosTotales: plan.creditosTotales, fuente: plan.fuente };
    }
  return salida;
}

// ---------- Elegir el programa (pantalla de primera vez y "Cambiar programa") ----------
// El formulario trabaja con un "borrador": lo que llevo escogido, aunque esté incompleto.
//   { principal: 'ielc', varPrincipal: 'precalculo', doble: true, segunda: 'isis', varSegunda: 'precalculo' }

// Borrador a partir de un programa guardado (para abrir el formulario con lo que ya tengo)
export function borradorDesde(programa) {
  const [a, b] = programa?.carreras ?? [];
  return { principal: a?.id, varPrincipal: a?.variante, doble: Boolean(b), segunda: b?.id, varSegunda: b?.variante };
}

// Para la segunda carrera ofrezco todas menos la principal
export const opcionesSegunda = (indice, principal) => indice.filter((c) => c.id !== principal);

// Versión que propongo por defecto: la misma que la otra carrera si existe (si empecé con Cálculo
// en una, casi seguro también en la otra); si no, la primera de la lista.
export function varianteSugerida(variantes, preferida) {
  if (!variantes?.length) return undefined;
  return (variantes.find((v) => v.id === preferida) ?? variantes[0]).id;
}

// Borrador → programa válido. Lanza Error con un mensaje para mostrar en pantalla si falta algo.
export function armarPrograma(b) {
  if (!b?.principal) throw new Error('Escoge tu carrera.');
  const carreras = [{ id: b.principal, ...(b.varPrincipal ? { variante: b.varPrincipal } : {}) }];
  if (b.doble) {
    if (!b.segunda) throw new Error('Escoge la segunda carrera o marca que no tienes doble programa.');
    if (b.segunda === b.principal) throw new Error('La segunda carrera no puede ser la misma que la principal.');
    carreras.push({ id: b.segunda, ...(b.varSegunda ? { variante: b.varSegunda } : {}) });
  }
  return validarPrograma({ carreras });
}

// ¿Dos programas son el mismo? (mismas carreras, mismo orden, mismas versiones)
export function mismoPrograma(a, b) {
  const clave = (p) => JSON.stringify((p?.carreras ?? []).map((c) => [c.id, c.variante ?? null]));
  return clave(a) === clave(b);
}

// Ids del programa que no están en el índice (una carrera que se quitó o un archivo de otra versión)
export const carrerasDesconocidas = (programa, indice) =>
  (programa?.carreras ?? []).map((c) => c.id).filter((id) => !indice.some((x) => x.id === id));

// Cambiar de programa SOLO cambia "programa": materias, notas, bolsas ("cuenta como") de otras
// carreras, tareas y plan se quedan tal cual, para que al volver todo aparezca como estaba.
export function conPrograma(avance, programa) {
  return { ...avance, programa: structuredClone(validarPrograma(programa)) };
}
