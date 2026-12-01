import { expect, test, type Page } from '@playwright/test'

// INBAL-346 y 347: área táctil de los chips de filtros (WCAG 2.5.8, 24 px) y sitio sin
// scroll horizontal en pantallas angostas (WCAG 1.4.10). Requiere obras publicadas.

const sinDesborde = async (page: Page) => {
  const { ancho, vista } = await page.evaluate(() => ({
    ancho: document.documentElement.scrollWidth,
    vista: document.documentElement.clientWidth,
  }))
  expect(ancho).toBeLessThanOrEqual(vista)
}

for (const ancho of [258, 320, 360]) {
  test.describe(`a ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 700 } })

    test('inicio, obras y una ficha no se desbordan, ni con el buscador abierto', async ({
      page,
    }) => {
      await page.goto('/obras')
      const ficha = await page.locator('main a[href^="/obras/"]').first().getAttribute('href')
      for (const ruta of ['/', '/obras', ficha!]) {
        await page.goto(ruta)
        await sinDesborde(page)
        await page.getByRole('button', { name: 'Buscar', exact: true }).click()
        await expect(page.locator('#site-search')).toBeFocused()
        await sinDesborde(page)
        // El menú sigue al alcance dentro de la pantalla.
        const menu = await page.getByRole('button', { name: 'Abrir menú' }).boundingBox()
        expect(menu!.x + menu!.width).toBeLessThanOrEqual(ancho)
      }
    })

    test('cada filtro activo se quita con un blanco de al menos 24 px', async ({ page }) => {
      await page.goto('/obras?q=Frida&imagen=1&disciplina=Grabado')
      const quitar = page.locator('button[aria-label^="Quitar filtro: "]:visible')
      await expect(quitar.first()).toBeVisible()
      for (const caja of await quitar.all()) {
        const b = (await caja.boundingBox())!
        expect(b.width).toBeGreaterThanOrEqual(24)
        expect(b.height).toBeGreaterThanOrEqual(24)
      }
      // Todo el chip es el botón y dice qué quita.
      await page.getByRole('button', { name: 'Quitar filtro: Con imagen' }).click()
      await expect(page).not.toHaveURL(/imagen=1/)
    })
  })
}
