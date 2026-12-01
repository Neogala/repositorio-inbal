# Imágenes grandes del panel · INBAL-285

Alcance: imágenes de Media, formulario normal y subida masiva. Audios conserva su
flujo anterior; no se resuelve aquí su límite de petición en Vercel.

## Flujo y privacidad

1. Una persona con sesión y rol administrador/editor solicita una firma. El servidor
   genera el UUID, sanea el nombre y fija ruta, tipo y longitud. La firma dura 120 s.
2. El navegador envía el archivo directamente al prefijo privado `inbal-temporales`.
   No hay documento Media que autorice una lectura pública de ese archivo.
3. El servidor reclama el trabajo. Un índice único parcial en PostgreSQL permite
   solo una finalización activa entre todas las instancias. La consulta devuelve
   inmediatamente su conexión: no mantiene un bloqueo ni una transacción durante
   las transferencias o el procesamiento.
4. Lee el temporal una vez, con un límite de bytes, detecta el formato con sharp,
   decodifica el contenido y genera tamaños 480, 1400 y 2800 secuencialmente, más la
   vista previa. Rechaza SVG, formatos distintos al declarado, imágenes truncadas,
   imágenes de varias páginas y más de 40 millones de píxeles.
5. Guarda **los mismos bytes validados** en un UUID bajo `inbal-finales` y vuelve a
   leer cada definitivo para comprobar SHA-256. No usa CopyObject. El navegador
   nunca recibe una firma de escritura del destino definitivo.
6. El formulario envía una referencia pequeña, ligada al usuario. Payload registra
   los metadatos y ejecuta los hooks en su transacción habitual; ya no procesa ni
   transfiere la imagen en ese tramo. Repetir el registro devuelve la misma Media.

Una imagen nueva nace privada, incluso si el cliente manda `privada: false` o aún
no tiene obra. Obras conserva su sincronización de privacidad y las propuestas de
editores no publican la imagen antes de la aprobación. La asociación a acervos,
curadurías públicas o Inicio publica las imágenes de contenido, salvo que estén
ligadas a obras ocultas/restringidas o su nombre corresponda a una de ellas.
Se conserva la revocación de INBAL-49 y el endpoint «Dónde se usa».

El bucket debe seguir privado. No habilitar descargas firmadas ni acceso público
en el adaptador. La CSP añade exclusivamente el origen de `S3_ENDPOINT` del
ambiente a `connect-src`; no añade un comodín de Supabase. Los permisos de Sentry
preexistentes no cambian.

En nube, el recorte y el punto focal nativos se desactivan: su ruta volvería a
descargar/procesar dentro de una transacción. Preparar el recorte antes de subir.
Sin `S3_BUCKET` continúa el almacenamiento en disco y el editor nativo.
El importMap conserva `S3ClientUploadHandler`; el proveedor nuevo se registra solo
para Media, sin activar las subidas directas nativas de S3 ni modificar Audios.

## Límites y limpieza

La configuración de imágenes está en `web/src/lib/limites-imagen.ts`: **50 MiB por
archivo**, firma de 120 s, límite de píxeles y tamaños derivados. El panel avisa
antes de transferir. Para pasar a 100 MB: ampliar el plan, autorizar el ajuste del
límite global/bucket, medir la función con originales representativos y cambiar
la constante. No basta cambiar la constante: Supabase Free documenta un máximo
de 50 MB por archivo.

La subida masiva ejecuta una cola por panel y no abre otro bucle al soltar más
archivos durante la carga. La finalización está limitada globalmente a una imagen;
el cliente espera ante 429. El pool sigue en 5, nunca menos de 3. Esto reduce la
presión de las subidas, pero no garantiza que todo el tráfico de la aplicación
quede por debajo de los 200 clientes de Supavisor.

El temporal se elimina al completar o fallar la finalización. Si falla el PUT o
la petición de finalización, el cliente solicita cancelarlo. La fila se conserva:
una firma todavía vigente puede recrear un objeto eliminado.

Al iniciar otra subida se recogen hasta diez trabajos abandonados. Las filas
**pendiente se limpian a los 15 minutos desde creado**, después de la ventana de
**10 minutos desde creado** durante la que finalizar todavía las acepta. Una
transferencia de ocho minutos no se limpia y puede finalizar cuando termine el PUT.
Los procesos interrumpidos (procesando/registrando), los reintentos de limpieza y
las filas terminadas se revisan tras **6 minutos** sin cambios; las imágenes
finalizadas sin registrar (lista) conservan su ventana de **24 horas**.

Las duraciones viven en `web/src/lib/limites-imagen.ts`:
`VENTANA_FINALIZAR_MINUTOS`, `LIMPIEZA_PENDIENTE_MINUTOS`,
`RECUPERACION_SUBIDA_MINUTOS` y `VENTANA_REGISTRAR_HORAS`.
El plazo de limpieza pendiente se deriva de la ventana de finalización más cinco
minutos, para mantener el margen al ajustar la configuración.
Al encontrar el bloqueo global (429), finalizar también recupera procesos de más
de seis minutos y reintenta reclamar el permiso una vez. Los procesos vivos no se
interrumpen: la API tiene `maxDuration=300`.

Las filas registrada/borrada se revisan una vez después de seis minutos sin cambios
(más que la vigencia de la firma) y pasan a **cerrada**. No se recorren indefinidamente.
Un hook al reemplazar o eliminar Media reactiva la fila anterior para recoger sus
originales y tamaños definitivos; antes de borrar se comprueba que no exista Media
con ese UUID. Si falla Storage, se registra el error, la fila queda pendiente de
reintentar y no impide iniciar la subida de otra persona.
Un administrador puede invocar `POST /api/media/subida/limpiar` con su sesión.
**No hay cron añadido**: sin actividad, la limpieza espera a la siguiente subida
o a la ejecución del administrador; los abandonados permanecen privados.

