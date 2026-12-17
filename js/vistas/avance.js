// Vista AVANCE: promedio, créditos por carrera, bolsas, requisitos sin créditos y mis datos.

import * as L from '../logica.js';
import * as almacen from '../almacen.js';
import { esc, barra, aviso, siglas, ETIQUETA_ESTADO } from '../ui.js';
import { TEMAS } from '../tema.js';
import { carrerasDesconocidas } from '../programa.js';
import { recargarLimpio } from './elegir.js';

function tarjetaCarrera(app, car) {
  const p = L.progreso(app.ctx(false), car);
  const pct = Math.round((100 * p.aprobados) / p.total);
  const bolsas = p.bolsas
    .map(
      (b) => `<li><button class="fila-bolsa" data-bolsa="${esc(car.id)}:${esc(b.bolsa.id)}">
        <span>${esc(b.bolsa.nombre)}</span>
        <span class="mini">${barra(b.requeridos, [
          { valor: b.aprobados, clase: 'seg-vista' },
          { valor: b.curso, clase: 'seg-curso' },
        ], `${b.aprobados} de ${b.requeridos}`)}<small>${b.aprobados}/${b.requeridos}</small></span>
      </button></li>`
    )
    .join('');
  return `<section class="tarjeta-info">
    <h2>${esc(car.nombre)} <small>${esc(car.sigla)}</small></h2>
    ${barra(p.total, [
      { valor: p.aprobados, clase: 'seg-vista' },
      { valor: p.curso, clase: 'seg-curso' },
    ], `${p.aprobados} de ${p.total} créditos`)}
    <dl class="cifras">
      <div><dt>Aprobados</dt><dd>${p.aprobados}</dd></div>
      <div><dt>En curso</dt><dd>${p.curso}</dd></div>
      <div><dt>Faltan</dt><dd>${p.faltantes}</dd></div>
      <div><dt>Avance</dt><dd>${pct}%</dd></div>
    </dl>
    <h3>Bolsas de créditos</h3>
    <ul class="lista-limpia">${bolsas}</ul>
  </section>`;
}

// Créditos compartidos del doble programa (por ejemplo, CLE en IELC + ISIS): los mismos cursos para las dos
function tarjetaCompartida(app, ctx, v) {
  const filas = v.materias
    .map((c) => {
      const e = L.estadoDe(ctx, c);
      const en = Object.entries(app.avance.materias[c].bolsas ?? {})
        .filter(([car, b]) => b === v.bolsa && app.datos.carreras[car])
        .map(([id]) => app.datos.carreras[id].sigla);
      return `<li><button class="fila-materia" data-materia="${esc(c)}">
        <span><b>${esc(c)}</b> ${esc(L.nombreDe(ctx, c))} <small>· ${esc(v.bolsa)} en ${esc(en.join(' y '))}</small></span>
        <span class="pastilla est-${e}">${L.creditosDe(ctx, c)} cr · ${ETIQUETA_ESTADO[e]}</span>
      </button></li>`;
    })
    .join('');
  const faltan = Math.max(0, v.requeridos - v.aprobados - v.curso);
  return `<section class="tarjeta-info">
    <h2>${esc(v.nombre ?? v.bolsa)} ${v.completo ? '<span class="pastilla est-vista">Cumplido ✓</span>' : ''}</h2>
    ${barra(v.requeridos, [
      { valor: Math.min(v.aprobados, v.requeridos), clase: 'seg-vista' },
      { valor: Math.min(v.curso, Math.max(0, v.requeridos - v.aprobados)), clase: 'seg-curso' },
    ], `${v.aprobados} de ${v.requeridos} créditos de ${v.nombre ?? v.bolsa}`)}
    <p class="ayuda">${v.aprobados} de ${v.requeridos} créditos aprobados${v.curso ? ` · ${v.curso} en curso` : ''}${
      !v.completo && faltan ? ` · faltan ${faltan}` : ''
    }. ${v.modo === 'suma'
      ? `Es el total entre ${esc(siglas(Object.values(app.datos.carreras)))}: cada carrera pide su parte y un curso que pusiste en las dos cuenta una vez`
      : `Son los mismos cursos para ${esc(siglas(Object.values(app.datos.carreras)))}`}${v.ejemplos ? ` (${esc(v.ejemplos)})` : ''}. Para sumar uno, ábrelo y marca <b>Cuenta como ${esc(v.bolsa)}</b>.</p>
    ${filas ? `<ul class="lista-limpia">${filas}</ul>` : ''}
  </section>`;
}

