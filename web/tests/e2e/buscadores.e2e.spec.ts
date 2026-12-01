import { expect, test } from '@playwright/test'

// Local y CI no son producción (sin VERCEL_ENV): robots cierra todo y las páginas piden no
// indexarse. El sitemap y los datos estructurados se sirven igual (INBAL-344 y 345).
test.describe('Buscadores en un ambiente de pruebas', () => {
  test('robots.txt bloquea todo y no anuncia sitemaps', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text()
    expect(robots).toContain('Disallow: /')
    expect(robots).not.toContain('Sitemap:')
  })

  test('las páginas piden no indexarse', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })
})

test.describe('Sitemap y datos estructurados', () => {
  test('el índice lista sus lotes y el de obras trae fichas con lastmod', async ({ request }) => {
    const indice = await request.get('/sitemap.xml')
    expect(indice.status()).toBe(200)
    expect(indice.headers()['content-type']).toContain('xml')
    const xml = await indice.text()
    expect(xml).toContain('<sitemapindex')
    expect(xml).toContain('/sitemap/paginas.xml')
    expect(xml).toContain('/sitemap/obras-1.xml')

    const obras = await (await request.get('/sitemap/obras-1.xml')).text()
    expect(obras).toMatch(/<url><loc>[^<]+\/obras\/[^<]+<\/loc><lastmod>/)
    expect((await request.get('/sitemap/otro.xml')).status()).toBe(404)
  })

  const jsonLd = async (page: import('@playwright/test').Page) =>
    (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t))

  test('la ficha publica VisualArtwork y BreadcrumbList válidos', async ({ page }) => {
    await page.goto('/obras/13157')
    const datos = await jsonLd(page)
    const obra = datos.find((d) => d['@type'] === 'VisualArtwork')
    expect(obra.url).toMatch(/\/obras\/13157$/)
    expect(obra.name).toBeTruthy()
    const migas = datos.find((d) => d['@type'] === 'BreadcrumbList')
    expect(migas.itemListElement.map((m: { name: string }) => m.name).slice(0, 2)).toEqual(['Inicio', 'Obras'])
  })

  test('el inicio publica WebSite con SearchAction', async ({ page }) => {
    await page.goto('/')
    const sitio = (await jsonLd(page)).find((d) => d['@type'] === 'WebSite')
    expect(sitio.potentialAction.target).toMatch(/\/obras\?q=\{search_term_string\}$/)
  })

  test('una búsqueda en Obras apunta al listado sin parámetros; la página 2 a sí misma', async ({ page }) => {
    await page.goto('/obras?q=paisaje&pagina=2')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/obras$/)
    await page.goto('/obras?pagina=2')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/obras\?pagina=2$/)
  })

  test('el mapa del sitio lista las secciones', async ({ page }) => {
    await page.goto('/mapa-del-sitio')
    await expect(page.getByRole('heading', { level: 1, name: 'Mapa del sitio' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Índice de artistas' })).toBeVisible()
  })
})
