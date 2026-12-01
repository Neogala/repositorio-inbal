# Colección Digital INBAL: sitio y CMS

Sitio público de consulta del acervo del INBAL y su panel de administración, en
un solo proyecto. El sitio muestra las obras, los acervos (museos), las
curadurías con recorridos guiados y herramientas de investigación. El panel
permite a los editores cargar y corregir obras, subir imágenes y editar el
contenido del sitio sin tocar código.

El diseño sale del prototipo estático aprobado, que sigue en `../prototipo/`
como referencia.

- [Stack](#stack)
- [Cómo está armado](#cómo-está-armado)
- [Puesta en marcha](#puesta-en-marcha)
- [Variables de entorno](#variables-de-entorno)
- [Cómo funciona](#cómo-funciona)
- [Base de datos y migraciones](#base-de-datos-y-migraciones)
- [Cargar datos](#cargar-datos)
- [Scripts](#scripts)
- [Pruebas](#pruebas)
- [Integración continua](#integración-continua)
- [Despliegue](#despliegue)
- [Respaldos y monitoreo](#respaldos-y-monitoreo)
- [Solución de problemas](#solución-de-problemas)
- [Convenciones](#convenciones)

## Stack

| Pieza | Versión | Para qué |
|---|---|---|
| [Next.js](https://nextjs.org/docs) (App Router) | 16.3 | Sitio público: páginas en el servidor, caché y optimización de imágenes |
| [React](https://react.dev) | 19.2 | Componentes interactivos (filtros, recorridos, buscador) |
| [Payload CMS](https://payloadcms.com/docs) | 3.90 | Panel `/admin`, API REST y GraphQL, usuarios, subida de archivos. Corre dentro del mismo Next.js |
| PostgreSQL | 17 | Base de datos. En local va en Docker |
| Drizzle | (vía Payload) | Consultas agregadas en SQL (conteos, facetas) |
| TypeScript | 5.7 | Todo el código, en modo estricto |
| CSS Modules | | Un archivo de estilos por componente, con los tokens del prototipo en `src/app/(frontend)/styles.css` |
| sharp | 0.35 | Genera los tamaños de cada imagen al subirla |
| Sentry | 11.4 | Monitoreo de errores (apagado hasta configurar el DSN) |
| Vitest y Playwright | 4.0 y 1.58 | Pruebas unitarias, de integración y de punta a punta; axe para accesibilidad |

¿Por qué así? Next.js y Payload en un solo proyecto dan un solo despliegue, un
solo lenguaje y el panel listo sin construirlo. Las obras viven en Postgres y no
en archivos para poder buscar, filtrar y paginar decenas de miles de registros.
Cuando llegue la conexión con ARCA (Fase 2), un proceso sincronizará ARCA con la
misma colección de obras y las páginas no cambian.

## Cómo está armado

```
                        ┌──────────────────────────── Next.js ───────────────────────────┐
 Navegador ───────────▶ │  Sitio público              Panel /admin       API /api/*       │
                        │  src/app/(frontend)         src/app/(payload)  (Payload REST)   │
                        │        │                          │                 │           │
                        │        └──────── Payload (API local, mismo proceso) ┘           │
                        └──────────────────────────────────┬─────────────────────────────┘
                                                           │
                                      PostgreSQL ◀─────────┴─────────▶ media/ y audios/
                                      (obras, contenido,               (archivos subidos)
                                       usuarios)
```

- El sitio público consulta a Payload con su **API local** (una llamada de
  función, no HTTP) desde componentes de servidor.
- El panel y su API son de Payload; la carpeta `src/app/(payload)` la genera
  Payload y casi no se toca.
- Los archivos subidos se guardan en `web/media/` (imágenes) y `web/audios/`
  (audios). En producción conviene un almacenamiento externo (S3 o R2); ver
  [Despliegue](#despliegue).

### Carpetas

```
web/
  src/
    app/(frontend)/      sitio público: una carpeta por ruta (page.tsx), layout y estilos globales
    app/(payload)/       panel /admin y API de Payload (generado por Payload)
    collections/         colecciones: Obras, Media, Acervos, Curadurías, Audios, Usuarios
    globals/             Inicio: el contenido editable del home
    access/              reglas de permisos (admin, editor, público)
    hooks/               hooks de Payload: privacidad de imágenes y regeneración del sitio
    endpoints/           endpoints propios de la API (/api/revalidar, /api/obras-panel/*)
    components/          componentes del sitio y del panel (components/admin)
    lib/                 consultas y lógica compartida (obras, investigación, filtros, normalizar)
    lib/importar/        reglas para normalizar el Excel de SIGROPAM
    scripts/             importadores y utilidades que se corren con payload run
    scripts/datos/       contenido editorial del prototipo que siembra el CMS
    migrations/          migraciones de la base (las genera Payload)
    payload.config.ts    configuración de Payload: colecciones, base, idioma, seguridad
    payload-types.ts     tipos generados de las colecciones (no se edita a mano)
  semillas/              imágenes y audios originales del contenido; solo los lee importar:contenido
  scripts/               utilidades en Node: revisar enlaces, respaldos
  tests/unit/            pruebas unitarias, sin base (Vitest)
  tests/int/             pruebas de integración (Vitest)
  tests/e2e/             pruebas de punta a punta (Playwright)
  public/                archivos estáticos (logos, favicon del panel, marcador sin imagen)
```

## Puesta en marcha

### Requisitos

- Node 20.18 o superior (el CI usa Node 22)
- Docker, para PostgreSQL
- Git

### Primera vez

```bash
cd web
cp .env.example .env
```

Llena en `.env` `POSTGRES_PASSWORD`, `DATABASE_URL` (con esa misma contraseña) y
`PAYLOAD_SECRET`. Para generar valores:

```bash
openssl rand -hex 32
```

Después:

```bash
npm install
npm run db:up                 # PostgreSQL 17 en Docker, puerto 5432
npm run dev                   # sitio en http://localhost:3000, panel en /admin
```

La primera vez que abres `/admin` te pide crear un usuario: ese primer usuario
siempre queda como administrador. En producción no se usa esa pantalla: ver
[Despliegue](#despliegue).

Para tener datos en pantalla, en otra terminal (ver [Cargar datos](#cargar-datos)):

```bash
npm run importar:prototipo    # las 152 obras del prototipo con sus imágenes
npm run importar:contenido    # acervos, curadurías, audios y el contenido del home
```

### Día a día

Arrancar:

```bash
open -a Docker                # macOS; espera a que Docker Desktop termine de iniciar
cd web
npm run db:up                 # PostgreSQL en el puerto 5432
npm run dev                   # sitio en http://localhost:3000, panel en /admin
```

`npm run devsafe` borra la caché de `.next` antes de arrancar, por si el
servidor de desarrollo se comporta raro.

Apagar:

1. En la terminal de `npm run dev`, `Ctrl+C`. Si ya no la encuentras:
   `kill $(lsof -ti tcp:3000)`.
2. Detener la base:

   ```bash
   cd web
   npm run db:down            # detiene y quita el contenedor; los datos se quedan en el volumen
   ```

   Con `docker compose stop` solo se pausa el contenedor y se reanuda con
   `docker compose start`.
3. Opcional, cerrar Docker Desktop: `osascript -e 'quit app "Docker"'`.

No uses `docker compose down -v`: la `-v` borra el volumen con la base de datos
y habría que volver a crear el usuario y correr los importadores.

Para revisar qué sigue encendido: `docker ps` y `lsof -i :3000 -i :5432`.

## Variables de entorno

Todas van en `web/.env`, que nunca se sube al repositorio. `.env.example` tiene
la lista sin valores.

| Variable | Obligatoria | Qué es |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | En local | Credenciales del contenedor de PostgreSQL |
| `DATABASE_URL` | Sí | Conexión a Postgres: `postgres://usuario:contraseña@host:5432/base` |
| `PAYLOAD_SECRET` | Sí | Firma las sesiones del panel. Larga y aleatoria; si cambia, todos vuelven a iniciar sesión |
| `NEXT_PUBLIC_SITE_URL` | Sí en producción | URL pública del sitio: enlaces para compartir, citas, y el único origen aceptado para la sesión del panel (CSRF) |
| `PAYLOAD_DB_PUSH` | No | Vacía: en desarrollo el esquema se sincroniza solo. `false`: solo por migraciones (CI, pruebas contra un build) |
| `REVALIDAR_TOKEN` | Recomendada | Permite que los importadores regeneren el sitio al terminar |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | No | Activan Sentry en el servidor y en el navegador |

## Cómo funciona

### Sitio público

| Ruta | Qué muestra | Cómo se genera |
|---|---|---|
| `/` | Portada animada, accesos, curaduría, obras destacadas, acervos y recursos | Estática; se regenera al guardar en el panel |
| `/obras` | Colección con búsqueda, filtros, orden y paginación | En cada petición, según la URL |
| `/obras/[sigropam]` | Ficha de una obra, con zoom y obras relacionadas | En cada petición |
| `/acervos`, `/acervos/[slug]` | Índice de museos y página de cada uno con sus obras | Estáticas |
| `/curadurias`, `/curadurias/[slug]` | Listado y recorridos guiados con audio | Estáticas |
| `/investigacion` | Búsqueda avanzada, citación APA/Chicago, índice de autores, cifras | En cada petición |
| `/investigacion/exportar` | CSV con los resultados de la búsqueda avanzada | Ruta de servidor |
| `/obras/opciones` | Artistas o técnicas que coinciden con lo escrito (para el filtro) | Ruta de servidor |

**El estado de los filtros vive en la URL.** En `/obras` e Investigación cada
filtro, orden y página es un parámetro (`?tipo=Pintura&pagina=2`). El componente
de servidor lee la URL, consulta Postgres y manda solo la página visible; el
navegador solo cambia la URL (`router.replace` dentro de `useTransition`). Así
cualquier búsqueda se puede compartir como enlace y atrás/adelante funcionan.
No hay un store global: el estado local va con hooks de React en cada
componente.

**Búsqueda.** Cada obra guarda un campo `busqueda` con título, autor, técnica y
No. SIGROPAM en minúsculas y sin acentos (`lib/normalizar.ts`), y Postgres tiene
índices de trigramas (`pg_trgm`) sobre él para que `contiene "paisaje"` no
recorra toda la tabla. Buscar "jose maria" encuentra "José María".

**Caché y regeneración.** Las páginas estáticas y los conteos de filtros
(`facetas()`, un `GROUP BY` en `lib/obras.ts`) se guardan en la caché de Next.
Al guardar una obra, imagen, acervo, curaduría o el inicio en el panel, un hook
(`hooks/revalidar.ts`) invalida todo el sitio y la etiqueta `obras`. Los
importadores corren fuera de Next y al terminar llaman a `POST /api/revalidar`
con `REVALIDAR_TOKEN`.

**Imágenes.** Payload genera tres tamaños al subir: `miniatura` (480 px) para
las listas, `ficha` (1400 px) y `zoom` (2800 px). `next/image` las sirve en AVIF
o WebP al tamaño de la pantalla.

### Panel `/admin`

| Colección | Qué guarda |
|---|---|
| Obras | La ficha de cada obra, su imagen, derechos y si está publicada. Llave: No. SIGROPAM |
| Imágenes (Media) | Las imágenes de obras y del contenido |
| Acervos | Los museos: semblanza, datos de visita, color, curaduría destacada |
| Curadurías | Presentación, capítulos con paradas (obras), detalles con zoom, audio y créditos |
| Audios | Música y audioguías de los recorridos |
| Usuarios | Cuentas del panel |
| Inicio (global) | Todo el home: portada, accesos, destacadas, cifras, recursos |

**Roles.** `admin` administra todo, incluidos usuarios. `editor` edita obras,
imágenes y contenido, pero no borra ni ve usuarios (oculta una obra en lugar de
borrarla). El público solo puede leer lo publicado.

**Acceso.** La configuración está escrita en `collections/Users.ts`: la cuenta
se bloquea 15 minutos tras 5 intentos fallidos, la sesión vence a las 2 horas y
la cookie solo viaja por HTTPS cuando `NEXT_PUBLIC_SITE_URL` es `https://`. Las
contraseñas piden al menos 12 caracteres (`lib/contrasena.ts`), también al
restablecerlas. A quien deja de colaborar se le desactiva la cuenta en lugar de
borrarla: ya no puede entrar, se cierran sus sesiones y el historial de las
obras conserva su nombre. Nadie puede desactivar su propia cuenta. Sin adaptador
de correo, una contraseña olvidada la restablece un administrador.

**Privacidad.** Localización, observaciones y los datos originales del Excel
solo se ven en el panel. Las imágenes de obras ocultas o con derechos
restringidos se marcan como privadas (`hooks/privacidad-media.ts`) y la API no
las entrega a nadie sin sesión, ni siquiera el archivo directo. Las subidas solo
aceptan JPEG, PNG, WebP y TIFF (no SVG), hasta 100 MB.

**Para los editores.** El panel está en español y tiene vistas propias: galería
de obras con filtros y conteos, publicar u ocultar desde la tarjeta, acciones en
lote, historial de versiones con quién editó, subida masiva de imágenes que se
asignan solas por nombre de archivo (`MAM_10243.jpg` va a la obra 10243) y un
buscador global con Ctrl+K o Cmd+K.

## Base de datos y migraciones

### Conexiones en Vercel

El pool conserva `max: 5` e `idleTimeoutMillis: 5000`. El driver de
`src/lib/postgres.ts` registra cada pool con `attachDatabasePool` antes de que
Payload obtenga la primera conexión. Esto permite que Fluid Compute espere al
cierre de conexiones ociosas antes de suspender una instancia.

Payload 3.91.0 retiene un cliente al conectar. `npm install` / `npm ci` ejecutan
`scripts/parchear-payload-postgres.mjs`, un backport de
[la corrección upstream #17831](https://github.com/payloadcms/payload/pull/17831).
El parche verifica versión y SHA-256, es idempotente y falla si cambia el archivo:
al actualizar Payload hay que comprobar si incluye la corrección y retirar o
revisar el parche. No instalar con `--ignore-scripts` sin ejecutar después este
script. Docker también lo copia antes de `npm ci`.

`tests/unit/postgres.unit.spec.ts` prueba el adaptador instalado con el pool real
y un transporte falso, sin base ni credenciales: comprueba que devuelve el cliente
inicial y que las cinco conexiones se cierran al vencer el timeout.

Si falla la inicialización, se cierra su pool y se esperan cinco segundos antes
de volver a conectar desde otra petición de la misma instancia. La adquisición de
una conexión tiene un timeout de diez segundos. Esto limita reintentos por instancia;
no es un límite global de conexiones entre todas las instancias de Vercel.

Las consultas públicas de fichas, relacionadas, acervos y textos del sitio se guardan
en la caché de datos por cinco minutos y se invalidan al editar. Las vistas previas
no entran en esa caché. Los hooks invalidan también después de responder, cuando la
transacción ya terminó. El HTML de la ficha conserva el comportamiento privado de
Draft Mode; no se fuerza un Cache-Control público. Las imágenes conservan sus
controles de acceso y revocación de copias.

Para el diagnóstico temporal, `DB_POOL_DEBUG=true` registra creación, adquisición,
liberación y cierre con un identificador por pool y los contadores de pg, sin URLs
ni credenciales. Quitar la variable al terminar para evitar ruido en los logs.

### Cambios de esquema

En desarrollo, Payload sincroniza el esquema solo al cambiar una colección
(push), así que no hace falta migrar para trabajar. En producción no hay push:
el esquema cambia solo por migraciones de `src/migrations`, ejecutadas explícitamente
antes del despliegue. Ninguna petición ni arranque de Payload ejecuta migraciones.

1. Desde el checkout que se va a publicar, configurar `DATABASE_URL` con la conexión
   **de sesión (5432)** del ambiente correspondiente mediante el mecanismo de secretos
   habitual. No pegar credenciales en comandos ni archivos versionados.
2. Ejecutar `npm run migrate`. El comando bloquea otras ejecuciones del mismo comando
   sobre esa base con un advisory lock de sesión, rechaza 6543 y bases marcadas por
   push de desarrollo. Si el bloqueo está ocupado, falla sin modificar el esquema.
   No usar `npm run payload migrate` para saltarse esta protección.
3. `npm run build` ejecuta primero `npm run migrate:check`: consulta el historial y
   falla si faltan migraciones. Puede usar la conexión transaccional habitual del
   build; esta comprobación solo lee y cierra su conexión. No migra automáticamente.
4. Primero PR a develop y prueba en dev; únicamente después release a main. Aplicar
   previamente las migraciones del release en producción, según `docs/flujo-git.md`.

No se ha configurado ni ejecutado este paso en los servicios externos desde este
cambio. El CI ya ejecuta `npm run migrate` antes de compilar contra su base efímera.
En Vercel, comprobar que el Build Command siga siendo `npm run build` para conservar
la verificación. Los despliegues previos pueden seguir ejecutando migraciones en su
runtime: al adoptar este flujo, evitar migraciones nuevas mientras esos despliegues
sigan recibiendo tráfico. El advisory lock solo coordina los comandos nuevos.

Cada vez que cambies una colección o un global:

```bash
npm run migrate:create nombre-del-cambio
npm run generate:types
```

y sube la migración y los tipos en el mismo commit. El CI aplica las migraciones
en una base vacía y falla si `payload-types.ts` no está al día.

No mezcles push y migraciones en la misma base: si una base ya migrada recibe el
push de desarrollo, `payload migrate` se detiene a preguntar y el proceso se
queda esperando. Para probar migraciones en local usa una base aparte o
`PAYLOAD_DB_PUSH=false`.

Los índices que Payload no sabe declarar (los de trigramas) están en
`payload.config.ts`, dentro de `afterSchemaInit`, para que el push y las
migraciones los conozcan.

## Cargar datos

| Comando | Qué carga |
|---|---|
| `npm run importar:prototipo` | Las 152 obras del prototipo con sus imágenes. Provisional, para tener datos reales en pantalla |
| `npm run importar:contenido` | Acervos, curadurías con recorridos, audios y el home, desde `scripts/datos/` y `semillas/` |
| `npm run importar:excel` | El catálogo desde el Excel de SIGROPAM. Detalle en [`../docs/importador.md`](../docs/importador.md) |

El importador del Excel por omisión **solo valida** y deja un reporte CSV en
`web/reportes/` con cada error y aviso por fila. Para guardar:

```bash
npm run importar:excel -- escribir                        # obras nuevas ocultas, para revisarlas
npm run importar:excel -- escribir publicar               # además las publica
npm run importar:excel -- ../datos/otro.xlsx escribir     # otro archivo
```

Son palabras sueltas, sin `--` delante: `payload run` se come las opciones. Se
puede correr las veces que haga falta: actualiza por No. SIGROPAM, solo escribe
las obras que cambiaron, nunca toca imagen, derechos ni publicación, y respeta
lo que un editor corrigió en el panel.

Las imágenes de las obras se suben desde el panel con la subida masiva.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo en el puerto 3000 |
| `npm run devsafe` | Igual, borrando antes la caché de `.next` |
| `npm run build` / `npm start` | Compilación y servidor de producción |
| `npm run lint` | ESLint |
| `npm run test:unit` | Pruebas unitarias (no necesitan la base ni `.env`) |
| `npm run test:coverage` | Pruebas unitarias con cobertura; falla bajo los umbrales |
| `npm run test:int` | Pruebas de integración (necesitan la base levantada) |
| `npm run test:e2e` | Pruebas de punta a punta |
| `npm run generate:types` | Regenera `src/payload-types.ts` |
| `npm run generate:importmap` | Regenera el mapa de componentes del panel al agregar uno |
| `npm run migrate:create <nombre>` | Crea una migración con los cambios de las colecciones |
| `npm run migrate` | Aplica migraciones por sesión con bloqueo entre ejecuciones |
| `npm run migrate:check` | Comprueba el historial sin modificar el esquema (también antes del build) |
| `npm run importar:prototipo` / `importar:contenido` / `importar:excel` | Ver [Cargar datos](#cargar-datos) |
| `npm run crear:admin -- correo [Nombre]` | Crea el primer administrador con una contraseña aleatoria (solo con la base sin usuarios) |
| `npm run reindexar:busqueda` | Recalcula el campo de búsqueda de todas las obras |
| `npm run revisar:enlaces` | Recorre todo el sitio y reporta enlaces, anclas, imágenes y audios rotos |
| `npm run respaldar` | Respaldo de la base (`-- con-archivos` suma imágenes y audios) |
| `npm run db:up` / `npm run db:down` | Levanta o detiene PostgreSQL (los datos se conservan) |

## Pruebas

```bash
npm run test:unit      # Vitest, sin base
npm run test:coverage  # lo mismo con cobertura (reporte HTML en coverage/)
npm run test:int       # Vitest, con la base levantada
npm run test:e2e       # Playwright; arranca npm run dev si no hay servidor en el 3000
npm test               # las tres en orden
```

- **Unitarias** (`tests/unit/*.unit.spec.ts`, `vitest.unit.config.mts`): reglas
  de acceso, filtros de obras e Investigación, importador del Excel, hooks y el
  armado de datos de `src/lib`. Simulan la Local API de Payload con `vi.mock`, así
  que no leen `.env` ni tocan la base. La cobertura mide `src/lib`, `src/access` y
  `src/hooks`, con umbrales de 90% en líneas y funciones y 85% en ramas.
- **Integración** (`tests/int/`, `vitest.config.mts`): la API contra la base real:
  permisos del visitante anónimo, usuarios y sesiones.
- **Punta a punta** (`tests/e2e/`): obras, fichas, Investigación y exportación,
  imágenes, roles y permisos, galería y subida masiva del panel, y una auditoría
  de accesibilidad con axe (WCAG 2.2 AA) en escritorio y en celular.

Las pruebas e2e necesitan las obras del prototipo cargadas
(`npm run importar:prototipo`). Para correrlas contra un build de producción,
que es lo que hace el CI:

```bash
npm run build && npm start -- -p 3100
E2E_URL=http://localhost:3100 NEXT_PUBLIC_SITE_URL=http://localhost:3100 npm run test:e2e
```

Si una prueba falla, Playwright deja el detalle en `test-results/`. Con
`--reporter=list` la corrida termina sola; el reporte HTML por omisión abre un
servidor y se queda esperando.

## Integración continua

`.github/workflows/web.yml` corre en cada pull request y en cada push a
`develop` y `main` que toque `web/`:

1. Instala dependencias y corre las pruebas unitarias con su umbral de cobertura.
2. Levanta PostgreSQL con credenciales aleatorias.
3. Lint y TypeScript.
4. Revisa que `payload-types.ts` esté al día.
5. Aplica las migraciones en una base vacía.
6. Pruebas de integración.
7. Carga las obras y el contenido del prototipo.
8. Compila el build de producción.
9. Pruebas e2e contra ese build.

Corre con `PAYLOAD_DB_PUSH=false` (el esquema sale solo de las migraciones) y se
corta a los 20 minutos si algo se cuelga.

## Despliegue

Todavía no hay despliegue automático: depende de dónde se hospede (pendiente de
definir con el INBAL). El proyecto está listo para dos caminos:

**Vercel.** Conectar el repositorio, con `web` como carpeta raíz. Se necesita un
Postgres administrado (por ejemplo, Neon) y las variables de entorno de la
tabla. Hace un despliegue de prueba por cada pull request y el de producción
desde `main`.

**Servidores propios con Docker.**

```bash
docker build --secret id=env,src=.env -t coleccion-inbal .
docker run -p 3000:3000 --env-file .env coleccion-inbal
```

La compilación lee la base para generar las páginas estáticas, así que necesita
`DATABASE_URL`; el `.env` entra como secreto de BuildKit y no queda en la imagen.
La imagen usa la salida standalone de Next.js.

En los dos casos:

- Aplicar `npm run migrate` por sesión antes del despliegue; el build verifica el historial.
- Las imágenes y audios subidos deben ir a un almacenamiento persistente
  (S3, R2 o un volumen montado en `media/` y `audios/`): el disco de un
  contenedor o de Vercel se pierde en cada despliegue.
- Definir `NEXT_PUBLIC_SITE_URL` con el dominio real: es el único origen que el
  panel acepta para la sesión.
- Antes de abrir el sitio, crear el administrador con `npm run crear:admin --
  correo "Nombre"`. En producción la pantalla de `/admin` para crear el primer
  usuario rechaza la cuenta (con la base vacía cualquiera se haría
  administrador). La contraseña se muestra una sola vez.
- En servidores propios, limitar en Nginx los intentos a `/api/users/login` por
  dirección IP (`limit_req`): el bloqueo de Payload es por cuenta.

## Respaldos y monitoreo

**Respaldos.** `npm run respaldar` hace un `pg_dump` (el instalado o el del
contenedor de Docker), lo guarda en `web/respaldos/` y conserva los últimos 14.
Para restaurar:

```bash
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" respaldos/base-AAAAMMDD-HHMM.dump
```

En producción, además, activar el respaldo automático del proveedor de Postgres.

**Sentry.** Está conectado pero apagado. Con `SENTRY_DSN` y
`NEXT_PUBLIC_SENTRY_DSN` reporta los errores del servidor (render, rutas), del
navegador y de las páginas de error, y una muestra del 10% del rendimiento.

## Solución de problemas

| Síntoma | Causa y solución |
|---|---|
| `npm run build` o `npm run migrate` se queda detenido sin avanzar | Payload espera una respuesta porque la base recibió el push de desarrollo y ahora le piden migraciones. Usa una base aparte o `PAYLOAD_DB_PUSH=false` |
| El panel no reconoce la sesión al llamar a la API con `curl` | La protección CSRF exige el encabezado `Origin` con `NEXT_PUBLIC_SITE_URL`; los navegadores lo mandan solos |
| Cambié algo en el panel y el sitio no se actualiza | Revisa que el cambio pase por Payload (panel, API o un importador con `REVALIDAR_TOKEN`); los cambios directos en la base no regeneran el sitio |
| Un importador dice que no regeneró el sitio | Falta `REVALIDAR_TOKEN` en `.env` o el sitio no estaba corriendo |
| El puerto 3000 está ocupado | Ya hay un `npm run dev` en otra terminal; ciérralo o Next usará el 3001 |
| `web/media/` pesa mucho | Importaciones contra bases de prueba dejan archivos sin registro; compara lo que hay en disco con la tabla `media` antes de borrar |

## Convenciones

- **Ramas:** Git Flow (`main`, `develop`, `feature/*`); detalle en
  [`../docs/flujo-git.md`](../docs/flujo-git.md).
- **Commits:** en español, en presente, uno por paso que funcione, con lint,
  tipos y pruebas en verde.
- **Secretos:** nunca en el repositorio, ni siquiera de desarrollo: solo en
  `.env`.
- **Código:** nombres en español en el código del proyecto; los componentes de
  React interactivos llevan `'use client'` y todo lo demás corre en el servidor.

Más documentación en `../docs/`: plan de trabajo, análisis de los datos de
SIGROPAM, importador y flujo de ramas.
