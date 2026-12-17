# Pénsum — gestor personal de carrera

App web estática (HTML + CSS + JS, sin backend) para llevar el avance en el doble programa
**Ingeniería Electrónica (IELC)** + **Ingeniería de Sistemas (ISIS)** en la Universidad de los Andes.

- Los **datos del pénsum** (públicos) viven en `data/` como JSON.
- **Mis notas y mi avance** se guardan solo en `localStorage` del navegador, nunca en este repo.
  Se pueden exportar/importar como archivo JSON para pasarlos entre celular y computador.

**App:** https://5ebas2804.github.io/mi-pensum/ — se puede instalar en el celular y funciona sin internet.

## Instalar en el celular

- **Android (Chrome):** abrir la dirección → menú ⋮ → *Instalar app* (o *Agregar a la pantalla principal*).
- **iPhone (Safari):** abrir la dirección → botón Compartir → *Agregar a inicio*.

Cada navegador (y la app instalada) guarda **sus propios datos**. Para pasar el avance de un lado a
otro: *Avance → Exportar* en uno y *Avance → Importar* en el otro. Conviene exportar de vez en cuando
como respaldo: los datos viven solo en el navegador.

## Estructura de datos

```
data/
  materias.json        catálogo: cada materia existe UNA sola vez (nombre, créditos, laboratorio)
  equivalencias.json   qué materias se pueden cumplir con otras (códigos viejos, alternos)
  carreras/
    index.json         lista de carreras disponibles (id, nombre, nombreCorto, sigla, archivo)
                       y de parejas con excepciones ("dobles")
    ielc.json          Electrónica (Pre-Cálculo y Cálculo): semestre, área, requisitos, bolsas, reglas
    iele.json          Eléctrica (Pre-Cálculo y Cálculo)
    isis.json          Sistemas (Pre-Cálculo y Cálculo)
    iqui.json          Química (semestres con ciclos 8A/8B)
  dobles/
    ielc+iele.json     doble programa Eléctrica + Electrónica: plan integrado de 9 semestres (solo con Cálculo)
    ielc+isis.json     excepciones del doble programa Electrónica + Sistemas (CLE compartido)
tools/
  validar.mjs          revisa que los datos sean coherentes y genera docs/resumen-pensum.md
  iconos.py            dibuja los íconos de icons/ (python tools/iconos.py, necesita Pillow)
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

- **Cuenta como**: una materia del pénsum se puede asignar además a una bolsa en una carrera (por
  ejemplo Pre-Cálculo, que en ISIS también es la Electiva en Ciencias). Cumple las dos cosas: su
  casilla del pénsum y la bolsa, que sigue exigiendo lo del PDF (Electiva en Ciencias: 3).
- **Libre elección (CLE)** en IELC + ISIS: la auditoría pide 6 créditos y los mismos cursos sirven para
  las dos carreras (regla en `data/dobles/ielc+isis.json`). La pestaña Avance tiene un verificador que
  suma cada curso marcado como CLE una sola vez.
  En cada carrera los CLE suman al total hasta lo que dice su PDF (IELC 3, ISIS 6).
- **Formas de llenar una casilla** (`opcionesDeEntrada` en `js/logica.js`): cualquiera de sus códigos
  (`alternativas`: MATE-2301 o MATE-2303) o una **equivalencia** con otros cursos (ESCR-1101 + ESCR-1102
  en vez de CCOM-1000; `detalle` en `equivalencias.json` da el nombre y los créditos de cada curso). Se
  escoge en la hoja de la materia y en el Plan, para cursos planeados, en curso o vistos. Cada curso
  conserva sus créditos reales (2 + 2) en el semestre y en el promedio; la casilla sigue valiendo lo del
  PDF (3). La casilla está "En curso" cuando todos los cursos de la opción están vistos o en curso.

### Variantes (iniciar con Pre-Cálculo o con Cálculo)

Una carrera puede tener varios programas sugeridos según cómo se empiece. No son carreras
distintas: el archivo de la carrera tiene lo común y, en `variantes`, solo lo que cambia en cada
una. La primera variante es la de por defecto.

```json
"variantes": [
  { "id": "precalculo", "nombre": "Iniciando con Pre-Cálculo", "fuente": "ielc2026pc52.pdf" },
  { "id": "calculo", "nombre": "Iniciando con Cálculo", "fuente": "...",
    "creditosPorSemestre": { "1": 15, "2": 18 },
    "quitar":  ["MATE-1201"],
    "cambiar": { "MATE-1203": { "semestre": 1 } },
    "agregar": [ { "codigo": "XXXX-1000", "semestre": 2, "area": "..." } ],
    "bolsas":  { "CLE": { "creditos": 6, "porSemestre": { "7-8": 6 } } } }
]
```

`js/programa.js` → `resolverCarrera(archivo, variante)` arma la carrera "plana" de siempre, así
`js/logica.js` no sabe que existen variantes. En `bolsas` y `reglas`, `null` quita una y un id
nuevo la agrega. El validador revisa cada variante por separado (`IELC·precalculo`, …).

### Homologaciones: tres capas

1. **Catálogo único** (`materias.json`): el mismo código es la misma materia en todas las carreras
   y cuenta para todas sin hacer nada.
2. **Equivalencias generales** (`equivalencias.json`): valen para cualquier carrera.
3. **Excepciones por pareja** (`data/dobles/<a>+<b>.json`, ids en orden alfabético): solo lo que cambia
   al estudiar esas dos carreras juntas. **Una pareja sin archivo usa las reglas normales de cada
   carrera.** El archivo debe estar en la lista `dobles` de `index.json`: la app nunca pide un archivo
   "a ver si existe" (sin internet, eso haría fallar la carga).

```json
{
  "id": "ielc+isis",
  "carreras": ["ielc", "isis"],
  "nombre": "Doble programa Electrónica + Sistemas",
  "compartidas": [
    { "bolsa": "CLE", "nombre": "Libre elección (CLE)", "creditos": 6, "ejemplos": "deportes, idiomas…",
      "nota": "6 créditos en total; los mismos cursos sirven para las dos carreras." }
  ],
  "cambios": {
    "ielc": { "cambiar": { "XXXX-1000": { "area": "..." } }, "creditosTotales": 140 }
  }
}
```

- `compartidas`: una bolsa con un total para las dos carreras (la tarjeta de Avance suma cada curso
  una sola vez). Con `"modo": "mismos"` (o sin modo) las dos la llenan con los **mismos** cursos (CLE de
  IELC + ISIS). Con `"modo": "suma"` el total es la suma de las dos (Electivas IELE de Eléctrica +
  Electrónica: 8 + 8 = 16).
- `cambios` (opcional): mismo formato que una variante, por carrera; se aplica **después** de la
  variante. El validador vuelve a revisar cada carrera cambiada, en todas las combinaciones de variantes.
- `soloConVariantes` (opcional), con `notaVariantes`: la pareja solo vale si cada carrera está en esa
  versión, por ejemplo `{ "ielc": "calculo", "iele": "calculo" }`. Con otra versión no se aplica nada
  y la pestaña Avance muestra `notaVariantes`.
- `planIntegrado` (opcional): cuando el PDF es un solo plan con las materias de las dos carreras
  (Eléctrica + Electrónica: 9 semestres, 149 créditos). Trae `fuente`, `creditosTotales` y
  `creditosPorSemestre`, que son los de **las dos juntas**. Cada carrera sigue mostrando solo sus
  materias, con su semestre en el plan integrado (`cambios` → `cambiar`), y sus créditos de grado
  (`creditosTotales`). El validador revisa la unión: cada materia una vez (las alternativas como
  IELE-1118 / IELE-1218 son una casilla), cada bolsa una vez y las compartidas en modo `suma` con su total.
  El número de semestres sale de los datos: no hay un "8" fijo en la app.

### Cómo agregar una carrera

1. **Catálogo**: agrega a `data/materias.json` solo las materias que falten (nombre y créditos como en
   el PDF; un laboratorio o taller de 0 créditos va en `laboratorio`, no como materia aparte).
2. **Archivo de la carrera**: copia uno parecido (`iele.json` para una ingeniería de 8 semestres) y
   llénalo desde el PDF: `materias` (semestre, área, requisitos con `co: true` para correquisitos),
   `bolsas` (CBU, electivas, CLE…), `reglas`, `creditosTotales` y `creditosPorSemestre`.
   Lo dudoso va en un campo `nota` (y `"porVerificar": true` en reglas): **nada inventado**.
   Si el semestre se parte en ciclos de 8 semanas, pon `"ciclo": "8A"` o `"8B"` en la materia.
3. **Variantes**: la primera es la de por defecto. Si hay versión con Cálculo, agrégala en `variantes`
   solo con lo que cambia (ver arriba).
4. **Índice**: agrega la línea en `data/carreras/index.json` (`id`, `nombre`, `nombreCorto`, `sigla`,
   `archivo`) y el archivo a `ARCHIVOS` en `sw.js`.
5. **Pareja** (opcional): si un doble programa tiene reglas propias, `data/dobles/<a>+<b>.json` y su
   línea en `dobles`.
6. **Comprobar**: `node tools/validar.mjs` (créditos por semestre y total contra el PDF, códigos,
   variantes, parejas) y `node --test tests/`. Revisa `docs/resumen-pensum.md`.

La pantalla de primera vez y "Cambiar programa" la muestran sola: no hay que tocar código.

### Recorrido de bienvenida (`js/tutorial.js`)

Después de escoger el programa, la app muestra un recorrido de 8 pasos que pasa por cada pestaña,
la resalta y explica qué pregunta responde. Se abre solo **una vez** (queda `tutorialVisto: true` en
`pensum.ui`, las preferencias de la interfaz; también lo ve una vez quien ya usaba la app) y se repite
con el botón **?** del encabezado. Esc o *Saltar* lo cierran. Para cambiar un texto o lo que se
resalta, edita la lista `PASOS`.

## Código de la app

```
index.html            esqueleto: encabezado, <main> donde se dibuja cada vista, navegación inferior
css/estilos.css       estilos (primero celular; modo oscuro automático)
js/app.js             arranque, enrutador por #hash y delegación de eventos
js/datos.js           carga los JSON de data/ (solo las carreras del programa)
js/programa.js        programa (1 o 2 carreras), variantes y combinaciones posibles
js/almacen.js         mi avance en localStorage + exportar/importar
js/logica.js          reglas puras (sin DOM): cumple(), evaluar(), progreso(), promedio()
js/notas.js           calculadora de notas del semestre (acumulada, cuánto necesito) y fechas
js/plan.js            planeador: simula cada periodo futuro y revisa requisitos, créditos y bolsas
js/ui.js              utilidades: escapar HTML, barras, hoja inferior, avisos
js/tema.js            temas de color (azul, amarillo, rojo): solo marca y acento, los colores de estado no cambian
js/tutorial.js        recorrido de bienvenida por las 5 pestañas (sale solo la primera vez; botón ? para repetirlo)
js/vistas/            semestre.js, pensum.js, disponibles.js, plan.js, avance.js y hojas.js (detalle de materia/bolsa)
                      y elegir.js (pantalla "¿Cuál es tu carrera?" y hoja "Cambiar programa")
