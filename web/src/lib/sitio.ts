import { unstable_cache } from 'next/cache'
import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
// Textos, menú y pie del sitio desde el global "sitio" del CMS.
import { getPayload } from 'payload'
import { cache } from 'react'

import { aDatosSitio, type DatosSitio } from '@/lib/textos-sitio'
import config from '@/payload.config'

export const obtenerSitio = cache(
  unstable_cache(
    async (): Promise<DatosSitio> => {
      const payload = await getPayload({ config })
      return aDatosSitio(
        // depth 1 solo para la imagen del encabezado de Investigación.
        await payload.findGlobal({ slug: 'sitio', depth: 1, overrideAccess: false }),
      )
    },
    // v2: con fichaLocalizacion (INBAL-300); la caché anterior no la trae.
    ['sitio-publico-v2'],
    { tags: [ETIQUETA_OBRAS], revalidate: 300 },
  ),
)
