// Lógica pura de la app: no toca el DOM ni localStorage, así se puede probar con Node.
//
// Vocabulario:
//   datos   = { catalogo, equivalencias, externos, carreras: { ielc, isis } }  (lo que hay en data/)
//   avance  = { version, materias: { CODIGO: registro } }                      (lo que guardo en localStorage)
//   registro = { estado: 'curso' | 'vista', intentos: [{ nota }], nombre?, creditos?, bolsas? }
//   ctx     = { datos, avance, contarCurso }  — contarCurso: tratar "en curso" como aprobada
//
// La pieza central es cumple(ctx, carrera, codigo): ¿este requisito ya está cumplido en esta carrera?
// Todo lo demás (disponibles, créditos, reglas) se apoya en ella.

export const NOTA_APROBATORIA = 3.0;

// ---------------------------------------------------------------------------
// Estado de una materia según mis registros
// ---------------------------------------------------------------------------

export function registroDe(ctx, codigo) {
  return ctx.avance.materias[codigo];
}

export function ultimaNota(registro) {
  const ultimo = registro?.intentos?.at(-1);
  return ultimo ? ultimo.nota : undefined;
}

// 'pendiente' | 'curso' | 'vista' | 'perdida'
export function estadoDe(ctx, codigo) {
  const r = registroDe(ctx, codigo);
  if (!r) return 'pendiente';
  if (r.estado === 'curso') return 'curso';
  const nota = ultimaNota(r);
  // Sin nota (null/undefined) = aprobada sin calificación numérica (p. ej. RLEC)
  return nota == null || nota >= NOTA_APROBATORIA ? 'vista' : 'perdida';
}

// Al cambiar de curso (CCOM-1000 → ESCR-1101 + ESCR-1102) el registro del anterior sobra, pero los
// intentos perdidos siguen en mi promedio: se conservan. Devuelve el registro que queda, o null.
export function soloPerdidas(registro) {
  const intentos = (registro?.intentos ?? []).filter((i) => typeof i.nota === 'number' && i.nota < NOTA_APROBATORIA);
  if (!intentos.length) return null;
  const { evaluaciones, objetivo, ...resto } = structuredClone(registro);
  return { ...resto, estado: 'vista', intentos };
}

// Cambia el estado de un registro y devuelve el registro nuevo (o null si queda pendiente).
// No modifica el original. Reglas:
//   - Pendiente: se borra el registro.
//   - En curso: si venía aprobada, ese último intento era un error y se quita;
//     los intentos perdidos se conservan (la estoy repitiendo).
//   - Vista: si ya estaba vista, se corrige la última nota; si no, se agrega un intento nuevo.
export function aplicarEstado(registro, estado, nota = null) {
  if (estado === 'pendiente') return null;
  const r = structuredClone(registro ?? { intentos: [] });
  const ultima = r.intentos.at(-1);
  const ultimaAprobada = r.estado === 'vista' && ultima && (ultima.nota == null || ultima.nota >= NOTA_APROBATORIA);
  const ultimaPerdida = r.estado === 'vista' && ultima && typeof ultima.nota === 'number' && ultima.nota < NOTA_APROBATORIA;

  if (estado === 'curso') {
    if (ultimaAprobada) r.intentos.pop(); // corrección: sus evaluaciones siguen siendo de este semestre
    if (ultimaPerdida) {
      // La repito: empieza limpia (las notas del intento perdido ya están en el historial)
      delete r.evaluaciones;
      delete r.objetivo;
    }
    r.estado = 'curso';
  } else if (estado === 'vista') {
    if (r.estado === 'vista' && ultima) ultima.nota = nota;
    else r.intentos.push({ nota });
    r.estado = 'vista';
  } else {
    throw new Error(`Estado desconocido: ${estado}`);
  }
  return r;
}

export function creditosDe(ctx, codigo) {
  return registroDe(ctx, codigo)?.creditos ?? ctx.datos.catalogo[codigo]?.creditos ?? 0;
}

export function nombreDe(ctx, codigo) {
  return (
    ctx.datos.catalogo[codigo]?.nombre ??
    registroDe(ctx, codigo)?.nombre ??
    ctx.datos.externos[codigo] ??
    codigo
  );
}

// Aprobada "de verdad" (o en curso, si contarCurso está activo)
function aprobadaDirecta(ctx, codigo) {
  const e = estadoDe(ctx, codigo);
  return e === 'vista' || (e === 'curso' && ctx.contarCurso);
}

