# Importador del Excel de SIGROPAM

```bash
cd web
npm run importar:excel                      # prueba: valida y deja el reporte, no escribe
npm run importar:excel -- escribir          # guarda en la base; las obras nuevas quedan ocultas
npm run importar:excel -- escribir publicar # además publica las nuevas (menos CENCROPAM)
npm run importar:excel -- otro.xlsx escribir
```

Las opciones son palabras sueltas, sin `--`: `payload run` se come las opciones.
Por omisión lee `datos/9_grandes_SIGROPAM.xlsx`. Cada corrida deja un CSV en
`web/reportes/` (ignorado por git) con una fila por error, aviso, duplicado o
baja.

## Qué hace con cada fila

Las reglas están en `web/src/lib/importar/sigropam.ts` y sus pruebas en
`web/tests/int/sigropam.int.spec.ts`.

| Campo | Regla |
|---|---|
| No. SIGROPAM | Llave. Si se repite en el archivo, gana la primera fila |
| Autor | `OROZCO, JOSÉ CLEMENTE, 1883-1949` pasa a `José Clemente Orozco`; el año de muerte se guarda |
| Título | Tal cual (en mayúsculas) hasta que Vania decida si se corrigen |
| Fecha | Texto para mostrar y años para filtrar: rangos (`1952L1956`, `38-39`), `ca.`, siglos (`S XIX` = 1801-1900) y fechas completas. Lo que no reconoce se guarda como texto con aviso |
| Medidas | Alto, ancho y profundidad de la obra; si no hay, las del soporte. Marco y base no |
| Técnica | `LÁPIZ/PAPEL` pasa a `Lápiz sobre papel`, con acentos corregidos |
| Tipo | Por disciplina (obra gráfica, estampa → Grabado; caballete, mural → Pintura). Obra gráfica con técnica de dibujo → Dibujo. `DOCUMENTAL`, `MIXTA` y vacías quedan sin tipo con aviso |
| Periodo | Por año: antes de 1821 Colonial, hasta 1900 Siglo XIX, hasta 1950 Moderno, después Contemporáneo. "Siglo XX" usa los 40 años del autor |
| Acervo | Los 18 nombres del Excel van a los 21 acervos del CMS. `BAJA DEL ACERVO INBAL` se descarta |
| Derechos | Muerte del autor + 100 años antes de este año: libre; si no, restringida (la obra se publica sin imagen) |
| Localización, Observaciones | Se guardan solo para el panel; la API pública no las devuelve |

## Al actualizar una obra que ya existe

- Si vino del Excel y nadie la editó en el panel, se reemplaza su ficha.
- Si vino del prototipo o alguien la editó, solo se llena lo que falta y los
  datos internos.
- Nunca cambia la imagen, los derechos ni si está publicada.

Al terminar vincula cada acervo con sus obras para que `/acervos/<slug>` las
muestre.

## Primera corrida (6 oct 2026, base local)

2,709 filas: 2,676 obras nuevas (ocultas), 22 del prototipo completadas, 10 bajas,
1 duplicado, 0 errores. Avisos: 47 sin medidas, 21 sin tipo, 1 fecha (`31/05`).

## Carga desde el panel (INBAL-294)

En **Obras > Importar Excel** (`/admin/importar-obras`) quien crea y modifica fichas
carga un Excel sin pasar por la terminal: editor y responsable de acervo en su acervo, y el
superadministrador en todos. El administrador de contenidos no edita fichas y no ve la
opción; un editor sin acervo asignado tampoco. Usa las mismas reglas de lectura que este
importador (`normalizarFila` en `src/lib/importar/sigropam.ts`) y además valida contra
los catálogos (docs/catalogos.md).

**Pasos.** Descargar la plantilla, llenarla, elegir el archivo, revisar la vista previa
y confirmar. Cancelar antes de confirmar no cambia nada.

**Plantilla.** Hoja Obras con los encabezados en el orden de la ficha (obligatorios en
verde: No. SIGROPAM, Título, Autor, Fecha de creación, Técnica, Disciplina, Acervo;
opcionales: Periodo, Dimensiones, Medida, Vida del autor, Descripción pública, Fondo o
colección, Localización, Observaciones), una hoja de instrucciones y los valores
admitidos de Acervos (solo el del usuario; todos para el superadministrador), Autores,
Técnicas, Disciplinas y Periodos.
También se acepta un Excel de SIGROPAM con sus encabezados (`No_Sigropam`, `Autor(es)`,
`Fecha`...). Las columnas que no se reconocen se ignoran y se avisan.

