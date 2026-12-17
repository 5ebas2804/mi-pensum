// Recorrido de bienvenida: la primera vez que abro la app (ya con el programa escogido) muestra,
// pestaña por pestaña, para qué sirve cada parte. Va SOBRE la app de verdad: cambia de pestaña,
// oscurece la pantalla y deja "huecos" de luz en lo que está explicando.
//
// Se puede saltar (botón o Esc) y volver a ver con el botón "?" del encabezado.
// Que ya lo vi se guarda en las preferencias de la interfaz (pensum.ui), no en mi avance.

import { esc } from './ui.js';

// Cada paso: en qué pestaña ocurre (ruta), qué resaltar (selectores CSS; el que no exista se ignora)
// y el texto. "texto" puede ser una función de la app (para hablar de una o dos carreras).
const PASOS = [
  {
    titulo: 'Bienvenido a Mi Pénsum',
    texto: () => `<p>Te muestro en un minuto para qué sirve cada parte de la app.</p>
      <p>La idea es simple: <b>cada pestaña de abajo responde una sola pregunta</b>.</p>`,
  },
  {
    titulo: 'Las 5 pestañas',
    resaltar: ['.navegacion'],
    texto: () => `<ul>
        <li><b>Semestre:</b> ¿cómo voy este semestre?</li>
        <li><b>Pénsum:</b> ¿qué llevo de la carrera?</li>
        <li><b>Disponibles:</b> ¿qué puedo inscribir?</li>
        <li><b>Plan:</b> ¿qué voy a ver después?</li>
        <li><b>Avance:</b> ¿cómo voy en total?</li>
      </ul>`,
  },
  {
    ruta: 'semestre',
    titulo: 'Semestre: lo que estás viendo',
    resaltar: ['.navegacion a[data-ruta="semestre"]', '#vista > .tarjeta-info.destacado'],
    texto: () => `<p>Aquí aparecen las materias que marques <b>En curso</b>.</p>
      <ul>
        <li>Toca una materia para anotar sus parciales y quices: la app calcula cómo vas y <b>cuánto necesitas para pasar</b>.</li>
        <li>Más abajo anotas tus <b>tareas y entregas</b> con su fecha.</li>
      </ul>`,
  },
  {
    ruta: 'pensum',
    titulo: 'Pénsum: toda tu carrera',
    resaltar: ['.navegacion a[data-ruta="pensum"]', '#vista > .barra-herramientas', '#vista > .leyenda'],
    texto: (app) => `<p>Todas las materias, semestre por semestre. <b>Empieza por aquí.</b></p>
      <ul>
        <li><b>Toca una materia</b> para marcarla Vista (con su nota) o En curso, y ver sus requisitos.</li>
        <li>El color dice cómo vas: <span class="tut-color vista">vista</span>, <span class="tut-color curso">en curso</span>,
          <span class="tut-color disponible">disponible</span>, <span class="tut-color perdida">perdida</span>.</li>
        <li>CBU, electivas y libre elección son <b>bolsas</b> de créditos, no materias fijas.</li>
        ${variasCarreras(app) ? '<li>Arriba cambias entre tus dos carreras.</li>' : ''}
      </ul>`,
  },
  {
    ruta: 'disponibles',
    titulo: 'Disponibles: qué puedes inscribir',
    resaltar: ['.navegacion a[data-ruta="disponibles"]', '#vista > .barra-herramientas'],
    texto: () => `<p>La app revisa los requisitos por ti y separa las materias en:</p>
      <ul>
        <li><b>Puedes inscribir:</b> ya cumples todo.</li>
        <li><b>Junto con su correquisito:</b> si inscribes las dos el mismo semestre.</li>
        <li><b>Bloqueadas:</b> aún te falta algo (al final de la lista).</li>
      </ul>
      <p>El interruptor cuenta lo que estás viendo como aprobado: úsalo para preparar la próxima inscripción.</p>`,
  },
  {
    ruta: 'plan',
    titulo: 'Plan: tus próximos semestres',
    resaltar: ['.navegacion a[data-ruta="plan"]', '#vista > .tarjeta-info'],
    texto: () => `<p>Arma semestre por semestre lo que vas a ver.</p>
      <ul>
        <li>Te avisa si te falta un prerrequisito, si un correquisito quedó en otro semestre o si te pasas de créditos.</li>
        <li>Con <b>+ Cupo</b> reservas créditos de CBU o electivas sin decidir el curso.</li>
      </ul>
      <p class="ayuda">Es opcional: si solo quieres llevar tus notas, no lo necesitas.</p>`,
  },
  {
    ruta: 'avance',
    titulo: 'Avance: tu resumen y tus datos',
    resaltar: ['.navegacion a[data-ruta="avance"]', '#vista > .tarjeta-info.destacado'],
    texto: () => `<ul>
        <li>Tu <b>promedio acumulado</b> y los créditos que llevas en cada carrera.</li>
        <li><b>Otras materias:</b> cursos que no están en el pénsum (CBU, electivas, libre elección).</li>
        <li><b>Mi programa:</b> cambiar de carrera o agregar un doble programa.</li>
        <li><b>Exportar / Importar:</b> tus datos viven <b>solo en este navegador</b>. Exporta una copia de vez en cuando.</li>
      </ul>`,
  },
  {
    titulo: '¿Por dónde empiezo?',
    ruta: 'pensum',
    resaltar: ['#ver-tutorial'],
    texto: () => `<ol>
        <li>En <b>Pénsum</b>, marca las materias que ya viste, con su nota.</li>
        <li>Marca <b>En curso</b> las de este semestre.</li>
        <li>Revisa <b>Disponibles</b> cuando vayas a inscribir.</li>
      </ol>
      <p class="ayuda">Puedes ver este recorrido otra vez con el botón <b>?</b> de arriba.</p>`,
    alTerminar: 'pensum',
  },
];

