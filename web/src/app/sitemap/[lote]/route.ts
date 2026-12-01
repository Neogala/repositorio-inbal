// INBAL-344: un lote del sitemap (/sitemap/paginas.xml, /sitemap/obras-1.xml...). Ver el
// índice en app/sitemap.xml.
import { RUTAS_FIJAS, leerLote, xmlUrls, type EntradaSitemap } from '@/lib/buscadores'
import { sitioPublico } from '@/lib/compartir'
import { contenidosDelSitemap, obrasDelLote } from '@/lib/sitemap'

const XML = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
}

export async function GET(_req: Request, { params }: { params: Promise<{ lote: string }> }) {
  const lote = leerLote((await params).lote)
  if (!lote) return new Response('No encontrado', { status: 404 })
  const sitio = sitioPublico()

  let entradas: EntradaSitemap[]
  if (lote.tipo === 'obras') {
    entradas = await obrasDelLote(sitio, lote.numero)
    // Un lote más allá del último no existe (el índice nunca lo anuncia).
    if (!entradas.length && lote.numero > 1) return new Response('No encontrado', { status: 404 })
  } else if (lote.tipo === 'paginas') {
    // Secciones fijas y páginas de texto del panel (aviso legal, acerca del proyecto...).
    entradas = [
      ...RUTAS_FIJAS.map((ruta) => ({ url: `${sitio}${ruta || '/'}` })),
      ...(await contenidosDelSitemap(sitio, 'paginas')),
    ]
  } else {
    entradas = await contenidosDelSitemap(sitio, lote.tipo)
  }

  return new Response(xmlUrls(entradas), { headers: XML })
}
