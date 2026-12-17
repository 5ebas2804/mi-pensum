// Punto de entrada: carga datos, guarda el estado de la app, enruta entre vistas
// y reparte los eventos (clics, cambios, formularios) a quien los maneja.

import { cargarDatos, cargarIndice } from './datos.js';
import { carrerasDesconocidas } from './programa.js';
import * as almacen from './almacen.js';
import { cerrarHoja, alCerrarHoja, esc } from './ui.js';
import * as vistaPensum from './vistas/pensum.js';
import * as vistaDisponibles from './vistas/disponibles.js';
import * as vistaAvance from './vistas/avance.js';
import * as vistaSemestre from './vistas/semestre.js';
import * as vistaPlan from './vistas/plan.js';
import * as hojas from './vistas/hojas.js';
import * as elegir from './vistas/elegir.js';
import * as tutorial from './tutorial.js';
import * as tema from './tema.js';

const VISTAS = { semestre: vistaSemestre, pensum: vistaPensum, disponibles: vistaDisponibles, plan: vistaPlan, avance: vistaAvance };

// Cada módulo exporta "acciones": { nombre: (app, elemento, evento) => ... }
const ACCIONES = Object.assign(
  {},
  vistaPensum.acciones,
  vistaDisponibles.acciones,
  vistaAvance.acciones,
  vistaSemestre.acciones,
  vistaPlan.acciones,
  hojas.acciones,
  elegir.acciones,
  tutorial.acciones,
  tema.acciones
);

const app = {
  datos: null,
  indice: null, // lista de carreras disponibles (data/carreras/index.json)
  eligiendo: false, // true mientras se muestra la pantalla de escoger programa
  avance: almacen.cargar(),
  ui: { carrera: null, filtro: 'ambas', contarCurso: true, ...almacen.cargarUI() },
  hojaActual: null, // función que vuelve a dibujar la hoja abierta (si hay una)

  // Contexto para js/logica.js. contarCurso: tratar "en curso" como aprobada.
  ctx(contarCurso = false) {
    return { datos: this.datos, avance: this.avance, contarCurso };
  },

  // Toda modificación del avance pasa por aquí: modifica, guarda y vuelve a dibujar.
  cambiar(modificar) {
    modificar(this.avance);
    almacen.guardar(this.avance);
    this.render();
  },

  // Igual que cambiar(), pero sin volver a dibujar la hoja abierta: la uso en formularios
  // que guardan solos (evaluaciones), para no perder el campo donde estoy escribiendo.
  guardarSinRedibujarHoja(modificar) {
    modificar(this.avance);
    almacen.guardar(this.avance);
    this.render({ conHoja: false });
  },

  cambiarUI(parcial) {
    Object.assign(this.ui, parcial);
    this.guardarUI();
    this.render();
  },

  // Guarda las preferencias sin volver a dibujar (p. ej. "ya vi el recorrido")
  guardarUI() {
    almacen.guardarUI(this.ui);
  },

  // Sin #ruta: si estoy viendo materias, abro Semestre; si no, el Pénsum
  ruta() {
    const r = location.hash.slice(1);
    if (r in VISTAS) return r;
    return vistaSemestre.materiasEnCurso(this).length ? 'semestre' : 'pensum';
  },

  render({ conHoja = true } = {}) {
    if (this.eligiendo) return void (document.getElementById('vista').innerHTML = elegir.render(this));
    if (!this.datos) return;
    const ruta = this.ruta();
    document.getElementById('vista').innerHTML = VISTAS[ruta].render(this);
    document.querySelectorAll('.navegacion a').forEach((a) => {
      if (a.dataset.ruta === ruta) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (conHoja && this.hojaActual) this.hojaActual();
  },
};

// ---------- Delegación de eventos ----------
// En vez de poner un listener en cada botón, escucho en el documento y miro qué se tocó.
// data-accion, data-materia y data-bolsa van SOLO en botones: en un contenedor (un <form>), tocar
// cualquier cosa adentro cuenta como tocar ese contenedor (tests/vistas.test.mjs lo revisa).
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-accion], [data-materia], [data-bolsa]');
  if (!el) return;
  if (el.dataset.accion) {
    const fn = ACCIONES[el.dataset.accion];
    if (fn) fn(app, el, ev);
  } else if (el.dataset.materia) {
    hojas.abrirMateria(app, el.dataset.materia);
  } else if (el.dataset.bolsa) {
    const [carrera, bolsa] = el.dataset.bolsa.split(':');
    hojas.abrirBolsa(app, carrera, bolsa);
  }
});

document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-cambio]');
  if (el) ACCIONES[el.dataset.cambio]?.(app, el, ev);
});

document.addEventListener('input', (ev) => {
  const el = ev.target.closest('[data-al-escribir]');
  if (el) ACCIONES[el.dataset.alEscribir]?.(app, el, ev);
});

