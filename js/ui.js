// Utilidades de interfaz compartidas por todas las vistas.

// Escapa texto antes de meterlo en HTML (los nombres de materias que yo escribo podrían tener < o &).
export function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const formatoNota = (n) => (typeof n === 'number' ? n.toFixed(2) : 'Sin nota');

export const ETIQUETA_ESTADO = {
  vista: 'Vista',
  curso: 'En curso',
  perdida: 'Perdida',
  pendiente: 'Pendiente',
};

export const ETIQUETA_DISPONIBILIDAD = {
  disponible: 'Disponible',
  correquisito: 'Con correquisito',
  bloqueada: 'Bloqueada',
};

// "IELC y ISIS" / "IELC" a partir de una lista de carreras
export const siglas = (carreras, union = ' y ') => carreras.map((c) => c.sigla).join(union);

// Barra de progreso: segmentos [{ valor, clase }] sobre un total
export function barra(total, segmentos, etiqueta = '') {
  const partes = segmentos
    .filter((s) => s.valor > 0)
    .map((s) => `<span class="barra-seg ${s.clase}" style="width:${(100 * s.valor) / total}%"></span>`)
    .join('');
  return `<div class="barra" role="img" aria-label="${esc(etiqueta)}">${partes}</div>`;
}

// ---------- Hoja inferior (bottom sheet) con <dialog> ----------
const hoja = () => document.getElementById('hoja');

export function abrirHoja(html) {
  const d = hoja();
  d.querySelector('.hoja-contenido').innerHTML = html;
  if (!d.open) d.showModal();
  d.querySelector('.hoja-contenido').scrollTop = 0;
}

// La app se registra aquí para enterarse EN EL ACTO de que la hoja se cerró.
// No basta con el evento "close" del <dialog>: llega después (o nunca, si la página no se está pintando),
// y mientras tanto un render() volvería a abrir la hoja.
let alCerrar = () => {};
export function alCerrarHoja(fn) {
  alCerrar = fn;
}

export function cerrarHoja() {
  alCerrar();
  const d = hoja();
  if (d.open) d.close();
}

export function hojaAbierta() {
  return hoja().open;
}

// ---------- Avisos breves (toast) ----------
let temporizador;
export function aviso(texto) {
  const t = document.getElementById('aviso');
  t.textContent = texto;
  t.classList.add('visible');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => t.classList.remove('visible'), 2600);
}
