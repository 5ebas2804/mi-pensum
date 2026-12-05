// Hojas inferiores: detalle de materia (marcar estado y nota), detalle de bolsa y agregar materia.

import * as L from '../logica.js';
import { esc, abrirHoja, cerrarHoja, aviso, formatoNota, ETIQUETA_ESTADO, ETIQUETA_DISPONIBILIDAD, barra } from '../ui.js';

const CODIGO_VALIDO = /^[A-Z0-9-]{2,20}$/;

// ¿La materia cuenta en esta carrera SOLO por una regla (equivalencia o bloque de física), sin ser
// un cupo del pénsum? Entonces no se le asigna bolsa: ya cuenta por esa regla.
function cuentaPorRegla(datos, carrera, codigo) {
  if (L.entradaDe(carrera, codigo)) return false;
  if (datos.equivalencias.some((eq) => eq.seCumpleCon.some((op) => op.includes(codigo)))) return true;
  return carrera.reglas.some((r) => r.tipo === 'bloque' && r.de.includes(codigo));
}

// entrada = el cupo del pénsum si la materia está en esta carrera: entonces la opción por defecto
// es contarla ahí, y elegir una bolsa la "muda" (p. ej. Pre-Cálculo como Electiva en Ciencias).
export function selectBolsa(carrera, actual, entrada = null) {
  const opciones = carrera.bolsas
    .map((b) => `<option value="${esc(b.id)}" ${b.id === actual ? 'selected' : ''}>${esc(b.nombre)}</option>`)
    .join('');
  const porDefecto = entrada ? `Como materia del pénsum (semestre ${entrada.semestre})` : `No cuenta en ${esc(carrera.sigla)}`;
  return `
    <label class="campo">
      <span>Cuenta en ${esc(carrera.sigla)} como</span>
      <select name="bolsa-${esc(carrera.id)}">
        <option value="">${porDefecto}</option>
        ${opciones}
      </select>
    </label>`;
}

// Atajo "Cuenta como CLE": marca CLE en las carreras donde la materia no es un cupo del pénsum.
// Los créditos de libre elección son los mismos para las dos carreras.
function casillaCLE(datos, carreras, registro) {
  const ids = carreras.filter((car) => car.bolsas.some((b) => b.id === 'CLE')).map((car) => car.id);
  if (!ids.length) return '';
  const marcada = ids.some((id) => registro?.bolsas?.[id] === 'CLE');
  return `<label class="interruptor">
      <input type="checkbox" data-cambio="marcar-cle" data-carreras="${esc(ids.join(','))}" ${marcada ? 'checked' : ''}>
      <span>${ids.length > 1 ? 'Cuenta como CLE (libre elección) en las dos carreras' : `Cuenta como CLE (libre elección) en ${esc(datos.carreras[ids[0]].sigla)}`}</span>
    </label>`;
}

const cabecera = (codigo, nombre) => `
  <header class="hoja-cab">
    <div>
      <p class="codigo">${esc(codigo)}</p>
      <h2>${esc(nombre)}</h2>
    </div>
    <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
  </header>`;

// ===========================================================================
// Hoja de MATERIA
// ===========================================================================

export function abrirMateria(app, codigo) {
  app.hojaActual = () => abrirHoja(htmlMateria(app, codigo));
  app.hojaActual();
}

