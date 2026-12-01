# Ambientes: qué panel alimenta a qué sitio

INBAL-320. Hay dos ambientes en la nube y están separados a propósito: cada uno tiene su
propio panel, su propia base de datos, su propio Storage y su propio sitio. Lo que se
publica en un panel nunca aparece en el sitio del otro.

| | Pruebas (dev) | Producción |
|---|---|---|
| Rama de Git | `develop` | `main` |
| Sitio | https://coleccion-inbal-dev.vercel.app | https://coleccion-inbal.vercel.app |
| Panel (CMS) | https://coleccion-inbal-dev.vercel.app/admin | https://coleccion-inbal.vercel.app/admin |
| Base de datos | Supabase `coleccion-inbal-pruebas` | Supabase `coleccion-inbal` |
| Imágenes, audios y PDF | bucket `media` de `coleccion-inbal-pruebas` | bucket `media` de `coleccion-inbal` |
| Ambiente de Vercel | personalizado `dev` (`VERCEL_TARGET_ENV=dev`) | `production` |
| Usuarios del panel | los de la base de pruebas | los de la base de producción |

Panel y sitio de un mismo ambiente son la misma aplicación (Next.js + Payload) en el mismo
dominio. Por eso un cambio en el panel de pruebas se ve en el sitio de pruebas y no en el
público: la auditoría de INBAL-320 publicó la ficha 99061109 en el panel de pruebas y la
buscó en el sitio público, que lee otra base; el 404 era lo esperado.

Para que algo llegue al sitio público se publica en el panel de producción. El código
llega a producción con un release `develop -> main` (ver `docs/flujo-git.md`); el
contenido (obras, acervos, textos) no se copia entre ambientes.

## Cómo lo indica el panel

- **Franja arriba de cada página** (`components/admin/AvisoAmbiente.tsx`). En pruebas:
  "Ambiente de pruebas. Los cambios solo se ven en coleccion-inbal-dev.vercel.app. El
  sitio público (coleccion-inbal.vercel.app) tiene su propio panel y su propia base." En
  local dice "Ambiente local" con su dirección. En producción no hay franja.
- **Inicio de sesión**: el mismo aviso arriba del formulario (en producción, "Sitio
  público" y su dirección).
- **Vista previa** de obras, acervos y curadurías: el enlace es relativo
  (`/vista-previa?sigropam=...`, `/acervos/<slug>`, `/curadurias/<slug>`), así que abre
  el sitio del mismo dominio que el panel, y su título dice cuál ("Vista previa en
  coleccion-inbal-dev.vercel.app (pruebas)"). Antes se armaba con `NEXT_PUBLIC_SITE_URL`;
  ahora no depende de esa variable.
- **"Ver en el sitio"** de cada tarjeta de la galería de Obras y **"Ver el sitio"** del
  inicio: también relativos, con el dominio en su título o en su ayuda.

El ambiente sale de variables de sistema que Vercel ya define (no hay que crear nada):
`VERCEL_TARGET_ENV` (`production` o `dev`) y, de respaldo, `VERCEL_ENV`. Sin ellas
(local, CI) es "Ambiente local". La dirección que se muestra es `NEXT_PUBLIC_SITE_URL`,
que ya tiene que coincidir con el dominio del panel (Payload solo acepta la sesión desde
ese origen). Opcional: `SITIO_PUBLICO_URL` cambia el sitio público que se nombra desde
pruebas (por omisión `https://coleccion-inbal.vercel.app`); habrá que definirla cuando
haya dominio final. Lógica en `src/lib/ambiente.ts`.

## Caché: cuándo se ve un cambio

- La ficha `/obras/<sigropam>`, las curadurías, los acervos y las páginas se generan en la
  primera visita y quedan en caché (ISR) sin vencimiento; `/obras` (buscador) y
  `/investigacion` se arman en cada visita, pero sus consultas (búsqueda, facetas, acervos,
  textos del sitio) se guardan en caché de datos con la etiqueta `obras` y un tope de
  5 minutos.
- Al guardar o borrar desde el panel (obras, imágenes, documentos, acervos, curadurías,
  páginas, catálogos, Página de inicio y Textos del sitio) el hook `revalidarSitio`
  (`src/hooks/revalidar.ts`) invalida todo el sitio (`revalidatePath('/', 'layout')`) y la
  etiqueta `obras`, y lo repite al terminar la respuesta, ya confirmada la transacción.
  La carga por Excel y los catálogos lo llaman al terminar; los importadores de consola,
  por `/api/revalidar`.
- Resultado: publicar, modificar u ocultar una obra se ve en segundos en su URL directa y
  en el buscador del mismo ambiente, aunque la ficha ya estuviera en caché (también el
  404 de una obra oculta). Lo comprueban `tests/e2e/ambiente.e2e.spec.ts` (publicar,
  modificar y retirar, con URL directa y buscador) y `tests/e2e/cache-publica.e2e.spec.ts`
  (ocultar y restringir la imagen).
- `sitemap.xml` y `robots.txt` se rehacen cada hora como máximo.
- La vista previa usa el modo borrador de Next y se salta la caché; solo funciona con
  sesión del panel del mismo ambiente.

## Acervos: 18 en el panel, 14 en el directorio

El directorio `/acervos` (y los acervos del inicio y de Investigación) lista los acervos de
la colección Acervos que tienen marcado **"Publicado en el sitio"** (campo `publicada`,
barra lateral de la ficha del acervo). La regla está en el acceso de lectura de
`src/collections/Acervos.ts`: sin sesión solo se leen los publicados; `listarAcervos`
(`src/lib/acervos.ts`) consulta como público. No depende de cuántas obras tenga el acervo.

Con INBAL-319 quedaron los 18 acervos definitivos (`src/lib/museos.ts`). El script
`scripts/acervos-definitivos.mjs` creó los 4 que no existían **ocultos**, para que el
equipo complete su semblanza, imagen y datos en el panel antes de mostrarlos:

| Clave | Acervo | En el directorio |
|---|---|---|
| GPBA | Gerencia del Palacio de Bellas Artes | No (sin publicar) |
| EXTERESA | Ex Teresa Arte Actual | No (sin publicar) |
| LAA | Laboratorio Arte Alameda | No (sin publicar) |
| ENPEG | Escuela Nacional de Pintura, Escultura y Grabado La Esmeralda | No (sin publicar) |
| los otros 14 | ver `src/lib/museos.ts` | Sí |

18 - 4 = 14. Para mostrar uno de los 4 basta completar su ficha y marcar "Publicado en el
sitio"; se ve en cuanto se guarda. Las obras de esos acervos se pueden publicar aunque el
acervo esté oculto: la ficha muestra el nombre del acervo, sin enlace a su página.

Aparte de la visibilidad, la ficha de una obra enlaza a la página de su acervo (y la
página del acervo muestra sus obras) solo si el acervo tiene llena la **Clave del acervo**
(`claveObras`, p. ej. MUNAL) igual a la clave de sus obras. En las semillas solo la
tienen MAM, MUNAL, MUNAE y San Carlos; en cada ambiente conviene revisarla en el panel.