const variasCarreras = (app) => Object.keys(app.datos?.carreras ?? {}).length > 1;

let paso = 0;
let appActual = null;
let rutaAntes = null; // pestaña donde estaba al abrir el recorrido (para volver si lo salto)

const dialogo = () => document.getElementById('tutorial');

// ---------- HTML ----------

function htmlPaso(app) {
  const p = PASOS[paso];
  const ultimo = paso === PASOS.length - 1;
  const puntos = PASOS.map((_, i) => `<span class="tut-punto${i === paso ? ' actual' : ''}"></span>`).join('');
  return `
    <svg class="tut-velo" aria-hidden="true"><defs><mask id="tut-mascara"></mask></defs>
      <rect width="100%" height="100%" mask="url(#tut-mascara)"></rect></svg>
    <div class="tut-anillos" aria-hidden="true"></div>
    <section class="tut-tarjeta">
      <p class="tut-progreso">Paso ${paso + 1} de ${PASOS.length}</p>
      <h2 id="tut-titulo">${esc(p.titulo)}</h2>
      <div class="tut-texto">${p.texto(app)}</div>
      <div class="tut-puntos" aria-hidden="true">${puntos}</div>
      <div class="tut-botones">
        ${ultimo ? '<span></span>' : '<button type="button" class="boton-texto" data-tut="saltar">Saltar</button>'}
        <span class="botones">
          ${paso > 0 ? '<button type="button" class="boton" data-tut="atras">Atrás</button>' : ''}
          <button type="button" class="boton primario" data-tut="siguiente">${
            ultimo ? '¡Listo!' : paso === 0 ? 'Empezar' : 'Siguiente'
          }</button>
        </span>
      </div>
    </section>`;
}

// ---------- Huecos de luz sobre lo que explico ----------

function objetivos() {
  return (PASOS[paso].resaltar ?? [])
    .map((sel) => document.querySelector(sel))
    .filter((el) => el && el.getClientRects().length);
}

