// Escoger el programa: la pantalla de primera vez ("¿Cuál es tu carrera?") y la hoja
// "Cambiar programa" de Avance. Es el MISMO formulario en los dos sitios.
//
// El formulario se vuelve a dibujar cada vez que cambio una opción (así aparece o desaparece
// la segunda carrera, o las versiones de una carrera). Lo que llevo escogido vive en "borrador".

import * as P from '../programa.js';
import * as almacen from '../almacen.js';
import { cargarVariantes } from '../datos.js';
import { esc, abrirHoja, cerrarHoja, aviso } from '../ui.js';

let borrador = {};
let donde = 'pantalla'; // 'pantalla' (primera vez) o 'hoja' (desde Avance)
let error = '';
let motivo = ''; // por qué estoy en la pantalla de escoger (si no es la primera vez)
const variantes = {}; // id de carrera → [{ id, nombre }], o 'cargando' / 'error'

// ---------- HTML ----------

function opcionCarrera(c, nombre, elegida) {
  return `<label class="eleccion">
    <input type="radio" name="${nombre}" value="${esc(c.id)}" data-cambio="programa-campo" ${elegida === c.id ? 'checked' : ''}>
    <span><b>${esc(c.nombre)}</b> <small>${esc(c.sigla)}</small></span>
  </label>`;
}

// Versiones de una carrera: solo pregunto si hay más de una
function bloqueVersion(id, campo, elegida) {
  if (!id) return '';
  const lista = variantes[id];
  if (lista === 'cargando' || lista === undefined) return '<p class="ayuda">Cargando versiones del pénsum…</p>';
  if (lista === 'error') return '<p class="ayuda txt-perdida">No pude cargar las versiones de esta carrera.</p>';
  if (lista.length <= 1) return lista.length ? `<p class="ayuda">Versión: ${esc(lista[0].nombre)}</p>` : '';
  return `<fieldset class="sub-pregunta">
    <legend>¿Con qué versión del pénsum empezaste?</legend>
    ${lista
      .map(
        (v) => `<label class="eleccion compacta">
        <input type="radio" name="${campo}" value="${esc(v.id)}" data-cambio="programa-campo" ${elegida === v.id ? 'checked' : ''}>
        <span>${esc(v.nombre)}</span>
      </label>`
      )
      .join('')}
  </fieldset>`;
}

function formulario(app) {
  const b = borrador;
  const indice = app.indice;
  const segundas = P.opcionesSegunda(indice, b.principal);
  return `<form class="form-programa" data-form="guardar-programa" novalidate>
    <fieldset>
      <legend>¿Cuál es tu carrera?</legend>
      <div class="elecciones">${indice.map((c) => opcionCarrera(c, 'principal', b.principal)).join('')}</div>
      ${bloqueVersion(b.principal, 'varPrincipal', b.varPrincipal)}
    </fieldset>

    ${
      indice.length > 1
        ? `<fieldset>
      <legend>¿Tienes doble programa?</legend>
      <div class="elecciones en-fila">
        <label class="eleccion compacta"><input type="radio" name="doble" value="no" data-cambio="programa-campo" ${b.doble ? '' : 'checked'}><span>No</span></label>
        <label class="eleccion compacta"><input type="radio" name="doble" value="si" data-cambio="programa-campo" ${b.doble ? 'checked' : ''}><span>Sí</span></label>
      </div>
      ${
        b.doble
          ? `<p class="ayuda">¿Con cuál?</p>
        <div class="elecciones">${segundas.map((c) => opcionCarrera(c, 'segunda', b.segunda)).join('')}</div>
        ${bloqueVersion(b.segunda, 'varSegunda', b.varSegunda)}`
          : ''
      }
    </fieldset>`
        : ''
    }

    ${error ? `<p class="error-form" role="alert">${esc(error)}</p>` : ''}
    <div class="botones">
      <button class="boton primario">${donde === 'pantalla' ? 'Empezar' : 'Guardar programa'}</button>
      ${donde === 'hoja' ? '<button type="button" class="boton" data-accion="cerrar-hoja">Cancelar</button>' : ''}
    </div>
  </form>`;
}

function pantalla(app) {
  return `
    <section class="tarjeta-info bienvenida">
      <h2>${motivo ? 'Escoge tu programa' : 'Bienvenido a Mi Pénsum'}</h2>
      <p>Cuéntame qué estudias y te muestro tu pénsum, los requisitos y tu avance.
        Tus datos se guardan <b>solo en este navegador</b>.</p>
    </section>
    ${motivo ? `<section class="tarjeta-info alerta"><p>${esc(motivo)}</p></section>` : ''}
    <section class="tarjeta-info">${formulario(app)}</section>
    <section class="tarjeta-info">
      <h2>¿Ya la usabas en otro dispositivo?</h2>
      <p class="ayuda">Importa el archivo que exportaste: trae tus materias, notas y también tu programa.</p>
      <button class="boton" data-accion="importar">Importar archivo</button>
      <input type="file" id="archivo-importar" accept="application/json,.json" data-cambio="archivo-importar" hidden>
    </section>`;
}

