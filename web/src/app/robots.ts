// INBAL-344: producción abre el sitio y anuncia el índice de sitemaps; los demás ambientes
// lo cierran completo (ver sitioIndexable en lib/buscadores).
import type { MetadataRoute } from 'next'

import { reglasRobots, sitioIndexable } from '@/lib/buscadores'
import { sitioPublico } from '@/lib/compartir'

export default function robots(): MetadataRoute.Robots {
  return reglasRobots(sitioIndexable(), sitioPublico())
}
