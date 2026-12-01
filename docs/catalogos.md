# Catálogos (INBAL-284)

Autores, Técnicas, Disciplinas y Periodos se administran en el panel, sección **Catálogos**
(solo administradores). Cada término tiene una **clave** del INBAL (AUT-00001, TEC-00001,
DIS-0001, PER-0001) que no cambia, un nombre, variantes y la marca de activo.

## Cómo se relacionan con las obras

- La obra guarda la relación con el término (`autorCat`, `tecnicaCat`, `disciplinaCat`,
  `periodoCat`) y una copia del nombre en `autor`, `tecnica`, `disciplina` y `periodo`. El
  sitio, el buscador y los filtros leen esa copia.
- Corregir el nombre de un término actualiza la copia en todas sus obras y su índice de
  búsqueda.
- **Desactivar** un término (INBAL-326): al desmarcar "Activo" el panel muestra cuántas fichas
  de obra lo usan y pide confirmación; al guardar deja de ofrecerse para nuevas asignaciones.
  Las fichas que lo tienen lo conservan en el panel y en el sitio, se pueden guardar sin
  cambiarlo y en el panel lo muestran con la etiqueta «Inactivo» (el público no la ve). Ni el
  panel, ni la API, ni la carga de Excel lo asignan a otra obra. Reactivarlo vuelve a
  permitirlo sin tocar las fichas.
- **Sustituir en las fichas vinculadas** (acción aparte de desactivar): en el término se elige
  un valor activo del mismo catálogo y se pulsa el botón; el panel muestra origen, destino y
  fichas afectadas, y solo al confirmar las fichas pasan al destino
  (`POST /api/<catálogo>/:id/sustituir`). El origen no se desactiva ni se borra: si ya no debe
  usarse, se desactiva aparte. Guardar el término nunca mueve fichas.
- No se puede eliminar un término que tenga fichas, tampoco si están en la papelera; el aviso
  dice cuántas.
- En el panel, Técnica y Disciplina son obligatorias. Una obra vieja con un valor que aún no
  está en el catálogo se puede seguir guardando; ese valor se ve de solo lectura con el aviso
  "Registrado sin catálogo".
- Tipo de obra pasó a ser Disciplina (así lo llama el INBAL). El campo `tipo` se conserva
  pero ya no se captura ni se muestra.

## Cargar o actualizar los catálogos

```
cd web
npm run importar:catalogos -- <carpeta>            # prueba: solo cuenta
npm run importar:catalogos -- <carpeta> escribir   # guarda
```

La carpeta lleva `Catalogo_AUTOR.xlsx`, `Catalogo_TECNICA.xlsx`, `Catalogo_DISCIPLINA.xlsx`
y `Catalogo_PERIODO.xlsx` con dos columnas: ID y nombre. Se puede correr cada vez que llegue
una versión nueva:

- crea los términos nuevos y renombra los que cambiaron (por clave); no borra nada;
- liga las obras cuyo valor coincide con un término o una variante, sin contar acentos ni
  mayúsculas, y les pone el nombre del catálogo;
- en Periodos, el orden del archivo es el orden del filtro del sitio;
- deja en `web/reportes/catalogos-*.csv` los valores de obras sin término (pendientes de
  normalizar) y los nombres repetidos dentro de cada catálogo.

Después de `importar:excel` conviene correr `importar:catalogos` para ligar las obras nuevas.

### Periodos desde la fecha (INBAL-356)

El filtro Período del sitio sale del término del catálogo de cada obra, no del texto. La base
final no trae columna de periodo; solo la fecha, que a veces es un periodo del catálogo
("Siglo XIX", "Novohispano", "ca. Finales del siglo XVII"). Para ligar esas obras:

```bash
npm run ligar:periodos                     # prueba: solo cuenta
npm run ligar:periodos -- escribir         # guarda
npm run ligar:periodos -- escribir limpiar # además borra los periodos viejos fuera del catálogo
```

Solo toca obras sin periodo y solo con coincidencia exacta: un año (1965) no se convierte en
siglo. Se puede repetir. La carga de Excel hace lo mismo al dar de alta una obra sin columna
Periodo.

Acervos sigue en su colección actual; su catálogo se ajusta cuando el INBAL confirme la
lista definitiva y sus siglas. Fondos queda fuera hasta que los museos los definan.