function hoja(app) {
  return `<header class="hoja-cab">
      <h2>Cambiar programa</h2>
      <button class="boton-icono" data-accion="cerrar-hoja" aria-label="Cerrar">✕</button>
    </header>
    <div class="tarjeta-info alerta">
      <p><b>Cambiar de programa no borra nada.</b> Tus materias, notas, tareas y plan se quedan guardados.
        Las materias que no estén en el nuevo pénsum aparecen en <b>Avance › Otras materias</b>, y si vuelves
        a una carrera de antes, todo aparece como estaba.</p>
      <button type="button" class="boton-texto" data-accion="exportar">Exportar una copia antes, por si acaso</button>
    </div>
    ${formulario(app)}`;
}

// Vuelve a dibujar el formulario donde esté, sin perder dónde tenía el foco
function dibujar(app) {
  const activo = document.activeElement;
  const foco = activo?.name ? `[name="${activo.name}"][value="${activo.value}"]` : null;
  if (donde === 'hoja') abrirHoja(hoja(app));
  else document.getElementById('vista').innerHTML = pantalla(app);
  if (foco) document.querySelector(foco)?.focus();
}

// Pide las versiones de una carrera si aún no las tengo, y completa la versión del borrador
async function asegurarVariantes(app, id) {
  if (!id || Array.isArray(variantes[id]) || variantes[id] === 'cargando') return;
  variantes[id] = 'cargando';
  try {
    variantes[id] = await cargarVariantes(app.indice, id);
  } catch (e) {
    console.error(e);
    variantes[id] = 'error';
  }
  completarVersiones();
  // Solo si el formulario sigue en pantalla (pude cerrar la hoja mientras cargaba)
  if (document.querySelector('.form-programa')) dibujar(app);
}

// Si la versión escogida no existe en la carrera (o no hay), propongo una
function completarVersiones() {
  const b = borrador;
  const lista = (id) => (Array.isArray(variantes[id]) ? variantes[id] : null);
  if (lista(b.principal) && !lista(b.principal).some((v) => v.id === b.varPrincipal))
    b.varPrincipal = P.varianteSugerida(lista(b.principal), b.varSegunda);
  if (lista(b.segunda) && !lista(b.segunda).some((v) => v.id === b.varSegunda))
    b.varSegunda = P.varianteSugerida(lista(b.segunda), b.varPrincipal);
}

function prepararBorrador(app, programa) {
  borrador = P.borradorDesde(programa);
  // Una carrera que ya no está en el índice no queda escogida
  const existe = (id) => app.indice.some((c) => c.id === id);
  if (borrador.principal && !existe(borrador.principal)) Object.assign(borrador, { principal: undefined, varPrincipal: undefined });
  if (borrador.segunda && !existe(borrador.segunda)) Object.assign(borrador, { segunda: undefined, varSegunda: undefined });
  // Lo que ya está cargado no lo vuelvo a pedir
  for (const car of Object.values(app.datos?.carreras ?? {})) variantes[car.id] ??= car.variantes;
  error = '';
  completarVersiones();
  asegurarVariantes(app, borrador.principal);
  if (borrador.doble) asegurarVariantes(app, borrador.segunda);
}

// ---------- Lo que usa app.js ----------

// Primera vez (o programa que ya no sirve): pantalla completa, sin barra de navegación
export function mostrarPantalla(app, porQue = '') {
  app.eligiendo = true;
  donde = 'pantalla';
  motivo = porQue;
  document.body.classList.add('eligiendo');
  document.querySelector('.encabezado .sub').textContent = 'Escoge tu programa';
  prepararBorrador(app, app.avance.programa);
  dibujar(app);
}

export const render = (app) => pantalla(app);

// Recarga la app para cargar los pénsums nuevos. Sin ?carreras= en la dirección: si no, el
// cambio parecería no hacer nada (la dirección manda sobre lo guardado).
export function recargarLimpio() {
  if (location.search) location.replace(location.pathname + location.hash);
  else location.reload();
}

export const acciones = {
  'cambiar-programa': (app) => {
    donde = 'hoja';
    prepararBorrador(app, app.avance.programa);
    app.hojaActual = null; // es un formulario: el resto de la app no lo redibuja
    dibujar(app);
  },

    'programa-campo': (app, el) => {
    const b = borrador;
    if (el.name === 'doble') b.doble = el.value === 'si';
    else b[el.name] = el.value;
    if (el.name === 'principal' && b.segunda === b.principal) b.segunda = undefined;
    error = '';
    completarVersiones();
    asegurarVariantes(app, b.principal);
    if (b.doble) asegurarVariantes(app, b.segunda);
    dibujar(app);
  },

  'guardar-programa': (app) => {
    let nuevo;
    try {
      if ([borrador.principal, borrador.doble && borrador.segunda].some((id) => id && variantes[id] === 'cargando'))
        throw new Error('Espera un momento: estoy cargando las versiones del pénsum.');
      nuevo = P.armarPrograma(borrador);
    } catch (e) {
      error = e.message;
      return dibujar(app);
    }
    if (donde === 'hoja' && P.mismoPrograma(nuevo, app.avance.programa)) {
      cerrarHoja();
      return aviso('Tu programa sigue igual');
    }
    app.avance = P.conPrograma(app.avance, nuevo);
    almacen.guardar(app.avance);
    recargarLimpio();
  },
};
