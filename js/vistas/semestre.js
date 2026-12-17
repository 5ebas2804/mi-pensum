// Vista SEMESTRE: materias en curso con sus evaluaciones y la calculadora de nota, más las tareas.

import * as L from '../logica.js';
import { calcularNotas, proyeccionSemestre, diasHasta, parsearFecha, fechaLocal, nuevoId } from '../notas.js';
import { esc, abrirHoja, cerrarHoja, aviso, barra } from '../ui.js';

const f2 = (n) => (typeof n === 'number' ? n.toFixed(2) : '—');
const pct = (n) => `${Number(n.toFixed(2))} %`;

export function materiasEnCurso(app) {
  const ctx = app.ctx(false);
  return Object.keys(app.avance.materias)
    .filter((c) => L.estadoDe(ctx, c) === 'curso')
    .sort();
}

// Frase que resume qué necesito para una meta
function veredicto(c) {
  const meta = f2(c.meta);
  // Si los porcentajes pasan de 100 %, cualquier conclusión sería falsa: primero hay que corregirlos
  if (c.excede) return { clase: 'falta', texto: `Los porcentajes suman ${pct(c.pctTotal)}: corrígelos para calcular.` };
  switch (c.estado) {
    case 'cerrada':
      return { clase: c.alcanzaMeta ? 'ok' : 'falta', texto: `Nota final ${f2(c.final)}: ${c.alcanzaMeta ? 'alcanza' : 'no alcanza'} ${meta}.` };
    case 'asegurada':
      return { clase: 'ok', texto: `${meta} asegurado aunque saques 0 en lo que falta.` };
    case 'imposible':
      return { clase: 'falta', texto: `Ni con 5.00 en el ${pct(c.restante)} restante llegas a ${meta} (máximo ${f2(c.maximo)}).` };
    default:
      return { clase: c.necesita > 4 ? 'co' : '', texto: `Necesitas ${f2(c.necesita)} en el ${pct(c.restante)} restante para ${meta}.` };
  }
}

// ===========================================================================
// Vista principal
// ===========================================================================

function tarjetaCurso(app, codigo) {
  const ctx = app.ctx(false);
  const reg = app.avance.materias[codigo];
  const evals = reg.evaluaciones ?? [];
  const meta = reg.objetivo ?? L.NOTA_APROBATORIA;
  const c = calcularNotas(evals, meta);
  const v = veredicto(c);
  return `<li>
    <button class="tarjeta-curso" data-accion="abrir-evals" data-codigo="${esc(codigo)}">
      <span class="t-fila">
        <span class="t-codigo">${esc(codigo)} · ${L.creditosDe(ctx, codigo)} cr</span>
        <span class="acumulada">${f2(c.acumulada)}</span>
      </span>
      <span class="t-nombre">${esc(L.nombreDe(ctx, codigo))}</span>
      ${barra(100, [{ valor: Math.min(100, c.pctEvaluado), clase: 'seg-vista' }], `Evaluado ${c.pctEvaluado} %`)}
      <span class="t-pie">${
        evals.length
          ? `Evaluado ${pct(c.pctEvaluado)} · <span class="${v.clase}">${esc(v.texto)}</span>`
          : 'Sin evaluaciones todavía: toca para agregarlas.'
      }</span>
    </button>
  </li>`;
}