**Validación, antes de cambiar nada.** Estructura (columnas obligatorias, repetidas),
obligatorios por fila, No. SIGROPAM numérico y sin repetir en el archivo, acervo
reconocido y asignado al usuario, y Autor, Técnica, Disciplina y Periodo dentro de su
catálogo (por nombre o variante, sin acentos ni mayúsculas; "ÓLEO/TELA" se lee como
"Óleo sobre tela" y "APELLIDO, NOMBRE, 1883-1949" como "Apellido, Nombre"). Un término
desactivado solo vale si la obra ya lo tiene. Una obra existente de un acervo ajeno no
se toca: quien no la ve recibe un error en esa fila, sin datos de la obra.

**Errores del archivo y errores en los datos (INBAL-310).** Si el archivo no abre, no
tiene la fila de encabezados o le faltan columnas obligatorias, la pantalla lo dice como
error del archivo ("no se revisó ninguna fila"), con la hoja y qué agregar. Los errores en
los datos se ven por fila en la vista previa: columna y celda (por ejemplo "Autor (celda
C3)"), qué está mal, el valor rechazado y cómo corregirlo. Un autor, técnica, disciplina
o periodo que no está en su catálogo nombra el catálogo y sugiere hasta 3 términos
activos parecidos (por trigramas, también con las palabras en otro orden); la carga
nunca elige uno por su cuenta ni crea términos.

**Vista previa.** Conteos de nuevas, por actualizar, sin cambios, omitidas (bajas del
acervo) y con errores; por fila, los errores como arriba, y en las que se actualizan una
tabla Campo / Valor actual / Valor propuesto con solo lo que cambia. Reporte CSV
descargable con hoja, fila, celda, valor en el archivo, valor actual, detalle y cómo
corregir. Con errores aparece "Elegir archivo corregido": descarta esa vista previa (nada
se había escrito) y revisa el archivo nuevo.

**Al confirmar.**
- La llave es el No. SIGROPAM: si existe se actualiza, si no se crea. Repetir el mismo
  archivo no duplica obras (se ve como "sin cambios") y la pantalla avisa que ya se cargó.
- Una celda vacía no borra datos de una obra que ya existe; tampoco una medida que no
  viene en la celda Medida (por ejemplo, la profundidad). S/F guarda los años vacíos,
  nunca cero.
- Las obras nuevas entran ocultas, con origen Excel y derechos Por confirmar (autor muerto
  hace más de 100 años) o Restringida (si no). Nunca se publica ni se confirman derechos
  desde la carga: eso sigue en manos de quien valida derechos y de contenidos.
- Cada obra se guarda con la API de Payload como el usuario que carga (sin saltar permisos),
  así que aplican las mismas reglas del panel (`hooks/permisos-obra.ts`): si quien carga es
  editor o responsable y la obra está publicada, el cambio queda como propuesta por aprobar;
  si la obra estaba aprobada y oculta, regresa a revisión; y quien la preparó queda en
  `revisionAutores` y no puede aprobarla.
- Si la obra cambió entre la vista previa y la confirmación, esa fila falla y no se pisa.
- Nunca cambia imagen, derechos de una obra existente ni si está publicada.
- Al terminar queda un registro en la Bitácora ("Cargó Excel") con usuario, fecha,
  archivo, hoja y resultado (filas procesadas, creadas, actualizadas, por aprobar, sin
  cambios, rechazadas por errores en los datos, omitidas, fallidas al guardar). Las filas
  rechazadas no se guardan; la pantalla final da los mismos totales. Las obras de la carga no generan un registro cada una, salvo las que quedan
  en revisión (por aprobar).

**Archivos grandes y límites de Vercel.** El navegador lee el Excel y manda las filas en
lotes de 500 (unos 130 KB), así que el límite de 4.5 MB por petición no aplica al archivo.
Cada lote se valida y se guarda en `importaciones_filas`; confirmar aplica lotes de 50 obras,
cada una en su propia transacción y en orden, sin conexiones retenidas entre lotes. Si la
pestaña se cierra o se corta la red, la carga se retoma desde "Cargas recientes" >
Continuar; una fila que quedó a medias se recupera a los 6 minutos sin duplicar la obra.
Límites: 60,000 filas y 40 MB por archivo. Medido en local: un Excel de 50,000 filas
pesa 1.9 MB y exceljs lo lee en 0.7 s con unos 250 MB de memoria; validar 500 filas toma
40 a 85 ms y aplicar 50 obras nuevas, 0.4 a 0.7 s. Sin medir aún en Vercel/Supabase.

Las vistas previas sin confirmar se descartan a las 24 horas y el detalle por fila de las
cargas terminadas se borra a los 30 días (el resumen queda en la Bitácora).
