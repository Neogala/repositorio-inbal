import { expect, test } from '@playwright/test'

// Ninguna imagen optimizada debe fallar (por ejemplo, por una calidad no permitida
// en next.config) y todas las visibles deben terminar de cargar.
const RUTAS = [
  '/',
  '/obras',
  '/obras/13157',
  '/acervos',
  '/acervos/munal',
  '/curadurias',
  '/curadurias/la-mujer-en-el-arte-mexicano',
  '/curadurias/paisaje-y-territorio',
]

for (const ruta of RUTAS) {
  test(`imágenes cargan en ${ruta}`, async ({ page }) => {
    const fallidas: string[] = []
    page.on('response', (r) => {
      if (r.request().resourceType() === 'image' && r.status() >= 400)
        fallidas.push(`${r.status()} ${r.url()}`)
    })
    await page.goto(ruta)
    await page.waitForLoadState('networkidle')
    const rotas = await page.evaluate(() =>
      [...document.images]
        .filter((i) => i.complete && i.getAttribute('loading') !== 'lazy' && i.naturalWidth === 0)
        .map((i) => i.currentSrc || i.src),
    )
    expect(fallidas, 'respuestas de imagen con error').toEqual([])
    expect(rotas, 'imágenes que no cargaron').toEqual([])
  })
}

test('el zoom de la ficha carga la imagen original', async ({ page }) => {
  await page.goto('/obras/13157')
  const respuesta = page.waitForResponse(
    (r) => r.url().includes('/_next/image') && r.url().includes('q=85'),
  )
  await page.getByRole('button', { name: /^Clic para acercar/ }).click()
  expect((await respuesta).status()).toBe(200)
})
