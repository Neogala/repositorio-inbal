// Qué ven los buscadores (INBAL-84, INBAL-344). Puro, sin base: robots, lotes del sitemap y
// su XML. Las consultas están en lib/sitemap.ts y las rutas en app/robots.ts, app/sitemap.xml
// y app/sitemap/[lote].
import type { Metadata, MetadataRoute } from 'next'

import { claveAmbiente } from './ambiente'
import { hayFiltros, type FiltrosObras } from './filtros-obras'

type Variables = Record<string, string | undefined>

// INBAL-344: solo producción se deja indexar; dev, las vistas previas y local quedan fuera.
// INDEXAR_SITIO sigue como interruptor manual: 'false' cierra producción (por ejemplo, si se
// lanza en otro dominio y la dirección de Vercel no debe aparecer) y 'true' abre cualquier
// ambiente (solo para probar en local).
export function sitioIndexable(env: Variables = process.env): boolean {
  const manual = (env.INDEXAR_SITIO ?? '').trim().toLowerCase()
  if (manual === 'true') return true
  if (manual === 'false') return false
  return claveAmbiente(env) === 'produccion'
}

// Lotes chicos (Vania pidió 10 000): cada uno se arma rápido y cabe en la caché de datos.
// El límite del protocolo son 50 000 direcciones por archivo.
export const OBRAS_POR_LOTE = 10000

export const RUTAS_FIJAS = [
  '',
  '/obras',
  '/artistas',
  '/acervos',
  '/conexiones',
  '/curadurias',
  '/investigacion',
  '/mapa-del-sitio',
]

export function reglasRobots(indexable: boolean, sitio: string): MetadataRoute.Robots {
  if (!indexable) return { rules: { userAgent: '*', disallow: '/' } }
  return {
    rules: {
      userAgent: '*',
      // Las imágenes sí: sin ellas no hay vista previa al compartir una obra.
      allow: ['/', '/api/media/file/'],
      disallow: [
        '/admin',
        '/api/',
        '/vista-previa',
        '/obras/*/pdf',
        '/obras/opciones',
        '/conexiones/datos',
        '/investigacion/exportar',
        // Cada búsqueda es una URL distinta: no se rastrean (las fichas van en el sitemap).
        '/*?q=',
        '/*&q=',
      ],
    },
    sitemap: `${sitio}/sitemap.xml`,
  }
}

// INBAL-345 (propuesta 3 de la tarjeta): en un listado (/obras, la página de un acervo) cada
// página sin filtros es indexable y es su propia canonical (/obras?pagina=2); con búsqueda,
// filtros u otro orden apunta al listado sin parámetros con noindex pero follow, para que los
// buscadores sigan llegando a las fichas. Fuera de producción no se toca robots: manda el
// noindex, nofollow del layout.
export function metadatosListado(
  ruta: string,
  filtros: FiltrosObras,
  indexable = sitioIndexable(),
): Metadata {
  const soloPagina = !hayFiltros(filtros) && filtros.orden === 'artista'
  if (soloPagina) {
    return { alternates: { canonical: filtros.pagina > 1 ? `${ruta}?pagina=${filtros.pagina}` : ruta } }
  }
  return {
    alternates: { canonical: ruta },
    ...(indexable ? { robots: { index: false, follow: true } } : {}),
  }
}

export type Lote = { tipo: 'paginas' | 'acervos' | 'curadurias' } | { tipo: 'obras'; numero: number }

export const cuantosLotesDeObras = (obras: number) => Math.max(1, Math.ceil(obras / OBRAS_POR_LOTE))

// Nombre de cada archivo del índice: paginas, acervos, curadurias, obras-1, obras-2...
export function lotesSitemap(obras: number): string[] {
  const deObras = Array.from({ length: cuantosLotesDeObras(obras) }, (_, i) => `obras-${i + 1}`)
  return ['paginas', 'acervos', 'curadurias', ...deObras]
}

// '/sitemap/obras-3.xml' -> { tipo: 'obras', numero: 3 }; cualquier otra cosa, null (404).
export function leerLote(segmento: string): Lote | null {
  const m = /^(paginas|acervos|curadurias|obras-([1-9]\d{0,3}))\.xml$/.exec(segmento)
  if (!m) return null
  if (m[2]) return { tipo: 'obras', numero: Number(m[2]) }
  return { tipo: m[1] as 'paginas' | 'acervos' | 'curadurias' }
}

export const escaparXml = (t: string) =>
  t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

// Fecha W3C (lo que pide <lastmod>); una fecha inválida no se publica.
function fechaW3c(f: string | Date | null | undefined): string | null {
  if (!f) return null
  const d = new Date(f)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

const CABECERA = '<?xml version="1.0" encoding="UTF-8"?>\n'
const ESPACIO = 'http://www.sitemaps.org/schemas/sitemap/0.9'

export function xmlIndice(sitio: string, lotes: string[]): string {
  const items = lotes
    .map((l) => `<sitemap><loc>${escaparXml(`${sitio}/sitemap/${l}.xml`)}</loc></sitemap>`)
    .join('\n')
  return `${CABECERA}<sitemapindex xmlns="${ESPACIO}">\n${items}\n</sitemapindex>\n`
}

export type EntradaSitemap = { url: string; lastmod?: string | Date | null }

export function xmlUrls(entradas: EntradaSitemap[]): string {
  const items = entradas
    .map((e) => {
      const f = fechaW3c(e.lastmod)
      return `<url><loc>${escaparXml(e.url)}</loc>${f ? `<lastmod>${f}</lastmod>` : ''}</url>`
    })
    .join('\n')
  return `${CABECERA}<urlset xmlns="${ESPACIO}">\n${items}\n</urlset>\n`
}

// URL de una ficha: la clave pública va codificada, igual que en lib/compartir.
export const urlFicha = (sitio: string, clave: string) =>
  `${sitio}/obras/${encodeURIComponent(clave)}`
