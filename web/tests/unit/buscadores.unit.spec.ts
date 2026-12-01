import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  OBRAS_POR_LOTE,
  cuantosLotesDeObras,
  escaparXml,
  leerLote,
  lotesSitemap,
  metadatosListado,
  reglasRobots,
  sitioIndexable,
  urlFicha,
  xmlIndice,
  xmlUrls,
} from '@/lib/buscadores'
import { leerFiltros } from '@/lib/filtros-obras'

describe('buscadores (INBAL-344)', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('solo producción se indexa; dev, vistas previas y local no', () => {
    expect(sitioIndexable({})).toBe(false)
    expect(sitioIndexable({ VERCEL_TARGET_ENV: 'dev', VERCEL_ENV: 'preview' })).toBe(false)
    expect(sitioIndexable({ VERCEL_ENV: 'preview' })).toBe(false)
    expect(sitioIndexable({ VERCEL_TARGET_ENV: 'production', VERCEL_ENV: 'production' })).toBe(true)
    expect(sitioIndexable({ VERCEL_ENV: 'production' })).toBe(true)
  })

  it('INDEXAR_SITIO cierra producción o abre a propósito otro ambiente', () => {
    expect(sitioIndexable({ VERCEL_ENV: 'production', INDEXAR_SITIO: 'false' })).toBe(false)
    expect(sitioIndexable({ INDEXAR_SITIO: 'true' })).toBe(true)
    expect(sitioIndexable({ VERCEL_TARGET_ENV: 'dev', INDEXAR_SITIO: '' })).toBe(false)
    // Sin argumento lee process.env.
    vi.stubEnv('VERCEL_ENV', 'production')
    expect(sitioIndexable()).toBe(true)
  })

  it('fuera de producción bloquea todo y no anuncia el sitemap', () => {
    expect(reglasRobots(false, 'https://x.mx')).toEqual({
      rules: { userAgent: '*', disallow: '/' },
    })
  })

  it('en producción esconde panel, API, PDF y búsquedas, y anuncia el índice', () => {
    const r = reglasRobots(true, 'https://x.mx')
    const reglas = r.rules as { allow: string[]; disallow: string[] }
    expect(reglas.allow).toEqual(['/', '/api/media/file/'])
    expect(reglas.disallow).toEqual(
      expect.arrayContaining(['/admin', '/api/', '/obras/*/pdf', '/*?q=', '/*&q=', '/vista-previa']),
    )
    expect(r.sitemap).toBe('https://x.mx/sitemap.xml')
  })

  it('reparte las obras en lotes de 10 000', () => {
    expect(OBRAS_POR_LOTE).toBe(10000)
    expect(cuantosLotesDeObras(0)).toBe(1)
    expect(cuantosLotesDeObras(10000)).toBe(1)
    expect(cuantosLotesDeObras(10001)).toBe(2)
    expect(cuantosLotesDeObras(58810)).toBe(6)
    expect(lotesSitemap(25000)).toEqual([
      'paginas',
      'acervos',
      'curadurias',
      'obras-1',
      'obras-2',
      'obras-3',
    ])
  })

  it('lee solo nombres de lote válidos', () => {
    expect(leerLote('obras-3.xml')).toEqual({ tipo: 'obras', numero: 3 })
    expect(leerLote('acervos.xml')).toEqual({ tipo: 'acervos' })
    expect(leerLote('paginas.xml')).toEqual({ tipo: 'paginas' })
    for (const malo of ['obras-0.xml', 'obras-1', 'obras-x.xml', 'otro.xml', '../obras-1.xml', 'obras-99999.xml'])
      expect(leerLote(malo)).toBeNull()
  })

  it('arma el índice y los lotes en XML con lastmod y escapado', () => {
    const indice = xmlIndice('https://x.mx', ['paginas', 'obras-1'])
    expect(indice).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(indice).toContain('<sitemap><loc>https://x.mx/sitemap/obras-1.xml</loc></sitemap>')

    const lote = xmlUrls([
      { url: urlFicha('https://x.mx', '13061'), lastmod: '2026-11-24T10:00:00.000Z' },
      { url: 'https://x.mx/a?b=1&c=2' },
      { url: 'https://x.mx/sin-fecha', lastmod: 'no es fecha' },
    ])
    expect(lote).toContain(
      '<url><loc>https://x.mx/obras/13061</loc><lastmod>2026-11-24T10:00:00.000Z</lastmod></url>',
    )
    expect(lote).toContain('<loc>https://x.mx/a?b=1&amp;c=2</loc>')
    expect(lote).toContain('<url><loc>https://x.mx/sin-fecha</loc></url>')
    expect(escaparXml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;')
  })

  it('la paginación sin filtros se indexa y es su propia canonical', () => {
    const f = (q: string) => leerFiltros(new URLSearchParams(q))
    expect(metadatosListado('/obras', f(''), true)).toEqual({ alternates: { canonical: '/obras' } })
    expect(metadatosListado('/obras', f('pagina=3'), true)).toEqual({
      alternates: { canonical: '/obras?pagina=3' },
    })
    expect(metadatosListado('/acervos/mam', f('pagina=2'), true)).toEqual({
      alternates: { canonical: '/acervos/mam?pagina=2' },
    })
  })

  it('búsqueda, filtros u otro orden: canonical al listado y noindex, follow', () => {
    const f = (q: string) => leerFiltros(new URLSearchParams(q))
    for (const q of ['q=orozco', 'q=orozco&pagina=2', 'disciplina=Pintura', 'orden=recientes', 'imagen=1'])
      expect(metadatosListado('/obras', f(q), true)).toEqual({
        alternates: { canonical: '/obras' },
        robots: { index: false, follow: true },
      })
    // Fuera de producción manda el noindex, nofollow del layout.
    expect(metadatosListado('/obras', f('q=x'), false)).toEqual({ alternates: { canonical: '/obras' } })
  })
})