// Aprobada directamente o mediante una equivalencia.
// Las equivalencias se miran UN solo nivel: CCOM-1000 ↔ ESCR-1102 se apuntan entre sí
// y si se siguieran recursivamente el programa quedaría en un ciclo infinito.
function cumpleBase(ctx, codigo) {
  if (aprobadaDirecta(ctx, codigo)) return true;
  return ctx.datos.equivalencias.some(
    (eq) => eq.materia === codigo && eq.seCumpleCon.some((opcion) => opcion.every((c) => aprobadaDirecta(ctx, c)))
  );
}

// En curso directamente, o porque estoy completando una equivalencia: todos sus cursos están
// vistos o en curso y al menos uno en curso (ESCR-1101 vista + ESCR-1102 en curso → CCOM-1000 en curso).
function enCursoBase(ctx, codigo) {
  if (estadoDe(ctx, codigo) === 'curso') return true;
  return ctx.datos.equivalencias.some(
    (eq) =>
      eq.materia === codigo &&
      eq.seCumpleCon.some((op) => {
        const estados = op.map((c) => estadoDe(ctx, c));
        return estados.includes('curso') && estados.every((e) => e === 'curso' || e === 'vista');
      })
  );
}

// ---------------------------------------------------------------------------
// Pénsum de una carrera
// ---------------------------------------------------------------------------

export function entradaDe(carrera, codigo) {
  return carrera.materias.find((m) => m.codigo === codigo || m.alternativas?.includes(codigo));
}

// Códigos que sirven para una entrada: el principal y sus alternativas (MATE-2210 / MATE-2211)
export function codigosDeEntrada(entrada) {
  return [entrada.codigo, ...(entrada.alternativas ?? [])];
}

// La misma casilla aunque cada carrera la escriba al revés (IELE-1118 / 1218 en IELE, 1218 / 1118 en IELC)
export const claveDeEntrada = (entrada) => [...codigosDeEntrada(entrada)].sort().join('|');

// Formas de llenar una casilla: cada código que sirve (MATE-2301, MATE-2303) y cada equivalencia que
// tenga los datos de sus cursos (ESCR-1101 + ESCR-1102 en vez de CCOM-1000).
//   → [{ codigos: ['MATE-2301'], eq: null }, { codigos: ['ESCR-1101', 'ESCR-1102'], eq, i }]
export function opcionesDeEntrada(datos, entrada) {
  const codigos = codigosDeEntrada(entrada);
  return [
    ...codigos.map((c) => ({ codigos: [c], eq: null })),
    ...datos.equivalencias
      .filter((eq) => eq.detalle && codigos.includes(eq.materia))
      .flatMap((eq) => eq.seCumpleCon.map((op, i) => ({ codigos: op, eq, i }))),
  ];
}

// Las opciones de la casilla que llena `codigo`, sea del pénsum (MATE-2303) o de una equivalencia
// (ESCR-1101 → la casilla de CCOM-1000), y cuál de ellas lo incluye. null si no llena ninguna.
export function opcionesDeCodigo(datos, codigo) {
  for (const directa of [true, false]) {
    for (const car of Object.values(datos.carreras)) {
      for (const entrada of car.materias) {
        if (codigosDeEntrada(entrada).includes(codigo) !== directa) continue;
        const opciones = opcionesDeEntrada(datos, entrada);
        const actual = opciones.find((o) => o.codigos.includes(codigo));
        if (actual) return { entrada, opciones, actual };
      }
    }
  }
  return null;
}

export function carrerasConMateria(datos, codigo) {
  return Object.values(datos.carreras).filter((car) => entradaDe(car, codigo));
}

// ¿El requisito `codigo` está cumplido en `carrera`?
export function cumple(ctx, carrera, codigo) {
  const entrada = entradaDe(carrera, codigo);
  const candidatos = entrada ? codigosDeEntrada(entrada) : [codigo];
  if (candidatos.some((c) => cumpleBase(ctx, c))) return true;

  // Bloques (física en ISIS): `cubre` son los cupos del pénsum, en orden.
  // Si tengo n materias distintas de `de`, quedan cubiertos los primeros n cupos.
  for (const regla of carrera.reglas) {
    if (regla.tipo !== 'bloque' || !regla.cubre.includes(codigo)) continue;
    const n = regla.de.filter((c) => cumpleBase(ctx, c)).length;
    if (n > regla.cubre.indexOf(codigo)) return true;
  }
  return false;
}