// Mi programa: qué carreras estudio (y en qué versión), con el botón para cambiarlo
function tarjetaPrograma(app) {
  const nombre = (c) => {
    const info = app.indice?.find((x) => x.id === c.id);
    const car = app.datos.carreras[c.id];
    const version = car?.variante?.id === c.variante ? car.variante.nombre : null;
    return `<li><b>${esc(info?.nombre ?? c.id)}</b>${version && car.variantes.length > 1 ? ` <small>· ${esc(version)}</small>` : ''}</li>`;
  };
  const guardado = app.avance.programa?.carreras ?? [];
  const cargadas = Object.keys(app.datos.carreras);
  const planIntegrado = Object.values(app.datos.carreras)[0]?.planIntegrado;
  const sinAplicar = app.datos.parejaSinAplicar;
  const porDireccion = guardado.map((c) => c.id).join(',') !== cargadas.join(',');
  return `<section class="tarjeta-info">
    <h2>Mi programa</h2>
    <ul class="lista-programa">${guardado.map(nombre).join('')}</ul>
    ${guardado.length > 1 ? '<p class="ayuda">Doble programa: la primera es tu carrera principal.</p>' : ''}
    ${planIntegrado ? `<p class="ayuda">Sigues el plan integrado de las dos carreras: ${planIntegrado.creditosTotales} créditos en total.</p>` : ''}
    ${sinAplicar ? `<p class="ayuda">${esc(sinAplicar.notaVariantes ?? '')}</p>` : ''}
    ${porDireccion ? `<p class="ayuda">Ahora estás viendo ${esc(siglas(Object.values(app.datos.carreras)))} porque la dirección tiene <code>?carreras=</code> (modo prueba); tu programa guardado no cambió.</p>` : ''}
    <button class="boton" data-accion="cambiar-programa">Cambiar programa</button>
  </section>`;
}

