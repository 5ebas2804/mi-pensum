// Vista PLAN: mis próximos semestres con sus materias, créditos y avisos de requisitos.
// La lógica (simular cada periodo y revisar) está en js/plan.js; aquí solo se dibuja.

import * as L from '../logica.js';
import * as P from '../plan.js';
import { esc, abrirHoja, cerrarHoja, aviso, barra } from '../ui.js';
import { selectBolsa, abrirNuevaMateria } from './hojas.js';
import { nuevoId } from '../notas.js';

let filtro = ''; // búsqueda en la hoja "Agregar materia" (se conserva al redibujarla)

function buscarItem(plan, id) {
  for (const [k, periodo] of plan.periodos.entries()) {
    const item = periodo.items.find((i) => i.id === id);
    if (item) return { k, periodo, item };
  }
  return null;
}

const buscarPeriodo = (plan, id) => plan.periodos.find((p) => p.id === id);

function nombreItem(app, item) {
  return item.cupo ? item.nombre || 'Cupo' : L.nombreDe(app.ctx(false), item.codigo);
}

// "CBU en IELC y CLE en ISIS" → lista corta de dónde cuenta un cupo
function dondeCuenta(app, item) {
  // Un cupo de una carrera que ya no está en mi programa se conserva (por si vuelvo), y lo digo
  const partes = Object.entries(item.bolsas ?? {}).map(([car, b]) => {
    if (app.datos.carreras[car]) return `${b} ${app.datos.carreras[car].sigla}`;
    return `${b} ${app.indice?.find((x) => x.id === car)?.sigla ?? car} (fuera de tu programa)`;
  });
  return partes.length ? `Cuenta como ${partes.join(' · ')}` : 'No cuenta en ninguna carrera';
}

const cr = (n) => `${n} crédito${n === 1 ? '' : 's'}`;
const sinTildes = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ===========================================================================
// Vista principal
// ===========================================================================

function htmlAvisos(avisos) {
  if (!avisos.length) return '';
  return `<span class="avisos-item">${avisos
    .map((a) => `<span class="${a.nivel === 'error' ? 'falta' : 'pista'}">${a.nivel === 'error' ? '⚠' : 'ⓘ'} ${esc(a.texto)}</span>`)
    .join('')}</span>`;
}

function tarjetaItem(app, x) {
  const { item, creditos, avisos } = x;
  const errores = avisos.some((a) => a.nivel === 'error');
  return `<li>
    <button class="item-plan${item.cupo ? ' es-cupo' : ''}${errores ? ' con-error' : ''}" data-accion="item-plan" data-item="${esc(item.id)}"
      aria-label="${esc(`${item.cupo ? 'Cupo' : item.codigo} ${nombreItem(app, item)}, ${cr(creditos)}${errores ? ', con avisos' : ''}`)}">
      <span class="t-fila"><span class="t-codigo">${item.cupo ? 'CUPO' : esc(item.codigo)}</span><span class="t-cr">${creditos}</span></span>
      <span class="t-nombre">${esc(nombreItem(app, item))}</span>
      ${item.cupo ? `<span class="t-pie">${esc(dondeCuenta(app, item))}</span>` : ''}
      ${htmlAvisos(avisos)}
    </button>
  </li>`;
}

function tarjetaPeriodo(app, x) {
  const p = x.periodo;
  const limite = app.avance.plan.limite;
  return `
    <section class="periodo${p.intersemestral ? ' intersemestral' : ''}">
      <header class="periodo-cab">
        <h2>${esc(p.nombre)}${p.intersemestral ? ' <small>intersemestral</small>' : ''}</h2>
        <span class="pastilla${x.cargaAlta ? ' est-perdida' : ''}">${x.creditos} cr</span>
        <button class="boton-icono" data-accion="opciones-periodo" data-periodo="${esc(p.id)}" aria-label="Opciones de ${esc(p.nombre)}">⋯</button>
      </header>
      ${x.cargaAlta ? `<p class="falta aviso-carga">⚠ Carga alta: ${x.creditos} créditos (tu límite es ${limite}).</p>` : ''}
      ${
        x.items.length
          ? `<ul class="lista-limpia items-plan">${x.items.map((it) => tarjetaItem(app, it)).join('')}</ul>`
          : '<p class="ayuda">Sin materias todavía.</p>'
      }
      <div class="botones">
        <button class="boton" data-accion="agregar-materia-plan" data-periodo="${esc(p.id)}">+ Materia</button>
        <button class="boton" data-accion="agregar-cupo" data-periodo="${esc(p.id)}">+ Cupo (CBU, electiva, CLE…)</button>
      </div>
    </section>`;
}

