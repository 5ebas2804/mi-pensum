// Vista PÉNSUM: todas las materias de una carrera por semestre, coloreadas según mi avance.

import * as L from '../logica.js';
import { esc, barra, siglas, ETIQUETA_ESTADO } from '../ui.js';
import { calcularNotas } from '../notas.js';
import { numeroDeSemestres } from '../programa.js';

// Con una sola carrera no hay nada que escoger: no se muestra
export function selectorCarrera(app, valorActual, accion, incluirAmbas = false) {
  if (Object.keys(app.datos.carreras).length < 2) return '';
  const opciones = [
    ...(incluirAmbas ? [['ambas', 'Ambas']] : []),
    ...Object.values(app.datos.carreras).map((c) => [c.id, c.sigla]),
  ];
  return `<div class="segmentado-botones" role="group" aria-label="Carrera">
    ${opciones
      .map(
        ([v, t]) =>
          `<button data-accion="${accion}" data-valor="${v}" aria-pressed="${v === valorActual}">${esc(t)}</button>`
      )
      .join('')}
  </div>`;
}

// Estado visible de una entrada del pénsum (puede cumplirse por alternativa, equivalencia o bloque)
function estadoEntrada(ctx, car, entrada) {
  const conRegistro = L.codigosDeEntrada(entrada).find((c) => ctx.avance.materias[c]);
  if (L.cumple(ctx, car, entrada.codigo)) {
    if (conRegistro && L.estadoDe(ctx, conRegistro) === 'vista')
      return { estado: 'vista', nota: L.ultimaNota(ctx.avance.materias[conRegistro]), codigo: conRegistro };
    return { estado: 'vista', homologada: true };
  }
  // En curso por otro curso que la cubre (ESCR-1101 + ESCR-1102 en vez de CCOM-1000)
  if (L.enCurso(ctx, car, entrada.codigo) && !(conRegistro && L.estadoDe(ctx, conRegistro) === 'curso')) return { estado: 'curso' };
  if (conRegistro)
    return { estado: L.estadoDe(ctx, conRegistro), nota: L.ultimaNota(ctx.avance.materias[conRegistro]), codigo: conRegistro };
  return { estado: 'pendiente' };
}

function tarjetaMateria(app, car, entrada) {
  const ctx = app.ctx(false);
  const { estado, nota, homologada, codigo } = estadoEntrada(ctx, car, entrada);
  const cat = app.datos.catalogo[codigo ?? entrada.codigo]; // si ya escogí MATE-2303, la tarjeta es de MATE-2303
  const conMateria = L.carrerasConMateria(app.datos, entrada.codigo);
  const compartida = conMateria.length > 1;
  const tambien = L.bolsaDeEntrada(ctx, car, entrada); // además llena una bolsa en esta carrera

  let pie;
  if (estado === 'vista') pie = homologada ? 'Homologada' : typeof nota === 'number' ? nota.toFixed(2) : cat?.tipo === 'requisito' ? 'Cumplido' : 'Aprobada';
  else if (estado === 'perdida') pie = `Perdida · ${nota.toFixed(2)}`;
  else if (estado === 'curso') {
    const acumulada = calcularNotas(ctx.avance.materias[codigo]?.evaluaciones ?? []).acumulada;
    pie = acumulada == null ? 'En curso' : `En curso · ${acumulada.toFixed(2)}`;
  }
  else if (cat?.tipo === 'requisito') pie = 'Pendiente';
  else {
    const ev = L.evaluar(app.ctx(app.ui.contarCurso), car, entrada.codigo);
    pie = ev.estado === 'bloqueada' ? 'Pendiente' : ev.estado === 'disponible' ? 'Disponible' : 'Con correquisito';
  }
  const disponible = estado === 'pendiente' && (pie === 'Disponible' || pie === 'Con correquisito');
  if (tambien) pie = `${pie} · también ${tambien}`;

  return `<button class="tarjeta est-${estado}${disponible ? ' es-disponible' : ''}${cat?.tipo === 'requisito' ? ' es-requisito' : ''}"
      data-materia="${esc(entrada.codigo)}" aria-label="${esc(`${entrada.codigo} ${cat?.nombre}: ${ETIQUETA_ESTADO[estado]}`)}">
    <span class="t-fila"><span class="t-codigo">${esc(codigo ?? L.codigosDeEntrada(entrada).join(' / '))}</span><span class="t-cr">${cat?.creditos ?? 0}</span></span>
    <span class="t-nombre">${esc(cat?.nombre ?? entrada.codigo)}</span>
    <span class="t-fila"><span class="t-pie">${esc(pie)}</span>${compartida ? `<span class="t-ambas" title="Cuenta en ${esc(siglas(conMateria))}">${esc(siglas(conMateria, '+'))}</span>` : ''}</span>
  </button>`;
}