export function render(app) {
  const ctx = app.ctx(false);
  const { promedio, creditos } = L.promedio(ctx);
  const reales = L.creditosAprobadosReales(ctx);
  const enCurso = Object.keys(app.avance.materias).filter((c) => L.estadoDe(ctx, c) === 'curso');

  // Alertas
  const alertas = [];
  const reqs = L.requisitosSinCreditos(ctx);
  const rlec = L.estadoDe(ctx, 'RLEC') === 'vista';
  if (reqs.includes('RLEC') && !rlec && reales >= 60)
    alertas.push(`Llevas ${reales} créditos aprobados y aún no tienes el Requisito de Lectura en Inglés: debe cumplirse antes de 80.`);
  const perdidas = Object.keys(app.avance.materias).filter((c) => L.estadoDe(ctx, c) === 'perdida');
  if (perdidas.length) alertas.push(`Materias perdidas por repetir: ${perdidas.join(', ')}.`);

  // Requisitos sin créditos (RLEC, idiomas, examen de clasificación): se marcan aquí porque no
  // siempre están en el pénsum. Solo los que pide alguna de mis carreras.
  const requisitos = reqs
    .map((c) => [c, app.datos.catalogo[c]])
    .map(
      ([c, m]) => `<li><label class="interruptor">
        <input type="checkbox" data-cambio="requisito" data-codigo="${esc(c)}" ${L.estadoDe(ctx, c) === 'vista' ? 'checked' : ''}>
        <span>${esc(m.nombre)}</span></label></li>`
    )
    .join('');

  const sinAsignar = L.sinAsignar(ctx);
  const otras = sinAsignar.length
    ? `<ul class="lista-limpia">${sinAsignar
        .map(
          (c) => `<li><button class="fila-materia" data-materia="${esc(c)}">
            <span><b>${esc(c)}</b> ${esc(L.nombreDe(ctx, c))}</span>
            <span class="pastilla est-${L.estadoDe(ctx, c)}">${ETIQUETA_ESTADO[L.estadoDe(ctx, c)]}</span>
          </button></li>`
        )
        .join('')}</ul>`
    : '';

  const reglasGrado = Object.values(app.datos.carreras)
    .flatMap((car) => car.reglas.filter((r) => r.tipo === 'grado' || r.tipo === 'info').map((r) => ({ car, r })))
    .map(({ car, r }) => `<li><b>${esc(car.sigla)} · ${esc(r.nombre ?? r.id)}:</b> ${esc(r.texto)}</li>`)
    .join('');

  return `
    <section class="tarjeta-info destacado">
      <div class="promedio">
        <span class="valor">${promedio == null ? '—' : promedio.toFixed(2)}</span>
        <span>Promedio acumulado</span>
      </div>
      <dl class="cifras">
        <div><dt>Créditos con nota</dt><dd>${creditos}</dd></div>
        <div><dt>Créditos aprobados</dt><dd>${reales}</dd></div>
        <div><dt>Materias en curso</dt><dd>${enCurso.length}</dd></div>
      </dl>
      <p class="ayuda">El promedio incluye todos los intentos (también las materias perdidas), ponderados por créditos.
        Los créditos aprobados cuentan cada materia una sola vez${
          Object.keys(app.datos.carreras).length > 1 ? ' aunque sirva para las dos carreras' : ''
        }.</p>
    </section>

    ${alertas.length ? `<section class="tarjeta-info alerta"><ul>${alertas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></section>` : ''}

    ${Object.values(app.datos.carreras).map((car) => tarjetaCarrera(app, car)).join('')}

    ${L.verificadoresCompartidos(ctx).map((v) => tarjetaCompartida(app, ctx, v)).join('')}

    ${requisitos ? `<section class="tarjeta-info">
      <h2>Requisitos sin créditos</h2>
      <ul class="lista-limpia">${requisitos}</ul>
    </section>` : ''}

    <section class="tarjeta-info">
      <h2>Otras materias</h2>
      <p class="ayuda">CBU, electivas, libre elección o cursos antiguos (como ESCR-1101) que no están en el pénsum.
        Asígnalas a una bolsa para que cuenten.</p>
      ${otras}
      <button class="boton" data-accion="nueva-materia">Agregar materia</button>
    </section>

    ${tarjetaPrograma(app)}

    <section class="tarjeta-info">
      <h2>Tema de colores</h2>
      <div class="temas" role="group" aria-label="Tema de colores">
        ${TEMAS.map(
          (t) => `<button class="tema-opcion" data-accion="tema" data-valor="${t.id}" aria-pressed="${(app.ui.tema ?? 'azul') === t.id}">
            <span class="tema-muestra" style="--m:${t.marca};--a:${t.acento}" aria-hidden="true"></span>
            <span><b>${esc(t.nombre)}</b>${t.nota ? `<small>${esc(t.nota)}</small>` : ''}</span>
          </button>`
        ).join('')}
      </div>
    </section>

    <section class="tarjeta-info">
      <h2>Mis datos</h2>
      <p class="ayuda">Tu avance se guarda <b>solo en este navegador</b>. Exporta un archivo de vez en cuando como copia de seguridad
        y para pasarlo entre el celular y el computador.</p>
      <div class="botones">
        <button class="boton primario" data-accion="exportar">Exportar</button>
        <button class="boton" data-accion="importar">Importar</button>
        <input type="file" id="archivo-importar" accept="application/json,.json" data-cambio="archivo-importar" hidden>
      </div>
      <button class="boton-texto peligro" data-accion="borrar-todo">Borrar todos mis datos</button>
    </section>

    <details class="tarjeta-info">
      <summary><h2>Requisitos de grado y notas</h2></summary>
      <ul>${reglasGrado}</ul>
    </details>
  `;
}

export const acciones = {
  requisito: (app, el) => {
    const { codigo } = el.dataset;
    app.cambiar((av) => {
      if (el.checked) av.materias[codigo] = { estado: 'vista', intentos: [{ nota: null }] };
      else delete av.materias[codigo];
    });
  },

  exportar: (app) => {
    almacen.exportar(app.avance);
    aviso('Archivo exportado');
  },

  importar: () => document.getElementById('archivo-importar').click(),

  'archivo-importar': async (app, input) => {
    const archivo = input.files[0];
    input.value = '';
    if (!archivo) return;
    try {
      const nuevo = almacen.leerExportado(await archivo.text());
      const desconocidas = carrerasDesconocidas(nuevo.programa, app.indice ?? []);
      if (desconocidas.length) throw new Error(`el archivo es de una carrera que esta versión de la app no tiene (${desconocidas.join(', ')}). Actualiza la app e inténtalo de nuevo.`);
      const n = Object.keys(nuevo.materias).length;
      const tengoAlgo = Object.keys(app.avance.materias).length > 0 || app.avance.tareas?.length > 0;
      if (tengoAlgo && !confirm(`El archivo tiene ${n} materias. Reemplazará TODO tu avance actual en este navegador. ¿Continuar?`)) return;
      const otroPrograma = JSON.stringify(nuevo.programa) !== JSON.stringify(app.avance.programa);
      app.avance = nuevo;
      almacen.guardar(nuevo);
      // Si el archivo trae otras carreras hay que cargar sus pénsums: recargo la app
      if (otroPrograma || app.eligiendo) return recargarLimpio();
      app.render();
      aviso('Datos importados');
    } catch (e) {
      alert(`No se pudo importar: ${e.message}`);
    }
  },

  'borrar-todo': (app) => {
    if (!confirm('¿Borrar TODO tu avance de este navegador (materias, notas, tareas y plan)? No se puede deshacer (salvo que tengas un archivo exportado).')) return;
    app.cambiar((av) => {
      av.materias = {};
      av.tareas = [];
      delete av.plan;
    });
    aviso('Datos borrados');
  },
};
