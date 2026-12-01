// INBAL-344: índice de sitemaps. Next no lo arma con generateSitemaps, así que el índice y
// sus lotes (app/sitemap/[lote]) son rutas propias. Se sirve en todos los ambientes (solo
// lleva lo publicado); robots.txt lo anuncia solo en producción.
import { lotesSitemap, xmlIndice } from '@/lib/buscadores'
import { sitioPublico } from '@/lib/compartir'
import { totalObrasPublicas } from '@/lib/sitemap'

export async function GET() {
  const xml = xmlIndice(sitioPublico(), lotesSitemap(await totalObrasPublicas()))
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
