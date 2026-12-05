// Hojas inferiores: detalle de materia (marcar estado y nota), detalle de bolsa y agregar materia.

import * as L from '../logica.js';
import { esc, abrirHoja, cerrarHoja, aviso, formatoNota, ETIQUETA_ESTADO, ETIQUETA_DISPONIBILIDAD, barra } from '../ui.js';

const CODIGO_VALIDO = /^[A-Z0-9-]{2,20}$/;

// ¿La materia ya cuenta en esta carrera por pénsum, equivalencia o bloque? Entonces no se le asigna bolsa.
function cuentaPorPensum(datos, carrera, codigo) {
  if (L.entradaDe(carrera, codigo)) return true;
  if (datos.equivalencias.some((eq) => eq.seCumpleCon.some((op) => op.includes(codigo)))) return true;
  return carrera.reglas.some((r) => r.tipo === 'bloque' && r.de.includes(codigo));
}

export function selectBolsa(carrera, actual) {
  const opciones = carrera.bolsas
    .map((b) => `<option value="${esc(b.id)}" ${b.id === actual ? 'selected' : ''}>${esc(b.nombre)}</option>`)
    .join('');
  return `
    <label class="campo">
      <span>Cuenta en ${esc(carrera.sigla)} como</span>
      <select name="bolsa-${esc(carrera.id)}">
        <option value="">No cuenta en ${esc(carrera.sigla)}</option>
        ${opciones}
      </select>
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

  // --- Datos básicos ---
  const chips = [`${creditos} créditos`];
  if (cat?.laboratorio) chips.push(`Lab ${cat.laboratorio}`);
  if (carreras.length > 1) chips.push('Cuenta en ambas carreras');
  const ubicacion = carreras
    .map((car) => {
      const e = L.entradaDe(car, codigoClic);
      return `<li><strong>${esc(car.sigla)}</strong> · semestre ${e.semestre} · ${esc(car.areas[e.area])}</li>`;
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

  const bolsas = Object.values(datos.carreras)
    .filter((car) => !cuentaPorPensum(datos, car, codigo))
    .map((car) => selectBolsa(car, registro?.bolsas?.[car.id]))
    .join('');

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

  return `
    ${cabecera(candidatos.join(' / '), nombre)}
    <p class="chips">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}
      <span class="pastilla est-${estado}">${esRequisito && estado === 'vista' ? 'Cumplido' : ETIQUETA_ESTADO[estado]}${
        typeof notaActual === 'number' ? ` · ${notaActual.toFixed(2)}` : ''
      }</span></p>
    ${ubicacion ? `<ul class="ubicacion">${ubicacion}</ul>` : '<p class="ayuda">No está en ningún pénsum: cuenta solo si la asignas a una bolsa.</p>'}
    ${formulario}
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
  const sems = Object.keys(b.porSemestre).join(', ');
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
    <p class="chips"><span class="chip">${b.creditos} créditos</span><span class="chip">Semestre ${esc(sems)}</span></p>
    ${barra(b.creditos, [
      { valor: p.aprobados, clase: 'seg-vista' },
      { valor: p.curso, clase: 'seg-curso' },
    ], 'Progreso de la bolsa')}
    <p class="ayuda">${p.aprobados} de ${b.creditos} créditos aprobados${p.curso ? ` · ${p.curso} en curso` : ''}${
      p.sobrantes ? ` · ${p.sobrantes} créditos de más (no cuentan)` : ''
    }</p>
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
  const bolsas = Object.values(app.datos.carreras)
    .map((car) => selectBolsa(car, preseleccion[car.id]))
    .join('');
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

function aplicarBolsas(app, registro, form, codigo) {
  for (const car of Object.values(app.datos.carreras)) {
    const sel = form.elements[`bolsa-${car.id}`];
    if (!sel || cuentaPorPensum(app.datos, car, codigo)) continue;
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
      aplicarBolsas(app, reg, form, codigo);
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