function etiquetaFecha(texto) {
  const d = diasHasta(texto);
  const cuando = d < 0 ? `Vencida hace ${-d} día${d === -1 ? '' : 's'}` : d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`;
  const fecha = parsearFecha(texto).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
  return { cuando, fecha, clase: d < 0 ? 'vencida' : d <= 2 ? 'pronto' : '' };
}

function filaTarea(app, t) {
  const e = etiquetaFecha(t.fecha);
  return `<li class="tarea${t.hecha ? ' hecha' : ''}">
    <label class="tarea-check">
      <input type="checkbox" data-cambio="tarea-hecha" data-id="${esc(t.id)}" ${t.hecha ? 'checked' : ''} aria-label="Marcar como hecha">
      <span>
        <span class="tarea-titulo">${esc(t.titulo)}</span>
        <small>${t.codigo ? `${esc(t.codigo)} · ` : ''}<span class="${e.clase}">${esc(e.cuando)}</span> · ${esc(e.fecha)}</small>
      </span>
    </label>
    <button class="boton-icono" data-accion="borrar-tarea" data-id="${esc(t.id)}" aria-label="Borrar tarea">✕</button>
  </li>`;
}

export function render(app) {
  const ctx = app.ctx(false);
  const cursos = materiasEnCurso(app);
  const creditos = cursos.reduce((t, c) => t + L.creditosDe(ctx, c), 0);
  const proy = proyeccionSemestre(ctx);

  const tareas = [...app.avance.tareas].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const pendientes = tareas.filter((t) => !t.hecha);
  const hechas = tareas.filter((t) => t.hecha).reverse();
  const opcionesMateria = cursos.map((c) => `<option value="${esc(c)}">${esc(c)} · ${esc(L.nombreDe(ctx, c))}</option>`).join('');
  const enUnaSemana = fechaLocal(new Date(Date.now() + 7 * 86400000));

  const materias = cursos.length
    ? `<ul class="lista-limpia rejilla-cursos">${cursos.map((c) => tarjetaCurso(app, c)).join('')}</ul>`
    : `<div class="tarjeta-info vacio">
         <p>No tienes materias <b>En curso</b>.</p>
         <p class="ayuda">Márcalas en el Pénsum (toca la materia → En curso), pásalas desde el Plan (toca la materia o el cupo) o agrega una materia fuera del pénsum en Avance.</p>
         <a class="boton" href="#pensum">Ir al Pénsum</a>
       </div>`;

  return `
    <section class="tarjeta-info destacado">
      <dl class="cifras">
        <div><dt>Materias</dt><dd>${cursos.length}</dd></div>
        <div><dt>Créditos</dt><dd>${creditos}</dd></div>
        <div><dt>Promedio parcial</dt><dd>${f2(proy.promedio)}</dd></div>
      </dl>
      <p class="ayuda">El promedio parcial usa solo lo ya evaluado de cada materia. Es una proyección: no entra a tu promedio acumulado hasta que registres la nota final.</p>
    </section>

    <section class="seccion">
      <h2>Materias en curso</h2>
      ${materias}
    </section>

    <section class="seccion">
      <h2>Tareas y entregas <small>${pendientes.length} pendientes</small></h2>
      <form class="formulario form-tarea" data-form="nueva-tarea">
        <label class="campo"><span>Qué hay que entregar</span><input name="titulo" required maxlength="80" placeholder="Ej. Taller 3"></label>
        <div class="dos-columnas">
          <label class="campo"><span>Materia</span><select name="codigo"><option value="">General</option>${opcionesMateria}</select></label>
          <label class="campo"><span>Fecha de entrega</span><input name="fecha" type="date" required value="${enUnaSemana}"></label>
        </div>
        <button class="boton primario" type="submit">Agregar tarea</button>
      </form>
      ${pendientes.length ? `<ul class="lista-limpia tareas">${pendientes.map((t) => filaTarea(app, t)).join('')}</ul>` : '<p class="ayuda">No tienes entregas pendientes.</p>'}
      ${
        hechas.length
          ? `<details class="seccion"><summary><h2>Hechas <small>${hechas.length}</small></h2></summary>
               <ul class="lista-limpia tareas">${hechas.map((t) => filaTarea(app, t)).join('')}</ul>
             </details>`
          : ''
      }
    </section>
  `;
}

// ===========================================================================
// Hoja de evaluaciones de una materia
// ===========================================================================

function filaEval(e = {}) {
  const val = (x) => (x === null || x === undefined ? '' : esc(x));
  return `<div class="fila-eval" data-id="${esc(e.id ?? nuevoId())}">
    <input name="nombre" maxlength="60" placeholder="Ej. Parcial 1" aria-label="Nombre de la evaluación" value="${val(e.nombre)}" autocomplete="off">
    <input name="porcentaje" inputmode="decimal" placeholder="%" aria-label="Porcentaje" value="${val(e.porcentaje)}" autocomplete="off">
    <input name="nota" inputmode="decimal" placeholder="Nota" aria-label="Nota" value="${typeof e.nota === 'number' ? e.nota.toFixed(2) : ''}" autocomplete="off">
    <button type="button" class="boton-icono" data-accion="borrar-eval" aria-label="Borrar evaluación">✕</button>
  </div>`;
}

function htmlResumen(codigo, evals, objetivo) {
  const c3 = calcularNotas(evals, L.NOTA_APROBATORIA);
  const conObjetivo = objetivo != null && objetivo !== L.NOTA_APROBATORIA ? calcularNotas(evals, objetivo) : null;
  const lineas = c3.excede ? [veredicto(c3)] : [veredicto(c3), conObjetivo && veredicto(conObjetivo)].filter(Boolean);
  const avisos = [];
  if (evals.length && c3.faltaRegistrar > 0)
    avisos.push(`Registraste ${pct(c3.pctTotal)}. El ${pct(c3.faltaRegistrar)} sin registrar cuenta como pendiente.`);

  return `
    <div class="resumen-notas">
      <div class="promedio"><span class="valor">${f2(c3.acumulada)}</span><span>Acumulada sobre lo evaluado</span></div>
      ${barra(100, [{ valor: Math.min(100, c3.pctEvaluado), clase: 'seg-vista' }], `Evaluado ${c3.pctEvaluado} %`)}
      <p class="ayuda centro">Evaluado ${pct(c3.pctEvaluado)} · falta ${pct(c3.restante)}</p>
      ${lineas.map((v) => `<p class="veredicto ${v.clase}">${esc(v.texto)}</p>`).join('')}
      ${c3.estado !== 'cerrada' && !c3.excede ? `<p class="ayuda">Con lo que llevas, tu definitiva queda entre <b>${f2(c3.minimo)}</b> (0 en lo que falta) y <b>${f2(c3.maximo)}</b> (5 en lo que falta).</p>` : ''}
      ${avisos.map((a) => `<p class="aviso-regla">⚠ ${esc(a)}</p>`).join('')}
      ${
        c3.estado === 'cerrada' && !c3.excede
          ? `<button class="boton primario" data-accion="cerrar-materia" data-codigo="${esc(codigo)}" data-nota="${c3.final}">Registrar ${f2(c3.final)} como nota final</button>`
          : ''
      }
    </div>`;
}

export function abrirEvaluaciones(app, codigo) {
  app.hojaActual = () => {
    const ctx = app.ctx(false);
    const reg = app.avance.materias[codigo];
    if (!reg || L.estadoDe(ctx, codigo) !== 'curso') return cerrarHoja(); // ya no está en curso
    const evals = reg.evaluaciones ?? [];
    abrirHoja(`
      <header class="hoja-cab">
        <div><p class="codigo">${esc(codigo)} · ${L.creditosDe(ctx, codigo)} créditos</p><h2>${esc(L.nombreDe(ctx, codigo))}</h2></div>
        <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
      </header>
      <div id="resumen-eval">${htmlResumen(codigo, evals, reg.objetivo)}</div>
      <form class="formulario" data-form="evaluaciones" data-codigo="${esc(codigo)}" data-al-escribir="recalcular" data-cambio="guardar-evals">
        <label class="campo campo-objetivo"><span>Mi nota objetivo (opcional)</span>
          <input name="objetivo" inputmode="decimal" placeholder="3.00" value="${reg.objetivo != null ? reg.objetivo.toFixed(2) : ''}" autocomplete="off">
        </label>
        <div class="evals-cab" aria-hidden="true"><span>Evaluación</span><span>%</span><span>Nota</span><span></span></div>
        <div class="lista-evals">${(evals.length ? evals : [{}]).map(filaEval).join('')}</div>
        <p class="error-form" role="alert"></p>
        <button type="button" class="boton" data-accion="agregar-eval">+ Agregar evaluación</button>
        <p class="ayuda">Se guarda solo al salir de cada campo. Deja la nota vacía si aún no la tienes.</p>
      </form>
      <button class="boton-texto" data-materia="${esc(codigo)}">Ver estado y requisitos de la materia</button>
    `);
  };
  app.hojaActual();
}

// Lee el formulario. Devuelve las evaluaciones válidas y marca los campos con errores.
function leerFormulario(form) {
  const numero = (txt, max) => {
    const t = txt.trim().replace(',', '.').replace('%', '');
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : NaN;
  };
  let errores = 0;
  const marcar = (input, malo) => {
    input.setAttribute('aria-invalid', malo ? 'true' : 'false');
    if (malo) errores++;
  };

  const evaluaciones = [];
  for (const fila of form.querySelectorAll('.fila-eval')) {
    const [nombre, porcentaje, nota] = ['nombre', 'porcentaje', 'nota'].map((n) => fila.querySelector(`[name="${n}"]`));
    const p = numero(porcentaje.value, 100);
    const n = numero(nota.value, 5);
    marcar(porcentaje, Number.isNaN(p));
    marcar(nota, Number.isNaN(n));
    if (!nombre.value.trim() && p === null && n === null) continue; // fila vacía: no se guarda
    if (Number.isNaN(p) || Number.isNaN(n)) continue;
    evaluaciones.push({ id: fila.dataset.id, nombre: nombre.value.trim() || 'Sin nombre', porcentaje: p ?? 0, nota: n });
  }
  const objetivo = numero(form.elements.objetivo.value, 5);
  marcar(form.elements.objetivo, Number.isNaN(objetivo));
  form.querySelector('.error-form').textContent = errores
    ? 'Sin guardar: corrige los campos en rojo (porcentaje de 0 a 100; notas de 0.00 a 5.00).'
    : '';
  return { evaluaciones, objetivo: Number.isNaN(objetivo) ? undefined : objetivo, errores };
}

function actualizarResumen(form) {
  const { evaluaciones, objetivo } = leerFormulario(form);
  document.getElementById('resumen-eval').innerHTML = htmlResumen(form.dataset.codigo, evaluaciones, objetivo ?? null);
}

function guardarEvaluaciones(app, form) {
  const { evaluaciones, objetivo, errores } = leerFormulario(form);
  if (errores) return; // no guardo datos inválidos; el mensaje ya está visible
  app.guardarSinRedibujarHoja((av) => {
    const reg = av.materias[form.dataset.codigo];
    if (!reg) return;
    reg.evaluaciones = evaluaciones;
    if (objetivo == null) delete reg.objetivo;
    else reg.objetivo = objetivo;
  });
}

// ===========================================================================
// Acciones
// ===========================================================================

export const acciones = {
  'abrir-evals': (app, el) => abrirEvaluaciones(app, el.dataset.codigo),

  // Mientras escribo: solo recalculo el resumen (no toco los campos, así no pierdo el foco)
  recalcular: (app, el) => actualizarResumen(el.closest('form')),

  // Al salir de un campo (o al presionar Enter): guardo
  'guardar-evals': (app, el) => guardarEvaluaciones(app, el.closest('form')),
  evaluaciones: (app, form) => {
    guardarEvaluaciones(app, form);
    document.activeElement?.blur();
  },

  'agregar-eval': (app, el) => {
    const lista = el.form.querySelector('.lista-evals');
    lista.insertAdjacentHTML('beforeend', filaEval());
    lista.lastElementChild.querySelector('input').focus();
  },

  'borrar-eval': (app, el) => {
    const form = el.closest('form');
    const fila = el.closest('.fila-eval');
    const nombre = fila.querySelector('[name="nombre"]').value.trim();
    if (nombre && !confirm(`¿Borrar "${nombre}"?`)) return;
    fila.remove();
    if (!form.querySelector('.fila-eval')) form.querySelector('.lista-evals').insertAdjacentHTML('beforeend', filaEval());
    actualizarResumen(form);
    guardarEvaluaciones(app, form);
  },

  'cerrar-materia': (app, el) => {
    const { codigo } = el.dataset;
    const nota = Number(el.dataset.nota);
    if (!confirm(`¿Registrar ${nota.toFixed(2)} como nota final de ${codigo}? Pasará de "En curso" a "Vista" (o "Perdida" si es menor que 3.00).`)) return;
    cerrarHoja();
    app.cambiar((av) => {
      av.materias[codigo] = L.aplicarEstado(av.materias[codigo], 'vista', nota);
    });
    aviso(`${codigo}: nota final ${nota.toFixed(2)}`);
  },

  // ---- Tareas ----
  'nueva-tarea': (app, form) => {
    const titulo = form.elements.titulo.value.trim();
    const fecha = form.elements.fecha.value;
    if (!titulo || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return aviso('Escribe la tarea y su fecha');
    app.cambiar((av) => {
      av.tareas.push({ id: nuevoId(), titulo, codigo: form.elements.codigo.value || null, fecha, hecha: false });
    });
    aviso('Tarea agregada');
  },

  'tarea-hecha': (app, el) =>
    app.cambiar((av) => {
      const t = av.tareas.find((x) => x.id === el.dataset.id);
      if (t) t.hecha = el.checked;
    }),

  'borrar-tarea': (app, el) => {
    if (!confirm('¿Borrar esta tarea?')) return;
    app.cambiar((av) => {
      av.tareas = av.tareas.filter((x) => x.id !== el.dataset.id);
    });
  },
};