function htmlResumen(app, res) {
  const ctx = app.ctx(false);
  return res
    .map((r) => {
      const sinUbicar = r.sinUbicar.length
        ? `<details class="sin-ubicar"><summary><b>${r.sinUbicar.length}</b> materia${r.sinUbicar.length > 1 ? 's' : ''} del pénsum sin ubicar</summary>
             <ul>${r.sinUbicar.map((c) => `<li><b>${esc(c)}</b> ${esc(L.nombreDe(ctx, c))}</li>`).join('')}</ul>
           </details>`
        : '<p class="ok">Todo el pénsum de materias está ubicado ✓</p>';
      return `
        <div class="resumen-plan">
          <p class="t-fila"><b>${esc(r.carrera.sigla)}</b><span>${r.conPlan} de ${r.total} cr</span></p>
          ${barra(r.total, [
            { valor: r.aprobados, clase: 'seg-vista' },
            { valor: r.curso, clase: 'seg-curso' },
            { valor: r.planeados, clase: 'seg-plan' },
          ], `${esc(r.carrera.sigla)}: ${r.conPlan} de ${r.total} créditos con el plan`)}
          <p class="ayuda">${r.aprobados} aprobados · ${r.curso} en curso · ${r.planeados} planeados</p>
          ${sinUbicar}
        </div>`;
    })
    .join('');
}

function htmlBolsas(res) {
  return res
    .map((r) => {
      const filas = r.bolsas
        .map((b) => {
          const llevo = b.aprobados + b.curso + b.planeados;
          const faltan = Math.max(0, b.requeridos - llevo);
          const estado = b.completaHoy
            ? '<span class="pastilla est-vista">Completa ✓</span>'
            : b.completaConPlan
              ? '<span class="pastilla est-curso">Completa con el plan</span>'
              : `<span class="pastilla est-perdida">Faltan ${faltan} cr</span>`;
          const partes = [
            b.aprobados && `${b.aprobados} aprobados`,
            b.curso && `${b.curso} en curso`,
            b.planeados && `${b.planeados} planeados`,
          ].filter(Boolean);
          const contenido = [
            ...b.materias.map((m) => `${m.codigo} ${m.nombre} · ${m.creditos} cr${m.estado === 'curso' ? ' (en curso)' : m.estado === 'vista' ? '' : ` (${m.estado})`}`),
            ...b.cupos.map((c) => `${c.periodo}: ${c.nombre} · ${c.creditos} cr (planeado)`),
          ];
          return `<li class="fila-bolsa-plan">
            <span><b>${esc(b.bolsa.nombre)}</b>
              <small>${partes.length ? partes.join(' · ') : 'Nada todavía'} — exige ${b.requeridos} cr</small>
              ${contenido.length ? `<span class="contenido-bolsa">${contenido.map((t) => `<span>${esc(t)}</span>`).join('')}</span>` : ''}</span>
            ${estado}
          </li>`;
        })
        .join('');
      return `<h3>${esc(r.carrera.sigla)}</h3><ul class="lista-limpia">${filas}</ul>`;
    })
    .join('');
}

