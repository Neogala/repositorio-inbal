# Colección Digital INBAL

Plataforma para consultar en línea el acervo artístico del Instituto Nacional de
Bellas Artes y Literatura: obras, museos, curadurías con recorridos guiados y
herramientas para investigadores. Incluye el panel con el que el equipo del
INBAL carga y corrige las obras, sube imágenes y edita el contenido del sitio
sin tocar código.

Este documento resume el proyecto completo. La guía técnica detallada (cada
variable, cada script, migraciones, despliegue y solución de problemas) está en
[`web/README.md`](web/README.md).

- [Qué hace](#qué-hace)
- [Stack](#stack)
- [Arquitectura](#arquitectura)
- [Arranque rápido](#arranque-rápido)
- [Modelo de datos](#modelo-de-datos)
- [Flujos de trabajo](#flujos-de-trabajo)
- [Calidad](#calidad)
- [Seguridad y privacidad](#seguridad-y-privacidad)
- [Estado y hoja de ruta](#estado-y-hoja-de-ruta)
- [Repositorio](#repositorio)

## Qué hace

### Sitio público

| Sección | Qué ofrece |
|---|---|
| **Inicio** | Portada animada con obras del acervo, accesos a cada sección, curaduría inaugural, obras destacadas, galería de acervos, recursos y cifras. Todo editable desde el panel |
| **Obras** (`/obras`) | La colección completa con búsqueda por título, artista, técnica o No. SIGROPAM (con o sin acentos), filtros combinables por periodo, tipo de obra, técnica, artista, acervo, rango de años y "solo con imagen", orden por artista, año o recientes, y paginación. Cada búsqueda queda en la URL y se puede compartir |
| **Ficha de obra** (`/obras/[sigropam]`) | Imagen con zoom, datos de catalogación, medidas, acervo, obras relacionadas del mismo artista o museo, copiar enlace e imprimir. Metadatos para buscadores y redes sociales |
| **Acervos** (`/acervos`) | Los 21 museos y recintos del INBAL, con semblanza, datos de visita, sus obras y su curaduría |
| **Curadurías** (`/curadurias`) | 12 curadurías temáticas; las que tienen recorrido se abren como un relato guiado, capítulo por capítulo, con detalles ampliados de las obras, música y audioguía |
| **Investigación** (`/investigacion`) | Búsqueda avanzada con operadores Y/O, tabla ordenable y paginada, exportación a CSV y PDF, generador de citas APA y Chicago, índice de autores por apellido, estado del repositorio y licencias |

Funciona en celular, tableta y escritorio (revisado de 320 a 1280 px), con
teclado y con lectores de pantalla.

### Panel de administración (`/admin`)

- **Obras:** galería con miniaturas, filtros por estado (publicadas, ocultas, sin
  imagen, derechos por confirmar) y por acervo con sus conteos, publicar u
  ocultar desde la tarjeta, acciones en lote y edición en un panel lateral con
  vista previa de la imagen.
- **Imágenes:** subida masiva que asigna cada imagen a su obra por el nombre del
  archivo (`MAM_10243.jpg` → obra 10243). Las miniaturas y tamaños se generan
  solos.
- **Contenido:** acervos, curadurías con sus capítulos, paradas y audios, y la
  página de inicio completa.
- **Historial:** cada guardado queda como versión, con quién la hizo; se puede
  comparar y restaurar.
- **Usuarios y roles:** administradores y editores (ver
  [Seguridad](#seguridad-y-privacidad)).
- **Buscador global** con Ctrl+K o Cmd+K para saltar a cualquier obra, imagen o
  sección.
- Todo en español y con la identidad visual del INBAL.

## Stack

| Capa | Tecnología | Por qué |
|---|---|---|
| Sitio | Next.js 16 (App Router) y React 19 | Páginas generadas en el servidor (rápidas y visibles para buscadores), caché con regeneración al editar, optimización de imágenes a AVIF y WebP |
| Panel y API | Payload CMS 3 | Panel completo, usuarios, permisos, subida de archivos, historial de versiones y API REST/GraphQL, corriendo dentro del mismo Next.js: un solo proyecto y un solo despliegue |
| Datos | PostgreSQL 17 | Búsqueda, filtros y paginación sobre decenas de miles de obras, con índices de texto (`pg_trgm`) |
| Lenguaje | TypeScript estricto | Tipos generados desde las colecciones de Payload |
| Estilos | CSS Modules | Los tokens de color y tipografía del prototipo aprobado |
| Imágenes | sharp y `next/image` | Tres tamaños por imagen al subirla y entrega al tamaño de cada pantalla |
| Pruebas | Vitest, Playwright y axe | Integración, punta a punta y accesibilidad automática |
| Operación | GitHub Actions, Docker y Sentry | Integración continua, imagen de producción y monitoreo de errores |

## Arquitectura

```
                    ┌─────────────────────────── Next.js (un solo proceso) ───────────────────────────┐
                    │                                                                                  │
 Público ─────────▶ │  Sitio público ─┐                                                                │
                    │  (servidor)      │                                                               │
                    │                  ├──▶ Payload (API local) ──▶ PostgreSQL                         │
 Editores ────────▶ │  Panel /admin ───┤          │                  obras, contenido, usuarios,     │
                    │                  │          │                  versiones                       │
 Importadores ────▶ │  API /api/* ─────┘          └──▶ media/ y audios/  (imágenes y audios subidos)    │
                    │                                                                                  │
                    └──────────────────────────────────────────────────────────────────────────────────┘
```

- **Las páginas se arman en el servidor.** El sitio le pide los datos a Payload
  con una llamada directa, no por HTTP, y al navegador solo llega el HTML y lo
  interactivo (filtros, buscador, recorridos).
- **La URL es el estado.** Los filtros, el orden y la página de Obras e
  Investigación viven en la dirección; el servidor consulta y manda solo lo
  visible. No hay store global en el navegador.
- **Caché con regeneración.** Las páginas que no dependen de la búsqueda (inicio,
  acervos, curadurías) se generan una vez y se guardan. Cuando un editor guarda
  algo en el panel, o un importador termina, el sitio se regenera solo.
- **Un solo modelo de obras.** El sitio no sabe de dónde vienen las obras:
  hoy del Excel de SIGROPAM y mañana de ARCA, a la misma colección.

## Arranque rápido

Requisitos: Node 20.18 o superior, Docker y Git.

```bash
cd web
cp .env.example .env          # llenar POSTGRES_PASSWORD, DATABASE_URL y PAYLOAD_SECRET
                              # (generar valores con: openssl rand -hex 32)
npm install
npm run db:up                 # PostgreSQL en Docker
npm run dev                   # sitio en http://localhost:3000, panel en /admin
```

En otra terminal, para tener datos:

```bash
cd web
npm run importar:prototipo    # 152 obras del prototipo con imágenes
npm run importar:contenido    # acervos, curadurías, audios y el inicio
```

La primera vez que abres `/admin` creas el usuario administrador. Los detalles
de cada paso están en [`web/README.md`](web/README.md#puesta-en-marcha).

Para apagar todo:

```bash
# Ctrl+C en la terminal de npm run dev (o: kill $(lsof -ti tcp:3000))
cd web
npm run db:down               # detiene PostgreSQL; los datos se conservan
osascript -e 'quit app "Docker"'   # opcional, cierra Docker Desktop
```

Al día siguiente basta con abrir Docker, `npm run db:up` y `npm run dev`. No
uses `docker compose down -v`, que borra la base. Más detalle en
[Día a día](web/README.md#día-a-día).

## Modelo de datos

| Colección | Contenido | Se relaciona con |
|---|---|---|
| **Obras** | Ficha de catalogación: título, autor, fechas (texto y años para filtrar), periodo, tipo, técnica, medidas, acervo, derechos de imagen, si está publicada. Datos internos (localización, observaciones, registro original del Excel) solo para el panel. Llave: No. SIGROPAM | Imagen |
| **Imágenes** | Archivo original y tres tamaños (miniatura, ficha y zoom), texto alternativo | Obras, contenido |
| **Acervos** | Museo: nombre, semblanza, datos de visita, cifras, color, curaduría destacada, clave para encontrar sus obras | Imágenes, obras |
| **Curadurías** | Presentación, capítulos con paradas (obra, texto, detalles ampliados con su posición), interludios, cierre, créditos, música y audioguía | Obras, imágenes, audios |
| **Audios** | Música y audioguías de los recorridos | Curadurías |
| **Usuarios** | Cuentas del panel con su rol | Versiones de obras |
| **Inicio** (global) | Todo el home: portada, accesos, curaduría inaugural, destacadas, galería de acervos, recursos, cifras | Obras, imágenes, acervos, curadurías |

## Flujos de trabajo

**Cargar el catálogo.** El Excel exportado de SIGROPAM pasa por un importador
que primero solo valida: normaliza autores, fechas, medidas, técnicas y
periodos, y deja un reporte con cada error y aviso por fila. Cuando el reporte
está bien, se corre con `escribir`; las obras nuevas quedan ocultas hasta
revisarlas, o se publican con `publicar`. Se puede repetir cuantas veces haga
falta: solo escribe lo que cambió y nunca pisa lo que un editor corrigió en el
panel. Reglas completas en [`docs/importador.md`](docs/importador.md).

**Subir imágenes.** Desde el panel, con la subida masiva: cada archivo se asigna
a su obra por el nombre. Si la obra tiene derechos restringidos, la imagen
queda privada aunque esté subida.

**Editar contenido.** Acervos, curadurías e inicio se editan en el panel; al
guardar, el sitio se actualiza en segundos.

**Desarrollar.** Cada cambio va en una rama `feature/*` que sale de `develop`,
pasa por el CI y vuelve con merge. Los cambios de colecciones llevan su
migración. Detalle en [`docs/flujo-git.md`](docs/flujo-git.md).

## Calidad

| Qué | Cómo |
|---|---|
| Código | TypeScript estricto y ESLint sin avisos |
| Pruebas de integración | 33 (reglas del importador, filtros de Investigación, API) |
| Pruebas de punta a punta | 48 (obras, fichas, Investigación y CSV, imágenes, roles, panel, accesibilidad) |
| Accesibilidad | axe sin fallas WCAG 2.2 AA en escritorio y celular; Lighthouse 100 |
| Rendimiento | Lighthouse en escritorio 98-100, con LCP de 0.7 a 1.2 s |
| Buenas prácticas y SEO | Lighthouse 100 |
| Integración continua | En cada cambio: lint, tipos, migraciones en una base vacía, pruebas, build de producción y e2e contra ese build |

## Seguridad y privacidad

- **Roles.** El administrador gestiona todo, incluidos usuarios. El editor
  edita obras, imágenes y contenido, pero no borra ni ve usuarios. El público
  solo lee lo publicado.
- **Datos internos.** Localización, observaciones y el registro original del
  Excel nunca salen por la API pública.
- **Derechos de imagen.** Las imágenes de obras ocultas o con derechos
  restringidos no se entregan sin sesión, ni por la API ni por el enlace directo
  al archivo. En México los derechos duran la vida del autor más 100 años; el
  importador lo calcula con el año de muerte.
- **Subidas.** Solo JPEG, PNG, WebP y TIFF (sin SVG), hasta 100 MB.
- **Sesión.** La cookie del panel solo se acepta desde el dominio del sitio
  (protección CSRF).
- **Secretos.** Nunca en el repositorio, ni siquiera los de desarrollo; el CI
  genera credenciales efímeras en cada corrida.
- **Respaldos y monitoreo.** `npm run respaldar` para la base y los archivos;
  Sentry listo para activarse con su DSN.

## Estado y hoja de ruta

**Fase 1, lanzamiento previo (diciembre de 2026):** sitio y panel con base de
datos propia y el catálogo cargado desde el Excel de SIGROPAM.

- Listo: todas las páginas del prototipo, panel con identidad propia, importador
  del Excel, búsqueda indexada, privacidad de imágenes, pruebas, CI, respaldos y
  monitoreo.
- Pendiente: catálogo e imágenes definitivos, definir el hosting y el dominio,
  despliegue automático y almacenamiento externo para las imágenes, cuentas de
  los editores y una guía corta del panel.

**Fase 2, conexión con ARCA:** cuando haya convenio y documentación de su API,
un proceso sincronizará ARCA con la misma colección de obras. Las páginas y el
panel no cambian.

## Repositorio

| Carpeta | Qué hay |
|---|---|
| [`web/`](web/) | El sitio y el panel: Next.js + Payload + PostgreSQL. Guía técnica en [`web/README.md`](web/README.md) |
| `datos/` | Los Excel de SIGROPAM que alimentan el importador |
| [`docs/`](docs/) | [Plan de trabajo](docs/plan-de-trabajo.md), [análisis de los datos](docs/analisis-datos.md), [importador](docs/importador.md) y [flujo de ramas](docs/flujo-git.md) |
| `prototipo/` | Prototipo estático aprobado (HTML, imágenes, audios). Referencia de diseño; se retira al terminar |
| `.github/workflows/` | Integración continua |

**Ramas:** Git Flow. `main` es lo entregado, `develop` la integración y cada
cambio va en una rama `feature/*`.