function tarjetaBolsa(car, info, clave) {
  const b = info.bolsa;
  const etiqueta = clave.includes('-') ? `Sem ${clave.replace('-', '–')}` : '';
  return `<button class="tarjeta tarjeta-bolsa${info.aprobados >= info.requeridos ? ' est-vista' : ''}" data-bolsa="${esc(car.id)}:${esc(b.id)}">
    <span class="t-fila"><span class="t-codigo">${esc(b.id)}</span><span class="t-cr">${b.porSemestre[clave]}</span></span>
    <span class="t-nombre">${esc(b.nombre)}</span>
    <span class="t-fila"><span class="t-pie">${info.aprobados}/${info.requeridos} cr</span>${etiqueta ? `<span class="t-ambas">${etiqueta}</span>` : ''}</span>
  </button>`;
}

export function render(app) {
  const car = app.datos.carreras[app.ui.carrera] ?? Object.values(app.datos.carreras)[0];
  const prog = L.progreso(app.ctx(false), car);
  const pct = Math.round((100 * prog.aprobados) / prog.total);

  // Doble programa con plan integrado: los créditos de cada semestre son los de las dos carreras
  const pi = car.planIntegrado;
  const integrado = pi
    ? `<p class="ayuda">Plan integrado del ${esc(pi.nombre.replace(/^Doble programa/, 'doble programa'))}: ${numeroDeSemestres(car)} semestres y ${pi.creditosTotales} créditos entre las dos. Aquí ves solo las materias de ${esc(car.sigla)}; los créditos de cada semestre son los del plan integrado.</p>`
    : '';
  let semestres = '';
  for (let s = 1, n = numeroDeSemestres(car); s <= n; s++) {
    const materias = car.materias.filter((m) => m.semestre === s).map((m) => tarjetaMateria(app, car, m));
    // Bolsas de este semestre; las de rango ("7-8") se muestran en el primer semestre del rango
    const bolsas = prog.bolsas.flatMap((info) =>
      Object.keys(info.bolsa.porSemestre)
        .filter((k) => Number(k.split('-')[0]) === s)
        .map((k) => tarjetaBolsa(car, info, k))
    );
    // Semestre sin nada propio (IELC en el 9.º del plan integrado): digo dónde quedó lo que va aquí
    if (!materias.length && !bolsas.length) {
      const rango = prog.bolsas
        .flatMap((info) => Object.keys(info.bolsa.porSemestre).map((k) => [info.bolsa, k.split('-').map(Number)]))
        .find(([, [a, z]]) => z && a < s && s <= z);
      materias.push(`<p class="ayuda">Ninguna materia de ${esc(car.sigla)} en este semestre${
        rango ? `. ${esc(rango[0].nombre)} (semestres ${rango[1].join('–')}) está en el semestre ${rango[1][0]}` : ''
      }.</p>`);
    }
    const aprobadosSem = car.materias
      .filter((m) => m.semestre === s && L.cumple(app.ctx(false), car, m.codigo))
      .reduce((t, m) => t + (app.datos.catalogo[m.codigo]?.creditos ?? 0), 0);
    semestres += `
      <section class="semestre">
        <h2>Semestre ${s} <small>${car.creditosPorSemestre[s]} cr${car.planIntegrado ? ' entre las dos' : ''}${aprobadosSem ? ` · ${aprobadosSem} aprobados` : ''}</small></h2>
        <div class="rejilla">${materias.join('')}${bolsas.join('')}</div>
      </section>`;
  }

  return `
    <div class="barra-herramientas">
      ${selectorCarrera(app, car.id, 'carrera')}
    </div>
    <div class="resumen-carrera">
      <p><strong>${esc(car.nombre)}</strong></p>
      ${integrado}
      ${barra(prog.total, [
        { valor: prog.aprobados, clase: 'seg-vista' },
        { valor: prog.curso, clase: 'seg-curso' },
      ], `${prog.aprobados} de ${prog.total} créditos`)}
      <p class="ayuda">${prog.aprobados} de ${prog.total} créditos (${pct}%)${prog.curso ? ` · ${prog.curso} en curso` : ''}</p>
    </div>
    <ul class="leyenda" aria-label="Leyenda">
      <li class="est-vista">Vista</li><li class="est-curso">En curso</li><li class="est-perdida">Perdida</li>
      <li class="es-disponible">Disponible</li><li class="est-pendiente">Pendiente</li>
    </ul>
    ${semestres}
    <p class="ayuda centro">Toca una materia para marcarla o ver sus requisitos.</p>
  `;
}

export const acciones = {
  carrera: (app, el) => app.cambiarUI({ carrera: el.dataset.valor }),
};
