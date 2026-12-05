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

## Comprobar los datos

```
node tools/validar.mjs
```