// Rectángulo del elemento, con margen y recortado a la pantalla
function rectangulo(el) {
  const r = el.getBoundingClientRect();
  const m = 6;
  const x = Math.max(r.left - m, 0);
  const y = Math.max(r.top - m, 0);
  const w = Math.min(r.right + m, innerWidth) - x;
  const h = Math.min(r.bottom + m, innerHeight) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function dibujarHuecos() {
  const d = dialogo();
  if (!d?.open) return;
  const rects = objetivos().map(rectangulo).filter(Boolean);
  d.querySelector('#tut-mascara').innerHTML =
    '<rect width="100%" height="100%" fill="#fff"></rect>' +
    rects.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="12" fill="#000"></rect>`).join('');
  d.querySelector('.tut-anillos').innerHTML = rects
    .map((r) => `<span style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px"></span>`)
    .join('');
}

// Lleva a la vista el primer objetivo que está dentro de la página (no la barra de abajo, que es fija)
function acercarObjetivo() {
  const enVista = objetivos().find((el) => el.closest('#vista, .encabezado'));
  if (!enVista) return;
  const r = enVista.getBoundingClientRect();
  const alto = document.querySelector('.encabezado')?.offsetHeight ?? 0;
  if (r.top < 0 || r.top > innerHeight * 0.4) scrollTo({ top: scrollY + r.top - alto - 12, behavior: 'instant' });
}

// ---------- Mostrar un paso ----------

function mostrar() {
  const app = appActual;
  const d = dialogo();
  const { ruta } = PASOS[paso];
  const listo = () => {
    d.innerHTML = htmlPaso(app);
    if (!d.open) d.showModal();
    acercarObjetivo();
    dibujarHuecos();
    d.querySelector('[data-tut="siguiente"]').focus();
  };
  // Cambio de pestaña: espero a que app.js dibuje la vista nueva (su "hashchange" va antes que el mío)
  if (ruta && location.hash.slice(1) !== ruta) {
    addEventListener('hashchange', () => requestAnimationFrame(listo), { once: true });
    location.hash = ruta;
  } else {
    listo();
  }
}

function cerrar(app, irA) {
  const d = dialogo();
  removeEventListener('resize', dibujarHuecos);
  removeEventListener('scroll', dibujarHuecos);
  if (d.open) d.close();
  d.innerHTML = '';
  document.body.classList.remove('en-tutorial');
  app.ui.tutorialVisto = true;
  app.guardarUI();
  const destino = irA ?? rutaAntes;
  if (destino && location.hash.slice(1) !== destino) location.hash = destino;
}

// ---------- Lo que usa app.js ----------

export function abrir(app) {
  if (!app.datos || dialogo().open) return;
  appActual = app;
  paso = 0;
  rutaAntes = location.hash.slice(1) || null;
  document.body.classList.add('en-tutorial');
  addEventListener('resize', dibujarHuecos);
  addEventListener('scroll', dibujarHuecos, { passive: true });
  mostrar();
}

// La primera vez (con el programa ya escogido) se abre solo
export function abrirSiEsPrimeraVez(app) {
  if (!app.ui.tutorialVisto) abrir(app);
}

export function instalar(app) {
  const d = dialogo();
  d.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tut]');
    if (!b) return;
    const que = b.dataset.tut;
    if (que === 'saltar') return cerrar(app);
    if (que === 'atras' && paso > 0) paso--;
    else if (que === 'siguiente') {
      if (paso === PASOS.length - 1) return cerrar(app, PASOS[paso].alTerminar);
      paso++;
    }
    mostrar();
  });
  d.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight') d.querySelector('[data-tut="siguiente"]')?.click();
    else if (ev.key === 'ArrowLeft') d.querySelector('[data-tut="atras"]')?.click();
  });
  // Esc = saltar (y no lo vuelvo a mostrar solo)
  d.addEventListener('cancel', (ev) => {
    ev.preventDefault();
    cerrar(app);
  });
}

export const acciones = {
  'ver-tutorial': (app) => abrir(app),
};

// Para las pruebas
export const pasos = PASOS;
