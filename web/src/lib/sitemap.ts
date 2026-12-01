// INBAL-344: datos del sitemap. Consultas ligeras (solo dirección y fecha de cambio) con el
// acceso público de Payload: solo lo publicado. Guardar en el panel invalida la caché.
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
import config from '@/payload.config'

import { OBRAS_POR_LOTE, type EntradaSitemap, urlFicha } from './buscadores'

const cliente = () => getPayload({ config })

export const totalObrasPublicas = unstable_cache(
  async (): Promise<number> => {
    const payload = await cliente()
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { publicada: { equals: true } },
      overrideAccess: false,
    })
    return totalDocs
  },
  ['sitemap-total-obras-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 3600 },
)

// Lote n (desde 1) por id: el orden no cambia al editar, solo al agregar o borrar obras.
export const obrasDelLote = unstable_cache(
  async (sitio: string, numero: number): Promise<EntradaSitemap[]> => {
    const payload = await cliente()
    const { docs } = await payload.find({
      collection: 'obras',
      where: { publicada: { equals: true } },
      sort: 'id',
      page: numero,
      limit: OBRAS_POR_LOTE,
      depth: 0,
      overrideAccess: false,
      select: { clavePublica: true, updatedAt: true },
    })
    return docs
      .filter((o) => o.clavePublica)
      .map((o) => ({ url: urlFicha(sitio, o.clavePublica!), lastmod: o.updatedAt }))
  },
  ['sitemap-obras-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 3600 },
)

export const contenidosDelSitemap = unstable_cache(
  async (
    sitio: string,
    coleccion: 'acervos' | 'curadurias' | 'paginas',
  ): Promise<EntradaSitemap[]> => {
    const payload = await cliente()
    const ruta = coleccion === 'paginas' ? '' : `/${coleccion}`
    const { docs } = await payload.find({
      collection: coleccion,
      where: { publicada: { equals: true } },
      pagination: false,
      depth: 0,
      overrideAccess: false,
      select: { slug: true, updatedAt: true },
    })
    return docs
      .filter((d) => d.slug)
      .map((d) => ({ url: `${sitio}${ruta}/${d.slug}`, lastmod: d.updatedAt }))
  },
  ['sitemap-contenidos-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 3600 },
)