tests/                pruebas de la lógica con datos inventados
manifest.webmanifest  nombre, colores e íconos para instalar la app
sw.js                 service worker: guarda la app para abrirla sin internet
```

### Sin internet (`sw.js`)

Estrategia **primero la red**: con internet siempre trae la versión más nueva y la guarda; sin
internet (o si tarda más de 4 s) usa la copia guardada. Por eso un cambio subido a GitHub llega
solo la próxima vez que abro la app con internet. `tests/sw.test.mjs` revisa que la lista de
archivos guardados coincida con los archivos reales. En `localhost`/`127.0.0.1` el service worker
no se registra, salvo abriendo la dirección con `?sw`.

### Mi avance (localStorage, clave `pensum.avance`)

```json
{
  "version": 1,
  "programa": { "carreras": [ { "id": "ielc", "variante": "precalculo" }, { "id": "isis", "variante": "precalculo" } ] },
  "materias": {
    "MATE-1203": { "estado": "vista", "intentos": [{ "nota": 2.4 }, { "nota": 3.6 }] },
    "IELE-1002": { "estado": "curso", "intentos": [], "objetivo": 4.0,
                   "evaluaciones": [ { "id": "a1", "nombre": "Parcial 1", "porcentaje": 25, "nota": 3.6 },
                                     { "id": "a2", "nombre": "Quiz 1",    "porcentaje": 10, "nota": null } ] },
    "RLEC":      { "estado": "vista", "intentos": [{ "nota": null }] },
    "LITE-1234": { "estado": "vista", "intentos": [{ "nota": 4.5 }], "nombre": "…", "creditos": 3,
                   "bolsas": { "ielc": "CBU", "isis": "CBU" } }
  },
  "tareas": [ { "id": "t1", "titulo": "Taller 3", "codigo": "IELE-1002", "fecha": "2026-12-10", "hecha": false } ],
  "plan": {
    "limite": 18,
    "periodos": [
      { "id": "p1", "nombre": "2027-1", "intersemestral": false,
        "items": [ { "id": "i1", "codigo": "IELE-1082" },
                   { "id": "i2", "cupo": true, "nombre": "CBU", "creditos": 3, "bolsas": { "ielc": "CBU", "isis": "CBU" } } ] }
    ]
  }
}
```

- `programa`: qué estudio. La primera carrera es la principal; la segunda (opcional) es el doble programa.
  - **Primera vez** (no hay nada guardado): la app muestra la pantalla "¿Cuál es tu carrera?" /
    "¿Tienes doble programa?" (o importar un archivo) y no carga ningún pénsum hasta escoger.
  - **Avance de antes** (sin `programa`): se asume IELC + ISIS con Pre-Cálculo sin preguntar, y el
    texto original queda copiado en `pensum.avance.antes-de-programa`.
  - **Cambiar programa** (Avance › Mi programa) solo reemplaza `programa`: materias, notas, bolsas de
    otras carreras, tareas y plan se quedan; si vuelvo a la carrera de antes, todo aparece como estaba.
  - Si el programa nombra una carrera que ya no está en `index.json`, se vuelve a la pantalla de escoger
    (sin tocar las notas). Importar un archivo de una carrera que la app no tiene da un error claro.
- Pendiente = la materia no aparece. Perdida = vista con última nota < 3.0.
- `intentos` guarda todas las notas: el promedio acumulado las incluye todas.
- `nota: null` = aprobada sin nota (no entra al promedio).
- Las materias que no están en el catálogo llevan `nombre`, `creditos` y a qué bolsa cuentan en cada carrera.
- `evaluaciones` y `objetivo` son opcionales (un avance de antes de la Fase 3 sigue sirviendo).
  `nota: null` en una evaluación = todavía no la tengo.
- Al repetir una materia perdida, sus evaluaciones empiezan de cero; la nota perdida queda en `intentos`.
- `tareas[].fecha` es una fecha local `AAAA-MM-DD`; `codigo: null` = tarea general.

- `plan` es opcional. Un cupo (`cupo: true`) reserva créditos de una bolsa sin decidir el curso.

### Planeador (`js/plan.js`)

No tiene reglas de requisitos propias. Para revisar el periodo *k* arma una **copia** del avance donde
lo que estoy viendo hoy y lo planeado antes de *k* cuenta como aprobado, y lo planeado en *k* como
"en curso" (así valen los correquisitos del mismo periodo). Luego usa `evaluar()`, `cumple()` y
`progreso()` de `logica.js`. La copia nunca se guarda.

Avisa de: requisitos que faltan (y en qué periodo están), correquisitos puestos después, materias
repetidas o ya aprobadas/en curso y periodos que pasan del límite de créditos (no los intersemestrales).

### Notas del semestre (`js/notas.js`)

- **Acumulada** = Σ(nota × %) ÷ Σ(% ya evaluado): cómo voy en lo que ya me calificaron.
- **Necesito** = la menor nota (con 2 decimales) en lo que falta para que la definitiva,
  redondeada a 2 decimales, llegue a 3.00 o a mi objetivo. Lo no registrado cuenta como "falta".
- La definitiva se redondea a 2 decimales (2.995 → 3.00) con tolerancia a errores de coma flotante.
- El "promedio parcial" del semestre es solo una proyección: no entra al promedio acumulado
  hasta que registro la nota final.

## Correr en local

`fetch` no funciona abriendo el archivo directamente (`file://`), hay que servirlo:

```
python -m http.server 8080
```

y abrir http://localhost:8080.

Para probar con otras carreras sin cambiar el programa guardado: `http://localhost:8080/?carreras=isis`,
`?carreras=ielc,isis` o con versión `?carreras=ielc:precalculo`. La primera de la lista es la principal.

Ojo: `python -m http.server` deja que el navegador guarde copias de los archivos. Si después de un
cambio la app se ve rara (mezcla de lo viejo y lo nuevo), recarga con **Ctrl + Shift + R**.

## Publicar

GitHub Pages publica la rama `main` tal cual (sin compilar; `.nojekyll` evita el procesamiento de Jekyll).
Todas las rutas son relativas porque la app vive en `/mi-pensum/`.

## Comprobar

```
node tools/validar.mjs     # coherencia de los datos del pénsum
node --test tests/         # pruebas de la lógica
```