export function render(app) {
  const plan = app.avance.plan;
  if (!plan) {
    return `
      <section class="tarjeta-info vacio">
        <h2>Planea tus próximos semestres</h2>
        <p>Arma semestre por semestre qué vas a ver. La app suma los créditos y te avisa si te falta un
           prerrequisito, si un correquisito quedó en otro semestre o si un semestre pasa de ${P.LIMITE_POR_DEFECTO} créditos.</p>
        <button class="boton primario" data-accion="empezar-plan">Empezar con ${esc(P.periodoSiguiente())}</button>
      </section>`;
  }

  const rev = P.revisarPlan(app.datos, app.avance);
  const res = P.resumenPlan(app.datos, app.avance);
  const errores = rev.periodos.reduce((t, p) => t + p.errores, 0);
  const cargas = rev.periodos.filter((p) => p.cargaAlta).length;

  return `
    <section class="tarjeta-info destacado">
      <h2>Si cumples el plan</h2>
      ${htmlResumen(app, res)}
      <ul class="leyenda" aria-label="Leyenda">
        <li class="est-vista">Aprobado</li><li class="est-curso">En curso</li><li class="es-plan">Planeado</li>
      </ul>
      <p class="ayuda">Supongo que apruebas lo que estás viendo ahora y todo lo planeado.</p>
      ${
        errores || cargas
          ? `<p class="falta">⚠ ${[errores && `${errores} aviso${errores > 1 ? 's' : ''} de requisitos`, cargas && `${cargas} semestre${cargas > 1 ? 's' : ''} con carga alta`].filter(Boolean).join(' y ')}.</p>`
          : rev.periodos.some((p) => p.items.length)
            ? '<p class="ok">Sin problemas de requisitos ✓</p>'
            : ''
      }
      <label class="campo campo-limite"><span>Avisarme si un semestre pasa de (créditos)</span>
        <input type="number" inputmode="numeric" min="1" max="40" name="limite" value="${plan.limite}" data-cambio="limite-plan">
      </label>
    </section>

    ${rev.periodos.map((x) => tarjetaPeriodo(app, x)).join('')}
    <button class="boton ancho" data-accion="nuevo-semestre">+ Agregar semestre ${esc(P.nombreParaNuevo(plan))}</button>

    <section class="seccion">
      <h2>Bolsas: CBU, electivas, CLE</h2>
      <p class="ayuda">Créditos que exige cada bolsa para grado y cuántos llevas. Agrega cupos a un semestre con "+ Cupo".</p>
      ${htmlBolsas(res)}
    </section>

    <button class="boton-texto peligro" data-accion="borrar-plan">Borrar todo el plan</button>
  `;
}

// ===========================================================================
// Hoja: elegir una materia para un periodo
// ===========================================================================

function htmlCandidatas(app, k, periodoId) {
  const q = sinTildes(filtro.trim());
  const cands = P.candidatas(app.datos, app.avance, k).filter(
    (c) => !q || sinTildes(`${c.codigos.join(' ')} ${c.nombre} ${c.opciones.map((o) => `${o.codigos.join(' ')} ${o.nombre}`).join(' ')}`).includes(q)
  );
  if (!cands.length) return `<p class="ayuda">${q ? 'Nada coincide con la búsqueda.' : 'Ya ubicaste todas las materias de los dos pénsums.'}</p>`;

  // Una fila por cada forma de llenar la casilla: MATE-2301, MATE-2303; CCOM-1000, ESCR-1101 + ESCR-1102
  const fila = (c) =>
    c.opciones
      .map((o) => {
        const otros = c.codigos.filter((x) => !o.codigos.includes(x));
        const nota = o.enVezDe ? `En vez de ${o.enVezDe}` : otros.length ? `Sirve esta o ${otros.join(' o ')}` : '';
        return `
    <li><button class="fila-materia" data-accion="elegir-cand" data-periodo="${esc(periodoId)}" data-codigos="${esc(o.codigos.join(','))}">
      <span><b>${esc(o.codigos.join(' + '))}</b> ${esc(o.nombre)}
        <small>Semestre ${c.semestre} del pénsum · ${esc(c.carreras.join(' + '))}${nota ? ` · ${esc(nota)}` : ''}</small></span>
      <span class="t-cr">${o.creditos}</span>
    </button></li>`;
      })
      .join('');
  const grupo = (estado) => cands.filter((c) => c.estado === estado).map(fila).join('');
  const disp = grupo('disponible');
  const co = grupo('correquisito');
  const bloq = grupo('bloqueada');
  return `
    ${disp ? `<h3>Puedes verla en este periodo</h3><ul class="lista-limpia">${disp}</ul>` : ''}
    ${co ? `<h3>Con correquisito <small>agrégalo también en este periodo</small></h3><ul class="lista-limpia">${co}</ul>` : ''}
    ${
      bloq
        ? `<details class="bloque" ${q ? 'open' : ''}><summary><h3>Te falta algo antes <small>${cands.filter((c) => c.estado === 'bloqueada').length}</small></h3></summary>
             <ul class="lista-limpia">${bloq}</ul></details>`
        : ''
    }`;
}

function textoCreditos(app, periodo) {
  const n = periodo.items.reduce((t, it) => t + P.creditosItem(app.datos, app.avance, it), 0);
  return `${cr(n)} en este periodo`;
}