function htmlMateria(app, codigoClic) {
  const { datos } = app;
  const ctx = app.ctx(false);
  const ctxPlan = app.ctx(app.ui.contarCurso);
  const carreras = L.carrerasConMateria(datos, codigoClic);
  const entrada = carreras.length ? L.entradaDe(carreras[0], codigoClic) : null;
  const candidatos = entrada ? L.codigosDeEntrada(entrada) : [codigoClic];
  // El registro puede estar bajo el código principal o una alternativa (MATE-2210 / MATE-2211)
  const codigo = candidatos.find((c) => app.avance.materias[c]) ?? candidatos[0];
  const registro = app.avance.materias[codigo];
  const cat = datos.catalogo[codigo];
  const estado = L.estadoDe(ctx, codigo);
  const nombre = L.nombreDe(ctx, codigo);
  const creditos = L.creditosDe(ctx, codigo);
  const esRequisito = cat?.tipo === 'requisito';
  // Sin registro propio pero cumplida en todas sus carreras (equivalencia o bloque): homologada
  const homologada = estado === 'pendiente' && carreras.length > 0 && carreras.every((car) => L.cumple(ctx, car, codigoClic));

  // --- Datos básicos ---
  const chips = [`${creditos} créditos`];
  if (cat?.laboratorio) chips.push(`Lab ${cat.laboratorio}`);
  if (carreras.length > 1) chips.push('Cuenta en ambas carreras');
  const ubicacion = carreras
    .map((car) => {
      const e = L.entradaDe(car, codigoClic);
      const mudada = L.bolsaDeEntrada(ctx, car, e);
      const bolsa = mudada && car.bolsas.find((b) => b.id === mudada);
      return `<li><strong>${esc(car.sigla)}</strong> · semestre ${e.semestre} · ${esc(car.areas[e.area])}${
        bolsa ? ` · <b>cuenta como ${esc(bolsa.nombre)}</b>` : ''
      }</li>`;
    })
    .join('');

  // --- Formulario de estado ---
  const notaActual = estado === 'vista' || estado === 'perdida' ? L.ultimaNota(registro) : null;
  const radio = (valor, texto) => `
    <label class="opcion">
      <input type="radio" name="estado" value="${valor}" ${(estado === 'perdida' ? 'vista' : estado) === valor ? 'checked' : ''}>
      <span>${texto}</span>
    </label>`;

  const selectorCodigo =
    candidatos.length > 1
      ? `<label class="campo"><span>Código con el que la viste</span>
           <select name="codigo">${candidatos.map((c) => `<option ${c === codigo ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
         </label>`
      : `<input type="hidden" name="codigo" value="${esc(codigo)}">`;

  const camposPropios = !cat
    ? `<label class="campo"><span>Nombre</span><input name="nombre" required maxlength="80" value="${esc(registro?.nombre ?? '')}"></label>
       <label class="campo"><span>Créditos</span><input name="creditos" type="number" min="0" max="20" step="1" required value="${esc(registro?.creditos ?? '')}"></label>`
    : '';

  const conBolsa = Object.values(datos.carreras).filter((car) => !cuentaPorRegla(datos, car, codigo));
  const fuera = conBolsa.filter((car) => !L.entradaDe(car, codigo));
  const selects = conBolsa.map((car) => selectBolsa(car, registro?.bolsas?.[car.id], L.entradaDe(car, codigo))).join('');
  const cle = fuera.length ? casillaCLE(datos, fuera, registro) : '';
  // En una materia del pénsum, "cuenta como" es la excepción: va plegado salvo que ya lo use
  const bolsas = !conBolsa.length
    ? ''
    : fuera.length
      ? `${cle}${selects}`
      : `<details class="bloque" ${conBolsa.some((car) => registro?.bolsas?.[car.id]) ? 'open' : ''}>
           <summary>¿Cuenta como otra cosa? (Electiva en Ciencias, CLE…)</summary>
           <p class="ayuda">Si la auditoría la pone en una bolsa en vez de su casilla del pénsum. Sigue contando como aprobada para los prerrequisitos.</p>
           ${selects}
         </details>`;

  const campoNota = esRequisito
    ? '<input type="hidden" name="nota" value="">'
    : `<label class="campo campo-nota">
         <span>Nota final (0.00 – 5.00)</span>
         <input name="nota" type="text" inputmode="decimal" placeholder="Sin nota" autocomplete="off" data-al-escribir="nota-escrita" value="${typeof notaActual === 'number' ? notaActual.toFixed(2) : ''}">
       </label>`;

  const formulario = `
    <form class="formulario" data-form="guardar-materia" data-registro="${esc(codigo)}">
      <fieldset class="segmentado">
        <legend>Estado</legend>
        ${radio('pendiente', 'Pendiente')}
        ${radio('curso', 'En curso')}
        ${radio('vista', esRequisito ? 'Cumplido' : 'Vista')}
      </fieldset>
      ${campoNota}
      ${selectorCodigo}
      ${camposPropios}
      ${bolsas}
      <p class="error-form" role="alert"></p>
      <button class="boton primario" type="submit">Guardar</button>
      ${
        esRequisito
          ? ''
          : '<p class="ayuda">¿La perdiste y la repites? Márcala <b>En curso</b> y, al terminar, <b>Vista</b> con la nota nueva: las dos notas quedan en tu historial y en el promedio.</p>'
      }
    </form>`;

  // --- Historial de intentos ---
  const intentos = registro?.intentos ?? [];
  const historial =
    intentos.length > 1 || (intentos.length === 1 && registro.estado === 'curso')
      ? `<section class="bloque">
           <h3>Historial de notas</h3>
           <ol class="intentos">
             ${intentos
               .map(
                 (it, i) => `<li>
                   <span class="${typeof it.nota === 'number' && it.nota < L.NOTA_APROBATORIA ? 'txt-perdida' : ''}">${formatoNota(it.nota)}</span>
                   <button class="boton-texto" data-accion="borrar-intento" data-codigo="${esc(codigo)}" data-i="${i}">Borrar</button>
                 </li>`
               )
               .join('')}
           </ol>
         </section>`
      : '';

  // --- Requisitos por carrera ---
  const requisitos = carreras
    .map((car) => {
      const e = L.entradaDe(car, codigoClic);
      const titulo = `<h3>Requisitos en ${esc(car.sigla)}</h3>`;
      if (L.cumple(ctx, car, e.codigo)) return `<section class="bloque">${titulo}<p class="ok">✓ Ya cuenta como cumplida en ${esc(car.sigla)}.</p></section>`;
      const ev = L.evaluar(ctxPlan, car, e.codigo);
      const grupos = L.requisitosDe(car, e);
      const filas = grupos.length
        ? grupos.map(({ grupo, regla }) => filaGrupo(app, ctxPlan, car, grupo, regla, ev)).join('')
        : '<li class="ok">Sin prerrequisitos.</li>';
      const avisos = ev.avisos.map((a) => `<li class="aviso-regla">⚠ ${esc(a)}</li>`).join('');
      return `<section class="bloque">
        ${titulo}
        <p><span class="pastilla disp-${ev.estado}">${ETIQUETA_DISPONIBILIDAD[ev.estado]}</span>
           ${app.ui.contarCurso && grupos.length ? '<small>contando lo que estás viendo como aprobado</small>' : ''}</p>
        <ul class="requisitos">${filas}${avisos}</ul>
      </section>`;
    })
    .join('');

  const notas = [cat?.nota, ...carreras.map((car) => L.entradaDe(car, codigoClic)?.nota)].filter(Boolean);

  // "La cumplí con…": equivalencias de esta materia (CCOM-1000 ↔ ESCR-1101 + ESCR-1102)
  const equivalentes = estado === 'vista'
    ? ''
    : datos.equivalencias
        .filter((eq) => eq.materia === codigo && eq.detalle)
        .flatMap((eq) => eq.seCumpleCon.map((op, i) => ({ eq, op, i })))
        .map(({ eq, op, i }) => {
          const cumplida = op.every((c) => L.estadoDe(ctx, c) === 'vista');
          return `<li>${
            cumplida
              ? `<p class="ok">✓ Cumplida con ${esc(op.join(' + '))}.</p>`
              : `<button class="boton" data-accion="abrir-equivalencia" data-materia-eq="${esc(eq.materia)}" data-opcion="${i}">La cumplí con ${esc(op.join(' + '))}</button>`
          }</li>`;
        })
        .join('');

  return `
    ${cabecera(candidatos.join(' / '), nombre)}
    <p class="chips">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}
      <span class="pastilla est-${homologada ? 'vista' : estado}">${homologada ? 'Homologada' : esRequisito && estado === 'vista' ? 'Cumplido' : ETIQUETA_ESTADO[estado]}${
        typeof notaActual === 'number' ? ` · ${notaActual.toFixed(2)}` : ''
      }</span></p>
    ${ubicacion ? `<ul class="ubicacion">${ubicacion}</ul>` : '<p class="ayuda">No está en ningún pénsum: cuenta solo si la asignas a una bolsa.</p>'}
    ${formulario}
    ${equivalentes ? `<section class="bloque"><h3>¿La cumpliste de otra forma?</h3><ul class="lista-limpia">${equivalentes}</ul></section>` : ''}
    ${historial}
    ${requisitos}
    ${notas.length ? `<section class="bloque"><h3>Notas</h3>${notas.map((n) => `<p class="ayuda">${esc(n)}</p>`).join('')}</section>` : ''}
  `;
}

function filaGrupo(app, ctx, car, grupo, regla, ev) {
  const origen = regla ? `<small class="origen">Regla: ${esc(regla.nombre ?? regla.id)}</small>` : '';
  const token = grupo.find((o) => o.c.startsWith('@'));
  if (token) {
    const r = car.reglas.find((x) => x.id === token.c.slice(1));
    const falta = ev.faltan.find((f) => f.grupo === grupo);
    if (r?.bloquea === false) return `<li class="aviso-regla">⚠ ${esc(r.nombre ?? r.id)} (por verificar)</li>`;
    const detalle = falta?.detalle?.length
      ? `<small>Faltan ${falta.detalle.length}: ${esc(falta.detalle.slice(0, 8).join(', '))}${falta.detalle.length > 8 ? '…' : ''}</small>`
      : '';
    return `<li class="${falta ? 'falta' : 'ok'}">${falta ? '✗' : '✓'} ${esc(r?.nombre ?? token.c)} ${detalle}</li>`;
  }

  const ok = grupo.some((o) => L.cumple(ctx, car, o.c));
  const co = ev.correquisitos.find((c) => c.grupo === grupo);
  const viendo = !ok && grupo.some((o) => L.enCurso(ctx, car, o.c));
  const clase = ok ? 'ok' : co || viendo ? 'co' : 'falta';
  const icono = ok ? '✓' : co || viendo ? '↔' : '✗';
  const opciones = grupo
    .map((o) => {
      const tag = o.c in app.datos.catalogo ? 'button' : 'span';
      const attrs = tag === 'button' ? ` class="enlace" type="button" data-materia="${esc(o.c)}"` : ' class="externo"';
      return `<${tag}${attrs}>${esc(o.c)} <span class="nombre-req">${esc(L.nombreDe(ctx, o.c))}</span></${tag}>`;
    })
    .join(' <em>o</em> ');
  const nota = grupo.every((o) => o.co)
    ? `<small>${co ? 'Correquisito: inscríbela al mismo tiempo' : viendo ? 'Correquisito: la estás viendo' : 'Correquisito'}</small>`
    : '';
  return `<li class="${clase}"><span class="icono">${icono}</span><div>${opciones} ${nota} ${origen}</div></li>`;
}

// ===========================================================================
// Hoja de BOLSA (CBU, CLE, electivas…)
// ===========================================================================

export function abrirBolsa(app, carreraId, bolsaId) {
  app.hojaActual = () => abrirHoja(htmlBolsa(app, carreraId, bolsaId));
  app.hojaActual();
}

function htmlBolsa(app, carreraId, bolsaId) {
  const car = app.datos.carreras[carreraId];
  const ctx = app.ctx(false);
  const p = L.progreso(ctx, car).bolsas.find((x) => x.bolsa.id === bolsaId);
  const b = p.bolsa;
  const req = p.requeridos;
  const sems = Object.keys(b.porSemestre).join(', ');
  const mudadas = p.mudadas.length
    ? `<p class="ayuda">Exige ${req} créditos: los ${b.creditos} de la bolsa + los de ${esc(p.mudadas.join(', '))}, que en ${esc(car.sigla)} cuenta aquí y no en su casilla del pénsum.</p>`
    : '';
  const v = b.id === 'CLE' ? L.verificadorCLE(ctx) : null;
  const verificador = v
    ? `<p class="${v.completo ? 'ok' : 'ayuda'}">${v.completo ? '✓ ' : ''}Libre elección (las dos carreras): ${v.aprobados} de ${v.requeridos} créditos${v.curso ? ` · ${v.curso} en curso` : ''}. Revísalo en Avance.</p>`
    : '';
  const lista = p.asignadas.length
    ? p.asignadas
        .map((c) => {
          const e = L.estadoDe(ctx, c);
          const nota = L.ultimaNota(app.avance.materias[c]);
          return `<li><button class="fila-materia" data-materia="${esc(c)}">
            <span><b>${esc(c)}</b> ${esc(L.nombreDe(ctx, c))}</span>
            <span class="pastilla est-${e}">${L.creditosDe(ctx, c)} cr · ${typeof nota === 'number' && e !== 'curso' ? nota.toFixed(2) : ETIQUETA_ESTADO[e]}</span>
          </button></li>`;
        })
        .join('')
    : '<li class="ayuda">Todavía no has asignado materias a esta bolsa.</li>';

  return `
    ${cabecera(`${car.sigla} · ${b.id}`, b.nombre)}
    <p class="chips"><span class="chip">${req} créditos</span><span class="chip">Semestre ${esc(sems)}</span></p>
    ${barra(req, [
      { valor: p.aprobados, clase: 'seg-vista' },
      { valor: p.curso, clase: 'seg-curso' },
    ], 'Progreso de la bolsa')}
    <p class="ayuda">${p.aprobados} de ${req} créditos aprobados${p.curso ? ` · ${p.curso} en curso` : ''}${
      p.sobrantes ? ` · ${p.sobrantes} créditos de más (no cuentan en ${esc(car.sigla)})` : ''
    }</p>
    ${mudadas}
    ${verificador}
    ${b.nota ? `<p class="ayuda">${esc(b.nota)}</p>` : ''}
    <section class="bloque">
      <h3>Materias asignadas</h3>
      <ul class="lista-limpia">${lista}</ul>
    </section>
    <button class="boton primario" data-accion="nueva-materia" data-carrera="${esc(carreraId)}" data-bolsa-id="${esc(bolsaId)}">Agregar materia a esta bolsa</button>
  `;
}

// ===========================================================================
// Hoja para AGREGAR una materia que no está en el pénsum (CBU, electivas, ESCR…)
// ===========================================================================

export function abrirNuevaMateria(app, preseleccion = {}) {
  app.hojaActual = null; // es un formulario: no se redibuja mientras escribo
  const carreras = Object.values(app.datos.carreras);
  const bolsas = casillaCLE(app.datos, carreras, { bolsas: preseleccion }) + carreras.map((car) => selectBolsa(car, preseleccion[car.id])).join('');
  abrirHoja(`
    ${cabecera('Nueva materia', 'Agregar materia')}
    <p class="ayuda">Para materias que no están en el pénsum: CBU, electivas, libre elección, cursos antiguos (por ejemplo ESCR-1101)…</p>
    <form class="formulario" data-form="crear-materia">
      <label class="campo"><span>Código</span>
        <input name="codigo" required maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="Ej. LITE-1234" data-al-escribir="buscar-codigo">
      </label>
      <p class="ayuda" id="pista-codigo"></p>
      <label class="campo"><span>Nombre</span><input name="nombre" required maxlength="80"></label>
      <label class="campo"><span>Créditos</span><input name="creditos" type="number" min="0" max="20" step="1" required></label>
      <fieldset class="segmentado">
        <legend>Estado</legend>
        <label class="opcion"><input type="radio" name="estado" value="curso" checked><span>En curso</span></label>
        <label class="opcion"><input type="radio" name="estado" value="vista"><span>Vista</span></label>
      </fieldset>
      <label class="campo campo-nota"><span>Nota final (si ya la viste)</span>
        <input name="nota" type="text" inputmode="decimal" placeholder="Sin nota" autocomplete="off" data-al-escribir="nota-escrita">
      </label>
      ${bolsas}
      <p class="error-form" role="alert"></p>
      <button class="boton primario" type="submit">Agregar</button>
    </form>
  `);
}

// ===========================================================================
// Hoja "La cumplí con…" (equivalencias: ESCR-1101 + ESCR-1102 en vez de CCOM-1000)
// ===========================================================================

function abrirEquivalencia(app, materia, opcion) {
  app.hojaActual = null; // es un formulario: no se redibuja mientras escribo
  const eq = app.datos.equivalencias.find((e) => e.materia === materia);
  const op = eq.seCumpleCon[opcion];
  const campos = op
    .map((c) => {
      const d = eq.detalle[c];
      const actual = L.ultimaNota(app.avance.materias[c]);
      return `<label class="campo campo-nota">
        <span>${esc(c)} · ${esc(d.nombre)} · ${d.creditos} cr — nota final</span>
        <input name="nota-${esc(c)}" type="text" inputmode="decimal" placeholder="Sin nota" autocomplete="off" value="${typeof actual === 'number' ? actual.toFixed(2) : ''}">
      </label>`;
    })
    .join('');
  abrirHoja(`
    ${cabecera(materia, `La cumplí con ${op.join(' + ')}`)}
    <p class="ayuda">${esc(eq.nota ?? '')}</p>
    <form class="formulario" data-form="guardar-equivalencia" data-materia="${esc(materia)}" data-opcion="${opcion}">
      ${campos}
      <p class="ayuda">Se guardan como vistas (con sus créditos reales, para el promedio) y ${esc(materia)} queda cumplida en las dos carreras.</p>
      <p class="error-form" role="alert"></p>
      <button class="boton primario" type="submit">Guardar</button>
    </form>
  `);
}

// ===========================================================================
// Acciones
// ===========================================================================

// "4,5" o "4.5" → 4.5 ; "" → null ; inválida → NaN
function leerNota(texto) {
  const t = String(texto ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 5 ? Math.round(n * 100) / 100 : NaN;
}

// Los errores se muestran DENTRO de la hoja: el <dialog> modal tapa el aviso de la página.
function errorEnHoja(form, texto) {
  const p = form.querySelector('.error-form');
  p.textContent = texto;
  p.scrollIntoView({ block: 'nearest' });
}

// permitirPensum: solo la hoja de la materia puede "mudar" una materia del pénsum a una bolsa;
// al agregar desde "Nueva materia" una del pénsum sigue contando en su casilla.
function aplicarBolsas(app, registro, form, codigo, permitirPensum = false) {
  for (const car of Object.values(app.datos.carreras)) {
    const sel = form.elements[`bolsa-${car.id}`];
    if (!sel || cuentaPorRegla(app.datos, car, codigo)) continue;
    if (!permitirPensum && L.entradaDe(car, codigo)) continue;
    registro.bolsas ??= {};
    if (sel.value) registro.bolsas[car.id] = sel.value;
    else delete registro.bolsas[car.id];
  }
  if (registro.bolsas && !Object.keys(registro.bolsas).length) delete registro.bolsas;
}

export const acciones = {
  'cerrar-hoja': () => cerrarHoja(),

  // Si escribo una nota, seguro la materia ya está vista
  'nota-escrita': (app, input) => {
    const vista = input.form.querySelector('input[name="estado"][value="vista"]');
    if (input.value.trim() && vista) vista.checked = true;
  },

  'guardar-materia': (app, form) => {
    const datos = new FormData(form);
    const original = form.dataset.registro;
    const codigo = datos.get('codigo');
    const estado = datos.get('estado');
    const nota = leerNota(datos.get('nota'));
    if (Number.isNaN(nota)) return errorEnHoja(form, 'La nota debe estar entre 0.00 y 5.00.');

    const previo = app.avance.materias[original];
    if (estado === 'pendiente') {
      const conNotas = previo?.intentos.filter((i) => typeof i.nota === 'number').length ?? 0;
      const evals = previo?.evaluaciones?.length ?? 0;
      const partes = [conNotas && `${conNotas} nota${conNotas > 1 ? 's' : ''} final${conNotas > 1 ? 'es' : ''}`, evals && `${evals} evaluación${evals > 1 ? 'es' : ''}`].filter(Boolean);
      if (partes.length && !confirm(`Se borrará también: ${partes.join(' y ')}. ¿Seguro?`)) return;
    }

    const esPropia = !(codigo in app.datos.catalogo);
    const nombre = datos.get('nombre')?.trim();
    const creditos = Number(datos.get('creditos'));
    if (esPropia && estado !== 'pendiente' && (!nombre || !Number.isInteger(creditos))) return errorEnHoja(form, 'Falta el nombre o los créditos.');

    app.cambiar((av) => {
      // La regla de transición vive en logica.js (y está probada en tests/)
      const reg = L.aplicarEstado(av.materias[original], estado, nota);
      delete av.materias[original];
      if (!reg) return;
      if (esPropia) Object.assign(reg, { nombre, creditos });
      aplicarBolsas(app, reg, form, codigo, true);
      av.materias[codigo] = reg;
    });
    cerrarHoja();
    aviso(estado === 'pendiente' ? `${codigo} marcada como pendiente` : `${codigo} guardada`);
  },

  'borrar-intento': (app, el) => {
    const { codigo } = el.dataset;
    const i = Number(el.dataset.i);
    if (!confirm('¿Borrar este intento del historial?')) return;
    app.cambiar((av) => {
      const reg = av.materias[codigo];
      reg.intentos.splice(i, 1);
      if (reg.estado === 'vista' && !reg.intentos.length) delete av.materias[codigo];
    });
  },

  // Atajo CLE: pone (o quita) "CLE" en los selectores de las carreras donde aplica
  'marcar-cle': (app, input) => {
    for (const id of input.dataset.carreras.split(',')) {
      const sel = input.form.elements[`bolsa-${id}`];
      if (!sel) continue;
      if (input.checked) sel.value = 'CLE';
      else if (sel.value === 'CLE') sel.value = '';
    }
  },

  'abrir-equivalencia': (app, el) => abrirEquivalencia(app, el.dataset.materiaEq, Number(el.dataset.opcion)),

  'guardar-equivalencia': (app, form) => {
    const eq = app.datos.equivalencias.find((e) => e.materia === form.dataset.materia);
    const op = eq.seCumpleCon[Number(form.dataset.opcion)];
    const filas = [];
    for (const c of op) {
      const nota = leerNota(form.elements[`nota-${c}`].value);
      if (Number.isNaN(nota)) return errorEnHoja(form, `Sin guardar: la nota de ${c} debe estar entre 0.00 y 5.00.`);
      if (typeof nota === 'number' && nota < L.NOTA_APROBATORIA)
        return errorEnHoja(form, `Sin guardar: con ${nota.toFixed(2)} ${c} quedó perdida y no cumple la equivalencia.`);
      filas.push({ c, nota });
    }
    app.cambiar((av) => {
      for (const { c, nota } of filas) {
        const reg = L.aplicarEstado(av.materias[c], 'vista', nota);
        const d = eq.detalle[c];
        if (!(c in app.datos.catalogo)) Object.assign(reg, { nombre: reg.nombre ?? d.nombre, creditos: reg.creditos ?? d.creditos });
        av.materias[c] = reg;
      }
    });
    abrirMateria(app, eq.materia);
    aviso(`${eq.materia} cumplida con ${op.join(' + ')}`);
  },

  'nueva-materia': (app, el) => {
    const pre = el.dataset.carrera ? { [el.dataset.carrera]: el.dataset.bolsaId } : {};
    abrirNuevaMateria(app, pre);
  },

  // Mientras escribo el código: si ya existe en el catálogo, relleno nombre y créditos
  'buscar-codigo': (app, input) => {
    const form = input.form;
    const codigo = input.value.trim().toUpperCase();
    const cat = app.datos.catalogo[codigo];
    const pista = form.querySelector('#pista-codigo');
    form.elements.nombre.readOnly = form.elements.creditos.readOnly = !!cat;
    if (cat) {
      form.elements.nombre.value = cat.nombre;
      form.elements.creditos.value = cat.creditos;
    }
    const enPensum = L.carrerasConMateria(app.datos, codigo).map((c) => c.sigla);
    pista.textContent = app.avance.materias[codigo]
      ? 'Ya la tienes registrada: al guardar se abrirá para editarla.'
      : enPensum.length
        ? `Está en el pénsum de ${enPensum.join(' y ')}: cuenta ahí automáticamente.`
        : cat
          ? 'Está en el catálogo.'
          : '';
  },

  'crear-materia': (app, form) => {
    const datos = new FormData(form);
    const codigo = String(datos.get('codigo')).trim().toUpperCase().replace(/\s+/g, '-');
    if (!CODIGO_VALIDO.test(codigo)) return errorEnHoja(form, 'Código inválido: usa letras, números y guion.');
    if (app.avance.materias[codigo]) return abrirMateria(app, codigo);

    const estado = datos.get('estado');
    const nota = leerNota(datos.get('nota'));
    if (Number.isNaN(nota)) return errorEnHoja(form, 'La nota debe estar entre 0.00 y 5.00.');
    const creditos = Number(datos.get('creditos'));
    if (!Number.isInteger(creditos) || creditos < 0 || creditos > 20) return errorEnHoja(form, 'Créditos inválidos (0 a 20).');

    const reg = { estado, intentos: estado === 'vista' ? [{ nota }] : [] };
    if (!(codigo in app.datos.catalogo)) Object.assign(reg, { nombre: String(datos.get('nombre')).trim(), creditos });
    aplicarBolsas(app, reg, form, codigo);
    app.cambiar((av) => {
      av.materias[codigo] = reg;
    });
    cerrarHoja();
    aviso(`${codigo} agregada`);
  },
};
