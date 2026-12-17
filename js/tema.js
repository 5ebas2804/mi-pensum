// Temas de color: solo cambian los colores de la marca (encabezado) y de acento (botones,
// pestaña activa, enlaces). Los colores de estado (vista, en curso, perdida, disponible) NO
// cambian: tienen significado y deben verse igual en todos los temas.
//
// El tema se guarda en las preferencias de la interfaz (pensum.ui → tema). index.html lo aplica
// con un script corto en <head> antes de pintar, para que no se vea un instante el tema azul.

export const TEMAS = [
  { id: 'azul', nombre: 'Azul', nota: 'el de siempre', marca: '#1e3a5f', acento: '#2f6fde' },
  { id: 'amarillo', nombre: 'Amarillo', nota: 'con blanco', marca: '#f6c90e', acento: '#a16207' },
  { id: 'rojo', nombre: 'Rojo', nota: '', marca: '#9b1c1c', acento: '#c62828' },
];

const temaValido = (id) => TEMAS.find((t) => t.id === id) ?? TEMAS[0];

// Pone el tema en <html data-tema="…"> y ajusta el color de la barra del navegador en el celular
export function aplicarTema(id) {
  const t = temaValido(id);
  if (t.id === 'azul') delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = t.id;
  const oscuro = matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    getComputedStyle(document.documentElement).getPropertyValue('--marca').trim() || (oscuro ? '#0b1422' : t.marca)
  );
}

export const acciones = {
  tema: (app, el) => {
    aplicarTema(el.dataset.valor);
    app.cambiarUI({ tema: temaValido(el.dataset.valor).id });
  },
};
