import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'
import { cache } from 'react'

import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
import config from '@/payload.config'
import type { Pagina } from '@/payload-types'

// INBAL-37: páginas de texto del sitio (/aviso-de-privacidad, /aviso-legal, /accesibilidad...).

export type PaginaPublica = Pick<Pagina, 'slug' | 'titulo' | 'resumen' | 'contenido' | 'updatedAt'>
import type { PaginaBreve } from './paginas-pie'

/** Una página publicada por su dirección, o null. */
export const paginaPublica = cache(
  unstable_cache(
    async (slug: string): Promise<PaginaPublica | null> => {
      const payload = await getPayload({ config })
      const { docs } = await payload.find({
        collection: 'paginas',
        where: { and: [{ slug: { equals: slug } }, { publicada: { equals: true } }] },
        limit: 1,
        depth: 1,
        overrideAccess: false,
      })
      const p = docs[0]
      return p
        ? {
            slug: p.slug,
            titulo: p.titulo,
            resumen: p.resumen,
            contenido: p.contenido,
            updatedAt: p.updatedAt,
          }
        : null
    },
    ['pagina-publica-v1'],
    { tags: [ETIQUETA_OBRAS], revalidate: 300 },
  ),
)

/** Todas las páginas (publicadas o no), solo dirección y título: para las ligas del pie. */
export const paginasDelSitio = cache(
  unstable_cache(
    async (): Promise<PaginaBreve[]> => {
      const payload = await getPayload({ config })
      const { docs } = await payload.find({
        collection: 'paginas',
        select: { slug: true, titulo: true, publicada: true },
        pagination: false,
        depth: 0,
        overrideAccess: true,
      })
      return docs.map((d) => ({ slug: d.slug, titulo: d.titulo, publicada: Boolean(d.publicada) }))
    },
    ['paginas-sitio-v1'],
    { tags: [ETIQUETA_OBRAS], revalidate: 300 },
  ),
)
