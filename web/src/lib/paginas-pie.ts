import type { FooterLink } from './navigation'

// INBAL-37: cómo se acomodan las ligas del pie a las páginas de texto del sitio. Puro, sin base.

export type PaginaBreve = { slug: string; titulo: string; publicada: boolean }

const igual = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0

// Direcciones que ya usa el sitio: una página ahí nunca se vería (y una liga ahí no es a una página).
export const DIRECCIONES_RESERVADAS = [
  'obras',
  'acervos',
  'curadurias',
  'investigacion',
  'artistas',
  // INBAL-333
  'conexiones',
  'vista-previa',
  'admin',
  'api',
  'sitemap',
  'robots',
  // INBAL-344
  'mapa-del-sitio',
  'img',
  'fuentes',
]

/** Dirección de página (/aviso-legal) a la que apunta una liga, o null si va a otra sección. */
const direccionDePagina = (href: string) => {
  const m = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(href)
  return m && !DIRECCIONES_RESERVADAS.includes(m[1]) ? m[1] : null
}

/**
 * Ajusta una liga del pie a las páginas que existen: la que apunta a una página que no existe o
 * no está publicada queda como "Próximamente" (sin liga a un 404), y la que no tiene liga pero se
 * llama como una página publicada apunta a ella. Así el pie se acomoda solo al publicar.
 */
export function ligaDelPie(liga: FooterLink, paginas: PaginaBreve[]): FooterLink {
  if (liga.href) {
    const slug = direccionDePagina(liga.href)
    if (!slug) return liga
    return paginas.some((p) => p.slug === slug && p.publicada) ? liga : { ...liga, href: null }
  }
  const publicada = paginas.find((p) => p.publicada && igual(p.titulo, liga.label))
  return publicada ? { ...liga, href: `/${publicada.slug}` } : liga
}

export const AVISO_PRIVACIDAD = 'aviso-de-privacidad'