function abrirElegir(app, periodoId) {
  filtro = '';
  app.hojaActual = () => {
    const plan = app.avance.plan;
    const k = plan?.periodos.findIndex((p) => p.id === periodoId) ?? -1;
    if (k < 0) return cerrarHoja();
    const p = plan.periodos[k];
    abrirHoja(`
      <div class="hoja-fija">
        <header class="hoja-cab">
          <div><p class="codigo" id="cr-periodo">${textoCreditos(app, p)}</p><h2>Agregar a ${esc(p.nombre)}</h2></div>
          <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
        </header>
        <label class="campo"><span>Buscar</span>
          <input name="buscar" type="search" value="${esc(filtro)}" placeholder="Código o nombre" autocomplete="off"
                 data-al-escribir="filtrar-cands" data-periodo="${esc(periodoId)}">
        </label>
        <p class="ok hecho" id="hecho-cands" role="status"></p>
      </div>
      <div id="lista-cands">${htmlCandidatas(app, k, periodoId)}</div>
    `);
  };
  app.hojaActual();
}

// ===========================================================================
// Hoja: una materia o cupo del plan
// ===========================================================================

function selectPeriodos(plan, actualId, itemId) {
  return `<label class="campo"><span>Mover a</span>
    <select data-cambio="mover-item" data-item="${esc(itemId)}">
      ${plan.periodos.map((p) => `<option value="${esc(p.id)}" ${p.id === actualId ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}
    </select></label>`;
}

// Materias que se pueden ver con otro código o con otros cursos: escojo cuál voy a ver
function selectCurso(app, item) {
  const o = L.opcionesDeCodigo(app.datos, item.codigo);
  if (!o || o.opciones.length < 2) return '';
  const ctx = app.ctx(false);
  const texto = (op) =>
    op.codigos.length > 1
      ? `${op.codigos.join(' + ')} (${op.codigos.map((c) => L.creditosDe(ctx, c)).join(' + ')} cr)`
      : `${op.codigos[0]} · ${L.nombreDe(ctx, op.codigos[0])}`;
  return `<label class="campo"><span>¿Cuál curso vas a ver?</span>
    <select data-cambio="cambiar-curso-plan" data-item="${esc(item.id)}">
      ${o.opciones.map((op) => `<option value="${esc(op.codigos.join(','))}" ${op === o.actual ? 'selected' : ''}>${esc(texto(op))}</option>`).join('')}
    </select></label>`;
}

function camposCupo(app, item) {
  return `
    <label class="campo"><span>Nombre (opcional: el curso que piensas ver)</span>
      <input name="nombre" maxlength="60" value="${esc(item.nombre ?? '')}" autocomplete="off"></label>
    <label class="campo campo-limite"><span>Créditos</span>
      <input name="creditos" type="number" inputmode="numeric" min="0" max="20" value="${item.creditos}"></label>
    ${Object.values(app.datos.carreras).map((car) => selectBolsa(car, item.bolsas?.[car.id])).join('')}
    <p class="error-form" role="alert"></p>`;
}

function abrirItem(app, itemId) {
  app.hojaActual = () => {
    const plan = app.avance.plan;
    const f = plan && buscarItem(plan, itemId);
    if (!f) return cerrarHoja();
    const { periodo, item } = f;
    const rev = P.revisarPlan(app.datos, app.avance).periodos[f.k].items.find((x) => x.item.id === itemId);
    const cuerpo = item.cupo
      ? `<form class="formulario" data-cambio="editar-cupo" data-form="editar-cupo" data-item="${esc(item.id)}">${camposCupo(app, item)}
           <p class="ayuda">Se guarda solo al salir de cada campo.</p></form>`
      : `${
          rev.avisos.length
            ? `<ul class="avisos-hoja">${rev.avisos.map((a) => `<li class="${a.nivel === 'error' ? 'falta' : 'pista'}">${a.nivel === 'error' ? '⚠' : 'ⓘ'} ${esc(a.texto)}</li>`).join('')}</ul>`
            : '<p class="ok">Cumple los requisitos en este periodo ✓</p>'
        }
         <button class="boton-texto" data-materia="${esc(item.codigo)}">Ver requisitos y estado de la materia</button>`;
    const estadoReal = item.cupo ? 'pendiente' : L.estadoDe(app.ctx(false), item.codigo);
    const puedeEmpezar = estadoReal === 'pendiente' || estadoReal === 'perdida';
    abrirHoja(`
      <header class="hoja-cab">
        <div><p class="codigo">${item.cupo ? 'Cupo' : esc(item.codigo)} · ${cr(rev.creditos)} · ${esc(periodo.nombre)}</p>
          <h2>${esc(nombreItem(app, item))}</h2></div>
        <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
      </header>
      ${cuerpo}
      ${item.cupo ? '' : selectCurso(app, item)}
      ${selectPeriodos(plan, periodo.id, item.id)}
      ${puedeEmpezar ? `<button class="boton primario ancho" data-accion="pasar-a-curso" data-item="${esc(item.id)}">Ya la estoy viendo: pasar a En curso</button>` : ''}
      <button class="boton-texto peligro" data-accion="quitar-item" data-item="${esc(item.id)}">Quitar del plan</button>
    `);
  };
  app.hojaActual();
}

// ===========================================================================
// Hoja: cupo nuevo
// ===========================================================================

// Tipos de cupo: las bolsas de las dos carreras, juntando las que se llaman igual (CBU, CLE)
function tiposDeCupo(app) {
  const tipos = new Map();
  for (const car of Object.values(app.datos.carreras)) {
    for (const b of car.bolsas) {
      const t = tipos.get(b.id) ?? { id: b.id, nombre: b.nombre, carreras: [] };
      t.carreras.push(car.sigla);
      tipos.set(b.id, t);
    }
  }
  return [...tipos.values()];
}

function abrirCupoNuevo(app, periodoId) {
  const periodo = buscarPeriodo(app.avance.plan, periodoId);
  if (!periodo) return;
  app.hojaActual = null; // es un formulario: no se redibuja mientras escribo
  const tipos = tiposDeCupo(app);
  const variasCarreras = Object.keys(app.datos.carreras).length > 1;
  const primero = tipos[0];
  const bolsasIniciales = Object.fromEntries(
    Object.values(app.datos.carreras)
      .filter((car) => car.bolsas.some((b) => b.id === primero.id))
      .map((car) => [car.id, primero.id])
  );
  abrirHoja(`
    <header class="hoja-cab">
      <div><p class="codigo">${esc(periodo.nombre)}</p><h2>Cupo de bolsa</h2></div>
      <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
    </header>
    <p class="ayuda">Un cupo reserva créditos de una bolsa (CBU, electiva, CLE…) aunque todavía no sepas qué curso será.</p>
    <form class="formulario" data-form="crear-cupo" data-periodo="${esc(periodoId)}">
      <label class="campo"><span>Tipo</span>
        <select name="tipo" data-cambio="tipo-cupo">
          ${tipos.map((t) => `<option value="${esc(t.id)}">${esc(t.nombre)}${variasCarreras ? ` (${esc(t.carreras.join(' y '))})` : ''}</option>`).join('')}
        </select></label>
      ${camposCupo(app, { nombre: '', creditos: 3, bolsas: bolsasIniciales })}
      <button class="boton primario" type="submit">Agregar cupo</button>
    </form>
  `);
}

// Lee nombre, créditos y bolsas de un formulario de cupo. null si hay errores (y los marca).
function leerCupo(app, form) {
  const cr = form.elements.creditos;
  const creditos = Number(cr.value);
  const malo = !(cr.value.trim() !== '' && Number.isInteger(creditos) && creditos >= 0 && creditos <= 20);
  cr.setAttribute('aria-invalid', malo ? 'true' : 'false');
  const bolsas = {};
  for (const car of Object.values(app.datos.carreras)) {
    const v = form.elements[`bolsa-${car.id}`]?.value;
    if (v) bolsas[car.id] = v;
  }
  const error = malo ? 'Sin guardar: los créditos van de 0 a 20.' : !Object.keys(bolsas).length ? 'Elige en qué carrera cuenta.' : '';
  form.querySelector('.error-form').textContent = error;
  return error ? null : { nombre: form.elements.nombre.value.trim(), creditos, bolsas };
}

// ===========================================================================
// Hoja: opciones de un periodo
// ===========================================================================

function abrirPeriodo(app, periodoId) {
  app.hojaActual = () => {
    const plan = app.avance.plan;
    const p = plan && buscarPeriodo(plan, periodoId);
    if (!p) return cerrarHoja();
    const n = p.items.length;
    abrirHoja(`
      <header class="hoja-cab">
        <div><p class="codigo">${n} materia${n === 1 ? '' : 's'}</p><h2>${esc(p.nombre)}</h2></div>
        <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
      </header>
      <form class="formulario" data-form="renombrar-periodo" data-periodo="${esc(p.id)}">
        <label class="campo"><span>Nombre</span><input name="nombre" maxlength="30" required value="${esc(p.nombre)}" autocomplete="off"></label>
        <label class="interruptor"><input type="checkbox" name="intersemestral" ${p.intersemestral ? 'checked' : ''}>
          Es intersemestral (sin aviso de carga)</label>
        <button class="boton primario" type="submit">Guardar</button>
      </form>
      <div class="botones">
        <button class="boton" data-accion="insertar-inter" data-periodo="${esc(p.id)}">+ Intersemestral después de este</button>
      </div>
      <button class="boton-texto peligro" data-accion="borrar-periodo" data-periodo="${esc(p.id)}">
        Eliminar ${esc(p.nombre)}${n ? ` y sus ${n} materia${n === 1 ? '' : 's'}` : ''}</button>
    `);
  };
  app.hojaActual();
}

// Botones que borran: el primer toque pide confirmación cambiando el texto, el segundo borra.
// (Evito confirm(): en algunos navegadores dentro de apps no se muestra.)
function confirmado(el, texto = 'Toca otra vez para confirmar') {
  if (el.dataset.armado) return true;
  const original = el.textContent;
  el.dataset.armado = '1';
  el.textContent = texto;
  setTimeout(() => {
    // Si no lo confirmé en 4 s, vuelve a como estaba (un toque suelto más tarde no borra nada)
    delete el.dataset.armado;
    el.textContent = original;
  }, 4000);
  return false;
}

// ===========================================================================
// Acciones
// ===========================================================================

export const acciones = {
  'empezar-plan': (app) => {
    app.cambiar((av) => {
      av.plan ??= P.planVacio();
    });
  },

  'limite-plan': (app, el) => {
    const n = Number(el.value);
    if (!(Number.isInteger(n) && n >= 1 && n <= 40)) {
      el.value = app.avance.plan.limite;
      return aviso('El límite va de 1 a 40 créditos');
    }
    app.cambiar((av) => {
      av.plan.limite = n;
    });
  },

  'nuevo-semestre': (app) => {
    app.cambiar((av) => {
      av.plan.periodos.push(P.nuevoPeriodo(P.nombreParaNuevo(av.plan)));
    });
  },

  'agregar-materia-plan': (app, el) => abrirElegir(app, el.dataset.periodo),

  'filtrar-cands': (app, el) => {
    filtro = el.value;
    const k = app.avance.plan.periodos.findIndex((p) => p.id === el.dataset.periodo);
    if (k >= 0) document.getElementById('lista-cands').innerHTML = htmlCandidatas(app, k, el.dataset.periodo);
  },

  // Guardo sin redibujar la hoja: así la lista no vuelve al inicio ni pierdo la búsqueda
  'elegir-cand': (app, el) => {
    const { periodo: periodoId } = el.dataset;
    const codigos = el.dataset.codigos.split(',');
    const p = buscarPeriodo(app.avance.plan, periodoId);
    if (!p) return;
    app.guardarSinRedibujarHoja(() => {
      for (const codigo of codigos) p.items.push({ id: nuevoId(), codigo });
    });
    const k = app.avance.plan.periodos.indexOf(p);
    const lista = document.getElementById('lista-cands');
    const abierta = lista.querySelector('details')?.open; // "Te falta algo antes" sigue como estaba
    lista.innerHTML = htmlCandidatas(app, k, periodoId);
    if (abierta) lista.querySelector('details')?.setAttribute('open', '');
    document.getElementById('cr-periodo').textContent = textoCreditos(app, p);
    document.getElementById('hecho-cands').textContent = `✓ ${codigos.join(' + ')} en ${p.nombre}`;
  },

  'item-plan': (app, el) => abrirItem(app, el.dataset.item),

  'mover-item': (app, el) => {
    app.cambiar((av) => {
      const f = buscarItem(av.plan, el.dataset.item);
      const destino = buscarPeriodo(av.plan, el.value);
      if (!f || !destino || destino === f.periodo) return;
      f.periodo.items.splice(f.periodo.items.indexOf(f.item), 1);
      destino.items.push(f.item);
    });
    aviso('Movida');
  },

  'cambiar-curso-plan': (app, el) => {
    let hecho = false;
    app.cambiar((av) => {
      hecho = P.cambiarCurso(app.datos, av, el.dataset.item, el.value.split(','));
    });
    aviso(hecho ? `En el plan: ${el.value.replaceAll(',', ' + ')}` : 'Ya tienes esos cursos: puedes quitar este del plan');
  },

  // Empezó el semestre: del plan a "En curso", con sus evaluaciones en la vista Semestre.
  // De un cupo falta saber qué curso es, así que primero pide el código.
  'pasar-a-curso': (app, el) => {
    const f = buscarItem(app.avance.plan, el.dataset.item);
    if (!f) return;
    if (f.item.cupo) return abrirNuevaMateria(app, f.item.bolsas ?? {}, f.item);
    cerrarHoja();
    app.cambiar((av) => {
      P.pasarACurso(av, f.item.id);
    });
    aviso(`${f.item.codigo} está En curso: ponle sus notas en Semestre`);
  },

  'quitar-item': (app, el) => {
    cerrarHoja();
    app.cambiar((av) => {
      const f = buscarItem(av.plan, el.dataset.item);
      if (f) f.periodo.items.splice(f.periodo.items.indexOf(f.item), 1);
    });
    aviso('Quitada del plan');
  },

  'agregar-cupo': (app, el) => abrirCupoNuevo(app, el.dataset.periodo),

  // Al cambiar el tipo, preselecciono esa bolsa en las carreras que la tienen
  'tipo-cupo': (app, el) => {
    const form = el.closest('form');
    for (const car of Object.values(app.datos.carreras)) {
      const sel = form.elements[`bolsa-${car.id}`];
      if (sel) sel.value = car.bolsas.some((b) => b.id === el.value) ? el.value : '';
    }
  },

  'crear-cupo': (app, form) => {
    const datos = leerCupo(app, form);
    if (!datos) return;
    const tipo = tiposDeCupo(app).find((t) => t.id === form.elements.tipo.value);
    cerrarHoja();
    app.cambiar((av) => {
      buscarPeriodo(av.plan, form.dataset.periodo)?.items.push({
        id: nuevoId(),
        cupo: true,
        ...datos,
        nombre: datos.nombre || tipo?.nombre || 'Cupo',
      });
    });
    aviso('Cupo agregado');
  },

  'editar-cupo': (app, form) => {
    const datos = leerCupo(app, form);
    if (!datos) return;
    app.guardarSinRedibujarHoja((av) => {
      const f = buscarItem(av.plan, form.dataset.item);
      if (f) Object.assign(f.item, { ...datos, nombre: datos.nombre || f.item.nombre });
    });
  },

  'opciones-periodo': (app, el) => abrirPeriodo(app, el.dataset.periodo),

  'renombrar-periodo': (app, form) => {
    const nombre = form.elements.nombre.value.trim();
    if (!nombre) return;
    cerrarHoja();
    app.cambiar((av) => {
      const p = buscarPeriodo(av.plan, form.dataset.periodo);
      if (p) Object.assign(p, { nombre, intersemestral: form.elements.intersemestral.checked });
    });
  },

  'insertar-inter': (app, el) => {
    cerrarHoja();
    app.cambiar((av) => {
      const i = av.plan.periodos.findIndex((p) => p.id === el.dataset.periodo);
      if (i < 0) return;
      const anio = /^(\d{4})/.exec(av.plan.periodos[i].nombre)?.[1];
      av.plan.periodos.splice(i + 1, 0, P.nuevoPeriodo(anio ? `Intersemestral ${anio}` : 'Intersemestral', true));
    });
  },

  'borrar-periodo': (app, el) => {
    if (!confirmado(el)) return;
    cerrarHoja();
    app.cambiar((av) => {
      av.plan.periodos = av.plan.periodos.filter((p) => p.id !== el.dataset.periodo);
    });
    aviso('Periodo eliminado');
  },

  'borrar-plan': (app, el) => {
    if (!confirmado(el, 'Toca otra vez para borrar todo el plan')) return;
    app.cambiar((av) => {
      delete av.plan;
    });
    aviso('Plan borrado');
  },
};
