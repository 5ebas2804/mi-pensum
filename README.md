# Pénsum — gestor personal de carrera

App web estática (HTML + CSS + JS, sin backend) para llevar el avance en el doble programa
**Ingeniería Electrónica (IELC)** + **Ingeniería de Sistemas (ISIS)** en la Universidad de los Andes.

- Los **datos del pénsum** (públicos) viven en `data/` como JSON.
- **Mis notas y mi avance** se guardan solo en `localStorage` del navegador, nunca en este repo.
  Se pueden exportar/importar como archivo JSON para pasarlos entre celular y computador.

## Estructura de datos

```
data/
  materias.json        catálogo: cada materia existe UNA sola vez (nombre, créditos, laboratorio)
  equivalencias.json   qué materias se pueden cumplir con otras (códigos viejos, alternos)
  carreras/
    ielc.json          pénsum de Electrónica: semestre, área, requisitos, bolsas y reglas
    isis.json          pénsum de Sistemas
tools/
  validar.mjs          revisa que los datos sean coherentes y genera docs/resumen-pensum.md
```

### Requisitos: "grupos Y de opciones O"

```json
"requisitos": [
  [ { "c": "IELE-1082" } ],
  [ { "c": "IELE-2100" }, { "c": "IELE-2206" } ],
  [ { "c": "MATE-1214", "co": true } ]
]
```

- Hay que cumplir **todos** los grupos (Y).
- Dentro de un grupo basta **una** opción (O).
- `"co": true` = correquisito: vale si ya la viste **o** si la inscribes el mismo semestre.
- Un código que empieza por `@` (por ejemplo `@NIVEL2`) es una regla especial definida en `reglas`.

### Bolsas

CBU, CLE, electivas, etc. no son materias sino **cupos de créditos**. Cada carrera define sus
bolsas con los créditos que exige y cómo se reparten por semestre (`porSemestre`).

## Código de la app

```
index.html            esqueleto: encabezado, <main> donde se dibuja cada vista, navegación inferior
css/estilos.css       estilos (primero celular; modo oscuro automático)
js/app.js             arranque, enrutador por #hash y delegación de eventos
js/datos.js           carga los JSON de data/
js/almacen.js         mi avance en localStorage + exportar/importar
js/logica.js          reglas puras (sin DOM): cumple(), evaluar(), progreso(), promedio()
js/ui.js              utilidades: escapar HTML, barras, hoja inferior, avisos
js/vistas/            pensum.js, disponibles.js, avance.js y hojas.js (detalle de materia/bolsa)
tests/                pruebas de la lógica con datos inventados
```

### Mi avance (localStorage, clave `pensum.avance`)

```json
{
  "version": 1,
  "materias": {
    "MATE-1203": { "estado": "vista", "intentos": [{ "nota": 2.4 }, { "nota": 3.6 }] },
    "IELE-1002": { "estado": "curso", "intentos": [] },
    "RLEC":      { "estado": "vista", "intentos": [{ "nota": null }] },
    "LITE-1234": { "estado": "vista", "intentos": [{ "nota": 4.5 }], "nombre": "…", "creditos": 3,
                   "bolsas": { "ielc": "CBU", "isis": "CBU" } }
  }
}
```

- Pendiente = la materia no aparece. Perdida = vista con última nota < 3.0.
- `intentos` guarda todas las notas: el promedio acumulado las incluye todas.
- `nota: null` = aprobada sin nota (no entra al promedio).
- Las materias que no están en el catálogo llevan `nombre`, `creditos` y a qué bolsa cuentan en cada carrera.

## Correr en local

`fetch` no funciona abriendo el archivo directamente (`file://`), hay que servirlo:

```
python -m http.server 8080
```

y abrir http://localhost:8080.

## Comprobar

```
node tools/validar.mjs     # coherencia de los datos del pénsum
node --test tests/         # pruebas de la lógica
```
