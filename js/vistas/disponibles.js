// Vista DISPONIBLES: qué puedo inscribir el próximo semestre y qué está bloqueado (y por qué).

import * as L from '../logica.js';
import { esc, ETIQUETA_DISPONIBILIDAD } from '../ui.js';
import { selectorCarrera } from './pensum.js';

const ORDEN = { disponible: 0, correquisito: 1, bloqueada: 2 };

// Une las materias pendientes de las carreras del filtro (una o todas). Una materia compartida aparece una vez,
// con su evaluación en cada carrera (los requisitos pueden ser distintos, p. ej. IIND-2401).
function reunir(app) {
  const ctx = app.ctx(app.ui.contarCurso);
  const una = app.datos.carreras[app.ui.filtro];
  const carreras = una ? [una] : Object.values(app.datos.carreras);
  const porCodigo = new Map();
  for (const car of carreras) {
    for (const p of L.pendientesConEvaluacion(ctx, car)) {
      const clave = L.claveDeEntrada(p.entrada);
      const item = porCodigo.get(clave) ?? { entrada: p.entrada, semestre: 99, porCarrera: [] };
      item.semestre = Math.min(item.semestre, p.entrada.semestre);
      item.porCarrera.push({ car, ev: p });
      porCodigo.set(clave, item);
    }
  }
  const items = [...porCodigo.values()].map((it) => ({
    ...it,
    mejor: it.porCarrera.reduce((m, x) => (ORDEN[x.ev.estado] < ORDEN[m] ? x.ev.estado : m), 'bloqueada'),
  }));
  items.sort((a, b) => a.semestre - b.semestre || a.entrada.codigo.localeCompare(b.entrada.codigo));
  return { ctx, items, carreras };
}

function motivo(app, ctx, car, f) {
  if (f.grupo.some((o) => o.c.startsWith('@'))) {
    const n = f.detalle?.length;
    return `${esc(f.texto ?? 'Regla especial')}${n ? ` (faltan ${n})` : ''}`;
  }
  const ops = f.grupo.map((o) => `<b>${esc(o.c)}</b> ${esc(L.nombreDe(ctx, o.c))}`).join(' o ');
  const regla = f.regla ? ` <small>(${esc(f.regla.nombre ?? f.regla.id)})</small>` : '';
  return `${ops}${f.grupo.every((o) => o.co) ? ' <small>(correquisito)</small>' : ''}${regla}`;
}

// Cupos que también se cubren con otras materias (bloque de física de ISIS)
function pistasBloque(car, codigo) {
  return car.reglas
    .filter((r) => r.tipo === 'bloque' && r.cubre.includes(codigo))
    .map((r) => `${r.nombre ?? r.id}: también se cubre con ${r.de.filter((c) => !r.cubre.includes(c)).join(' o ')}`);
}

// Equivalencias: CCOM-1000 también se cubre con ESCR-1101 + ESCR-1102
const pistasEquivalencia = (datos, entrada) =>
  L.opcionesDeEntrada(datos, entrada)
    .filter((o) => o.eq)
    .map((o) => `También se cubre con ${o.codigos.join(' + ')}`);