## Migración y despliegue

Hay una migración nueva: `20261102_230000_subidas_imagen`. Crea una tabla operativa
sin API pública y revoca acceso a los roles públicos. Su esquema también se
registra en Drizzle para evitar que una migración futura intente eliminarla.

Antes de integrar el PR a develop, aplicar `npm run migrate` contra dev mediante
el script externo habitual, seleccionando esta rama. La migración se ha ensayado
solo en una base PostgreSQL temporal local. No se ha aplicado a dev ni producción.
El build exige las migraciones al día. Producción queda fuera de esta entrega.

No se cambió plan, bucket, CORS ni políticas de Storage. El preflight observado
en dev ya permite PUT y Content-Type. Supabase no implementa PutBucketCors por S3;
no aplicar comandos de configuración CORS de AWS como si fueran compatibles.

## Evidencia y pendientes

El 2 de noviembre de 2026 se verificó directamente en Storage dev:

- PNG de 6,302,635 y 31,510,274 bytes: PUT firmado 200.
- Cambiar ruta, tipo o longitud de la firma: 403.
- Lectura por URL pública: no devolvió el archivo.
- Reutilizar la misma firma con otros bytes de igual longitud reemplazó el objeto,
  aun enviando `If-None-Match: *`; se confirmó por descarga y hash. Por eso el
  original definitivo no comparte ruta con el temporal.
- Se eliminaron los tres objetos de prueba. Estas comprobaciones no fueron una
  subida desde el navegador ni un cambio en el catálogo.

Medición en una función real de **Vercel Preview**, Node 22.23.4, región iad1,
con PNG de 4096 × 2560 y 31,510,274 bytes, ejecutando el núcleo nuevo:

| Medida                         | Resultado                     |
| ------------------------------ | ----------------------------- |
| Lecturas del temporal          | 1                             |
| Duración                       | 2,460 ms                      |
| RSS inicial                    | 78,020,608 bytes              |
| Pico RSS muestreado cada 10 ms | 298,999,808 bytes (285 MiB)   |
| Máximo RSS del proceso         | 291,992 KiB                   |
| Miniatura                      | 480 × 300; 278,733 bytes      |
| Ficha                          | 1400 × 875; 3,031,204 bytes   |
| Zoom                           | 2800 × 1750; 13,934,794 bytes |

Incluye validación, decodificación, derivados y lectura/comparación de hashes.
Usó archivos temporales de la función, **no la red de Supabase ni el runtime
completo de Next/Payload**. No garantiza el mismo tiempo/memoria para todos los
formatos o para una imagen comprimida con muchas más dimensiones. Pendiente:
medir el recorrido completo en dev y originales reales; 100 MB no probado.

Pruebas automáticas incorporadas: sustitución durante finalización, hash diferente,
SVG disfrazado, tamaño excesivo, transferencia de 6 MB, sesión/permisos, referencia
de otro usuario, exclusión global, limpieza, privacidad antes/después del registro,
registro idempotente y reanudación del lote tras fallo de asignación. También:
recuperación de procesos tras seis minutos desde finalizar, cierre de limpieza sin
repeticiones, eliminación de definitivos reemplazados, fallo de limpieza sin bloquear
iniciar, errores separados de dimensiones/contenido/Storage con registro en servidor,
y aviso explícito al soltar archivos mientras trabaja un lote.
La integración usa PostgreSQL real temporal y Storage simulado; no se confunde
con una prueba end-to-end en Supabase.

Antes de release, en dev comprobar:

- Formulario con imágenes reales de **6 MB y 30 MB**, tamaños, vista previa y zoom.
- **TIFF y JPEG reales**, incluidos archivos de cámaras/escáneres: comprobar si
  `failOn: 'warning'` rechaza originales utilizables; no se ha flexibilizado sin evidencia.
- Imagen de **40 megapíxeles** (p. ej. 8000 × 5000): admisión en el límite, tamaños,
  memoria y tiempo; una superior debe explicar el máximo y sus dimensiones.
- Borrar un temporal **que ya no exista en Supabase**: comprobar la respuesta real
  y que la limpieza pueda cerrar la fila sin bloquear otras subidas.
- Lote con fallo/reintento, sin duplicación, y dos pestañas para observar la espera.
- Imagen de obra oculta/restringida: sin lectura pública antes, durante y después
  del registro; aprobación de editor; revocación posterior de `/_next/image`.
- Reutilizar la firma temporal no cambia el hash ni el contenido definitivo.
- Rechazo de SVG, formato falseado, >50 MB y peticiones sin sesión.
- Logs de conexiones, memoria y duración del recorrido completo.

La regresión Playwright local de subida masiva no llegó a ejecutar sus casos y se
interrumpió; no se cuenta como aprobada. Se valida el componente por separado y
el CI previo aprobó 103 e2e con disco local. Sigue pendiente el navegador en dev con Supabase.

## Ajuste propuesto para INBAL-42

Sustituir «SVG o de más de 100 MB» por «SVG, formato no permitido o imagen de más
de 50 MB: se rechaza con un mensaje antes de transferir y también en el servidor».
Añadir como pendiente explícito: «100 MB requiere ampliar el plan de Storage y
validar memoria/tiempo con originales reales». Separar el criterio de Audios:
esta tarjeta no demuestra su subida de archivos grandes ni su carga masiva.
No se modificó INBAL-42 ni se publicaron comentarios en Jira.

Referencias: [límites de Supabase](https://supabase.com/docs/guides/storage/uploads/file-limits),
[compatibilidad S3](https://supabase.com/docs/guides/storage/s3/compatibility).