export function enCurso(ctx, carrera, codigo) {
  const entrada = entradaDe(carrera, codigo);
  const candidatos = entrada ? codigosDeEntrada(entrada) : [codigo];
  if (candidatos.some((c) => enCursoBase(ctx, c))) return true;

  // En un bloque, una materia que estoy viendo ocupa el siguiente cupo libre
  for (const regla of carrera.reglas) {
    if (regla.tipo !== 'bloque' || !regla.cubre.includes(codigo)) continue;
    const aprobadas = regla.de.filter((c) => cumpleBase(ctx, c)).length;
    const viendo = regla.de.filter((c) => estadoDe(ctx, c) === 'curso' && !cumpleBase(ctx, c)).length;
    if (aprobadas + viendo > regla.cubre.indexOf(codigo)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Requisitos de una materia (los propios + los que agregan las reglas generales)
// ---------------------------------------------------------------------------

const claveGrupo = (g) => g.map((o) => o.c).sort().join('|');

export function requisitosDe(carrera, entrada) {
  const lista = (entrada.requisitos ?? []).map((grupo) => ({ grupo, regla: null }));
  const yaEstan = new Set(lista.map((x) => claveGrupo(x.grupo)));

  for (const regla of carrera.reglas) {
    if (regla.tipo !== 'requisito-para-grupo') continue;
    const { prefijo, semestreMinimo } = regla.aplicaA;
    if (!entrada.codigo.startsWith(prefijo) || entrada.semestre < semestreMinimo) continue;
    for (const grupo of regla.requisitos) {
      if (yaEstan.has(claveGrupo(grupo))) continue; // la materia ya lo pedía
      yaEstan.add(claveGrupo(grupo));
      lista.push({ grupo, regla });
    }
  }
  return lista;
}

// Reglas especiales "@ALGO"
function evaluarToken(ctx, carrera, id) {
  const regla = carrera.reglas.find((r) => r.tipo === 'token' && r.id === id);
  if (!regla) return { ok: false, texto: `Regla desconocida: ${id}` };
  if (regla.bloquea === false) return { ok: true, aviso: regla.texto };

  if (id === 'NIVEL-1-2') {
    // Todas las materias obligatorias de nivel 1 y 2: códigos XXXX-1YYY y XXXX-2YYY del pénsum
    const faltan = carrera.materias
      .filter((m) => /-[12]\d{3}$/.test(m.codigo) && !cumple(ctx, carrera, m.codigo))
      .map((m) => m.codigo);
    return { ok: faltan.length === 0, texto: regla.texto, faltan };
  }
  return { ok: false, texto: `Regla sin implementar: ${id}` };
}

// Evalúa si puedo inscribir `codigo` en `carrera`.
// Devuelve { estado: 'disponible' | 'correquisito' | 'bloqueada', faltan, correquisitos, avisos }
//   faltan        → grupos que no cumplo (lo que bloquea)
//   correquisitos → grupos que puedo cumplir inscribiendo esa materia al mismo tiempo
//   avisos        → reglas por verificar que no bloquean
// soloPre = true ignora los correquisitos (se usa para no entrar en ciclos entre correquisitos).
export function evaluar(ctx, carrera, codigo, soloPre = false) {
  const entrada = entradaDe(carrera, codigo);
  const res = { estado: 'disponible', faltan: [], correquisitos: [], avisos: [] };
  if (!entrada) return res;

  for (const { grupo, regla } of requisitosDe(carrera, entrada)) {
    const tokens = grupo.filter((o) => o.c.startsWith('@'));
    if (tokens.length) {
      for (const t of tokens) {
        const r = evaluarToken(ctx, carrera, t.c.slice(1));
        if (r.aviso) res.avisos.push(r.aviso);
        if (!r.ok) res.faltan.push({ grupo, regla, texto: r.texto, detalle: r.faltan });
      }
      continue;
    }

    if (grupo.some((o) => cumple(ctx, carrera, o.c))) continue;

    const esCorrequisito = grupo.every((o) => o.co);
    if (!esCorrequisito) {
      res.faltan.push({ grupo, regla });
      continue;
    }
    if (soloPre) continue;
    // Correquisito: no bloquea si ya la estoy viendo o si la puedo inscribir al mismo tiempo
    if (grupo.some((o) => enCurso(ctx, carrera, o.c))) continue;
    const juntas = grupo.filter((o) => entradaDe(carrera, o.c) && evaluar(ctx, carrera, o.c, true).estado !== 'bloqueada');
    if (juntas.length) res.correquisitos.push({ grupo, regla, opciones: juntas.map((o) => o.c) });
    else res.faltan.push({ grupo, regla });
  }

  if (res.faltan.length) res.estado = 'bloqueada';
  else if (res.correquisitos.length) res.estado = 'correquisito';
  return res;
}

// Materias del pénsum que me faltan, con su evaluación.
// Excluye las cumplidas, las que estoy viendo y los requisitos sin créditos (RLEC, idiomas).
export function pendientesConEvaluacion(ctx, carrera) {
  return carrera.materias
    .filter((m) => ctx.datos.catalogo[m.codigo]?.tipo !== 'requisito')
    .filter((m) => !cumple(ctx, carrera, m.codigo) && !enCurso(ctx, carrera, m.codigo))
    .map((m) => ({ entrada: m, ...evaluar(ctx, carrera, m.codigo) }));
}

// ---------------------------------------------------------------------------
// Créditos y promedio
// ---------------------------------------------------------------------------

// "Cuenta también como": una materia del pénsum que en ESTA carrera además llena una bolsa
// (p. ej. Pre-Cálculo, que en ISIS también es la Electiva en Ciencias). Devuelve el id o null.
export function bolsaDeEntrada(ctx, carrera, entrada) {
  for (const c of codigosDeEntrada(entrada)) {
    const id = ctx.avance.materias[c]?.bolsas?.[carrera.id];
    if (id && carrera.bolsas.some((b) => b.id === id)) return id;
  }
  return null;
}

// Progreso de una carrera por CUPOS del pénsum (CCOM-1000 vale 3 aunque la cumplas con 2+2).
// Usa ctx con contarCurso = false para que "aprobados" sea real.
//
// Una materia del pénsum asignada a una bolsa cumple LAS DOS cosas: su casilla y la bolsa
// (así lo cuenta la auditoría con Pre-Cálculo y la Electiva en Ciencias de ISIS). La bolsa
// sigue exigiendo lo que dice el PDF.
export function progreso(ctx, carrera) {
  let aprobados = 0;
  let curso = 0;
  for (const m of carrera.materias) {
    const cr = ctx.datos.catalogo[m.codigo]?.creditos ?? 0;
    if (cumple(ctx, carrera, m.codigo)) aprobados += cr;
    else if (enCurso(ctx, carrera, m.codigo)) curso += cr;
  }

  const bolsas = carrera.bolsas.map((b) => {
    const asignadas = Object.keys(ctx.avance.materias).filter(
      (c) => ctx.avance.materias[c].bolsas?.[carrera.id] === b.id
    );
    let suma = 0;
    let sumaCurso = 0;
    for (const c of asignadas) {
      const e = estadoDe(ctx, c);
      if (e === 'vista') suma += creditosDe(ctx, c);
      else if (e === 'curso') sumaCurso += creditosDe(ctx, c);
    }
    const requeridos = b.creditos;
    // Una bolsa no puede aportar más créditos de los que exige
    const aporta = Math.min(suma, requeridos);
    const aportaCurso = Math.min(sumaCurso, requeridos - aporta);
    aprobados += aporta;
    curso += aportaCurso;
    return { bolsa: b, requeridos, asignadas, aprobados: aporta, curso: aportaCurso, sobrantes: suma - aporta };
  });

  return {
    total: carrera.creditosTotales,
    aprobados,
    curso,
    faltantes: carrera.creditosTotales - aprobados,
    bolsas,
  };
}

// Bolsas de una materia, solo en las carreras cargadas: si cambio de programa, las asignaciones
// a carreras que ya no estudio se conservan en mis datos pero no cuentan.
function bolsasActivas(ctx, codigo) {
  return Object.entries(ctx.avance.materias[codigo].bolsas ?? {}).filter(([car, id]) => id && ctx.datos.carreras[car]);
}

// Requisitos sin créditos (RLEC, segundo idioma, examen de clasificación…) que pide alguna de mis
// carreras: en su pénsum, en un requisito o en una regla. También los que ya marqué, para no esconderlos.
export function requisitosSinCreditos(ctx) {
  const esReq = (c) => ctx.datos.catalogo[c]?.tipo === 'requisito';
  const pedidos = new Set();
  for (const car of Object.values(ctx.datos.carreras)) {
    for (const m of car.materias) {
      if (esReq(m.codigo)) pedidos.add(m.codigo);
      for (const op of (m.requisitos ?? []).flat()) if (esReq(op.c)) pedidos.add(op.c);
    }
    for (const r of car.reglas) for (const op of (r.requisitos ?? []).flat()) if (esReq(op.c)) pedidos.add(op.c);
  }
  for (const c of Object.keys(ctx.avance.materias)) if (esReq(c)) pedidos.add(c);
  return Object.keys(ctx.datos.catalogo).filter((c) => pedidos.has(c));
}

// Créditos COMPARTIDOS de un doble programa (data/dobles/<a>+<b>.json → "compartidas").
// Ejemplo: en IELC + ISIS la auditoría pide 6 créditos de libre elección EN TOTAL y los mismos
// cursos sirven para las dos carreras. Cuenta cada materia una sola vez, con sus créditos reales,
// si en alguna de las dos carreras la marqué en esa bolsa.
// Sin archivo de pareja (o con una sola carrera) no hay compartidas: cada bolsa va por su lado.
export function verificadoresCompartidos(ctx) {
  const cargadas = Object.values(ctx.datos.carreras);
  if (cargadas.length < 2) return [];
  return (ctx.datos.pareja?.compartidas ?? [])
    .filter((comp) => cargadas.every((car) => car.bolsas.some((b) => b.id === comp.bolsa)))
    .map((comp) => {
      const materias = Object.keys(ctx.avance.materias).filter((c) => bolsasActivas(ctx, c).some(([, id]) => id === comp.bolsa));
      let aprobados = 0;
      let curso = 0;
      for (const c of materias) {
        const e = estadoDe(ctx, c);
        if (e === 'vista') aprobados += creditosDe(ctx, c);
        else if (e === 'curso') curso += creditosDe(ctx, c);
      }
      return { ...comp, requeridos: comp.creditos, materias, aprobados, curso, completo: aprobados >= comp.creditos };
    });
}

// El verificador compartido de una bolsa (o null si esa bolsa no se comparte en este programa)
export const verificadorCompartido = (ctx, bolsaId) => verificadoresCompartidos(ctx).find((v) => v.bolsa === bolsaId) ?? null;

// El de libre elección, el caso de IELC + ISIS
export const verificadorCLE = (ctx) => verificadorCompartido(ctx, 'CLE');

// Promedio acumulado: TODOS los intentos con nota numérica, ponderados por créditos.
// (En Los Andes una materia perdida y luego repetida aporta las dos notas.)
export function promedio(ctx) {
  let puntos = 0;
  let creditos = 0;
  for (const codigo of Object.keys(ctx.avance.materias)) {
    const cr = creditosDe(ctx, codigo);
    if (!cr) continue;
    for (const intento of ctx.avance.materias[codigo].intentos ?? []) {
      if (typeof intento.nota !== 'number') continue;
      puntos += intento.nota * cr;
      creditos += cr;
    }
  }
  return { promedio: creditos ? puntos / creditos : null, creditos };
}

// Créditos reales aprobados (cada materia una sola vez, con sus créditos reales).
export function creditosAprobadosReales(ctx) {
  return Object.keys(ctx.avance.materias)
    .filter((c) => estadoDe(ctx, c) === 'vista')
    .reduce((t, c) => t + creditosDe(ctx, c), 0);
}

// Materias que registré y que no cuentan para ningún pénsum ni bolsa.
export function sinAsignar(ctx) {
  return Object.keys(ctx.avance.materias).filter((c) => {
    if (carrerasConMateria(ctx.datos, c).length) return false;
    if (ctx.datos.equivalencias.some((eq) => eq.seCumpleCon.some((op) => op.includes(c)))) return false;
    for (const car of Object.values(ctx.datos.carreras)) {
      if (car.reglas.some((r) => r.tipo === 'bloque' && r.de.includes(c))) return false;
    }
    return !bolsasActivas(ctx, c).length;
  });
}

// Texto legible de un grupo: "(ISIS-1511 o ISIS-2304)"
export function textoGrupo(grupo) {
  const ops = grupo.map((o) => o.c + (o.co ? ' (correquisito)' : ''));
  return ops.length > 1 ? ops.join(' o ') : ops[0];
}