function tarjeta(app, ctx, it, mostrarCarreras) {
  const cat = app.datos.catalogo[it.entrada.codigo];
  const detalle = it.porCarrera
    .map(({ car, ev }) => {
      const etiqueta = mostrarCarreras ? `<span class="pastilla disp-${ev.estado}">${esc(car.sigla)}: ${ETIQUETA_DISPONIBILIDAD[ev.estado]}</span>` : '';
      const lineas = [
        ...ev.faltan.map((f) => `<li class="falta">Falta: ${motivo(app, ctx, car, f)}</li>`),
        ...ev.correquisitos.map((c) => `<li class="co">Inscribir junto con: <b>${esc(c.opciones.join(' o '))}</b></li>`),
        ...ev.avisos.map((a) => `<li class="aviso-regla">⚠ ${esc(a)}</li>`),
        ...pistasBloque(car, it.entrada.codigo).map((t) => `<li class="pista">ⓘ ${esc(t)}</li>`),
      ].join('');
      return etiqueta || lineas ? `<div class="motivos">${etiqueta}${lineas ? `<ul>${lineas}</ul>` : ''}</div>` : '';
    })
    .join('');
  const perdida = L.codigosDeEntrada(it.entrada).some((c) => L.estadoDe(ctx, c) === 'perdida');
  return `<li>
    <button class="item-disponible disp-${it.mejor}" data-materia="${esc(it.entrada.codigo)}">
      <span class="t-fila">
        <span><b>${esc(L.codigosDeEntrada(it.entrada).join(' / '))}</b> · sem ${it.semestre}${perdida ? ' · <span class="txt-perdida">repetir</span>' : ''}</span>
        <span class="t-cr">${cat?.creditos ?? 0} cr</span>
      </span>
      <span class="t-nombre">${esc(cat?.nombre ?? it.entrada.codigo)}</span>
      ${detalle}
      ${pistasEquivalencia(app.datos, it.entrada).map((t) => `<small class="pista">ⓘ ${esc(t)}</small>`).join('')}
    </button>
  </li>`;
}

export function render(app) {
  const { ctx, items, carreras } = reunir(app);
  const mostrarCarreras = carreras.length > 1;
  const grupos = { disponible: [], correquisito: [], bloqueada: [] };
  for (const it of items) grupos[it.mejor].push(it);

  // Etiqueta por carrera solo si la materia está en ambas y su estado difiere (p. ej. IIND-2401)
  const difiere = (it) => new Set(it.porCarrera.map((x) => x.ev.estado)).size > 1;
  const lista = (arr) => `<ul class="lista-limpia">${arr.map((it) => tarjeta(app, ctx, it, mostrarCarreras && difiere(it))).join('')}</ul>`;
  const creditos = (arr) => arr.reduce((t, it) => t + (app.datos.catalogo[it.entrada.codigo]?.creditos ?? 0), 0);

  // Bolsas que aún faltan, para no olvidarlas al armar el semestre
  const bolsas = carreras
    .map((car) => {
      const faltan = L.progreso(app.ctx(false), car).bolsas.filter((b) => b.aprobados + b.curso < b.requeridos);
      if (!faltan.length) return '';
      return `<li>${carreras.length > 1 ? `<b>${esc(car.sigla)}:</b> ` : ''}${faltan
        .map((b) => `<button class="enlace" data-bolsa="${esc(car.id)}:${esc(b.bolsa.id)}">${esc(b.bolsa.id)} ${b.requeridos - b.aprobados - b.curso} cr</button>`)
        .join(', ')}</li>`;
    })
    .join('');

  return `
    <div class="barra-herramientas">
      ${selectorCarrera(app, app.ui.filtro, 'filtro', true)}
      <label class="interruptor">
        <input type="checkbox" data-cambio="contar-curso" ${app.ui.contarCurso ? 'checked' : ''}>
        <span>Contar lo que estoy viendo como aprobado</span>
      </label>
    </div>

    <section class="seccion">
      <h2>Puedes inscribir <small>${grupos.disponible.length} materias · ${creditos(grupos.disponible)} cr</small></h2>
      ${grupos.disponible.length ? lista(grupos.disponible) : '<p class="ayuda">Nada disponible por ahora.</p>'}
    </section>

    ${
      grupos.correquisito.length
        ? `<section class="seccion">
            <h2>Junto con su correquisito <small>${grupos.correquisito.length}</small></h2>
            <p class="ayuda">Se pueden inscribir si inscribes también la materia indicada el mismo semestre.</p>
            ${lista(grupos.correquisito)}
          </section>`
        : ''
    }

    ${bolsas ? `<section class="seccion"><h2>Bolsas por completar</h2><ul class="lista-limpia bolsas-faltan">${bolsas}</ul></section>` : ''}

    <details class="seccion">
      <summary><h2>Bloqueadas <small>${grupos.bloqueada.length}</small></h2></summary>
      ${lista(grupos.bloqueada)}
    </details>
  `;
}

export const acciones = {
  filtro: (app, el) => app.cambiarUI({ filtro: el.dataset.valor }),
  'contar-curso': (app, el) => app.cambiarUI({ contarCurso: el.checked }),
};