document.addEventListener('submit', (ev) => {
  const form = ev.target.closest('[data-form]');
  if (!form) return;
  ev.preventDefault();
  ACCIONES[form.dataset.form]?.(app, form, ev);
});

// La hoja se cierra tocando fuera de ella (el fondo del <dialog>)
const dialogo = document.getElementById('hoja');
dialogo.addEventListener('click', (ev) => {
  if (ev.target === dialogo) cerrarHoja();
});
// Hoja cerrada = nada que redibujar. alCerrarHoja cubre cuando la cierro desde el código
// (botón ✕, tocar fuera, guardar); el evento "close" cubre la tecla Esc o el gesto "atrás".
alCerrarHoja(() => {
  app.hojaActual = null;
});
dialogo.addEventListener('close', () => {
  if (!dialogo.open) app.hojaActual = null; // si llega tarde y ya abrí otra hoja, no la toco
});

tutorial.instalar(app);
tema.aplicarTema(app.ui.tema);

window.addEventListener('hashchange', () => {
  cerrarHoja();
  app.render();
  window.scrollTo(0, 0);
});

// Si otra pestaña cambia los datos, me actualizo
window.addEventListener('storage', (ev) => {
  if (ev.key === 'pensum.avance') {
    const antes = JSON.stringify(app.avance.programa);
    app.avance = almacen.cargar();
    if (JSON.stringify(app.avance.programa) !== antes && !carrerasPedidas()) return location.reload();
    app.render();
  }
});

// ---------- Arranque ----------
// Para probar: ?carreras=isis, ?carreras=ielc,isis o con versión ?carreras=ielc:precalculo
// muestra otras carreras SIN cambiar el programa guardado.
function carrerasPedidas() {
  const p = new URLSearchParams(location.search).get('carreras');
  if (!p) return undefined;
  return p.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [id, variante] = s.split(':');
    return { id, variante };
  });
}

// Qué carreras cargar: las de la dirección (pruebas) o las de mi programa
const programaACargar = () => carrerasPedidas() ?? app.avance.programa.carreras;

// Ajusta lo que depende de qué carreras cargué: carrera elegida, filtro y el subtítulo
function ajustarACarreras() {
  const ids = Object.keys(app.datos.carreras);
  if (!ids.includes(app.ui.carrera)) app.ui.carrera = ids[0];
  if (app.ui.filtro !== 'ambas' && !ids.includes(app.ui.filtro)) app.ui.filtro = 'ambas';
  const nombres = Object.values(app.datos.carreras).map((c) => c.nombreCorto ?? c.nombre);
  document.querySelector('.encabezado .sub').textContent = nombres.join(' + ');
}

function errorDeCarga(e) {
  console.error(e);
  document.getElementById('vista').innerHTML = `
    <div class="tarjeta-info error">
      <h2>No se pudieron cargar los datos del pénsum</h2>
      <p>${esc(e.message)}</p>
      <p>Si abriste el archivo directamente (file://), sírvelo con un servidor: <code>python -m http.server</code></p>
    </div>`;
}

async function arrancar() {
  let indice;
  try {
    indice = await cargarIndice();
    app.indice = indice.carreras;
  } catch (e) {
    return errorDeCarga(e);
  }
  // Primera vez: aún no hay programa → pantalla "¿Cuál es tu carrera?" (también con ?carreras=,
  // para que nada se guarde sin programa). Un avance de antes ya viene migrado a IELC + ISIS.
  if (!app.avance.programa) return elegir.mostrarPantalla(app);
  // Mi programa nombra una carrera que ya no existe: lo vuelvo a escoger, sin tocar mis notas
  const perdidas = carrerasDesconocidas(app.avance.programa, app.indice);
  if (perdidas.length && !carrerasPedidas())
    return elegir.mostrarPantalla(app, `Tu programa tenía una carrera que ya no está en la app (${perdidas.join(', ')}). Escógelo de nuevo: tus materias y notas siguen guardadas.`);
  try {
    app.datos = await cargarDatos(programaACargar(), indice);
    ajustarACarreras();
    app.render();
    // Primera vez con un programa: recorrido de bienvenida por las pestañas
    tutorial.abrirSiEsPrimeraVez(app);
  } catch (e) {
    errorDeCarga(e);
  }
}
await arrancar();

// Para depurar desde la consola del navegador: escribe "app" y verás el estado
window.app = app;

// ---------- App instalable y sin internet (Fase 5) ----------
// En localhost/127.0.0.1 NO registro el service worker (dejaría copias guardadas mientras programo),
// salvo que la dirección lleve ?sw para probarlo a propósito.
if ('serviceWorker' in navigator) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!local || new URLSearchParams(location.search).has('sw')) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Sin modo offline:', e));
  }
}
// Si la abro como app instalada, pido que el navegador no borre mis datos para liberar espacio
if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.();
