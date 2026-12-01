import { expect, test } from '@playwright/test'

// La portada en un celular: botones para empezar a explorar y los accesos en
// carrusel. En escritorio los botones no se muestran (diseño aprobado).

test.describe('Portada en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('muestra los botones y llevan a Obras', async ({ page }) => {
    await page.goto('/')
    const botones = page.getByRole('navigation', { name: 'Empezar a explorar' })
    await expect(botones.getByRole('link', { name: 'Explorar obras' })).toBeVisible({
      timeout: 5000,
    })
    await expect(botones.getByRole('link', { name: 'Curadurías' })).toBeVisible()
    await botones.getByRole('link', { name: 'Explorar obras' }).click()
    await page.waitForURL('**/obras')
  })

  test('los accesos se deslizan de lado', async ({ page }) => {
    // Tras hidratarse la página se vuelve a dibujar; antes de eso el nodo cambia.
    await page.goto('/', { waitUntil: 'networkidle' })
    const accesos = page
      .getByRole('heading', { name: 'Recorre las obras' })
      .locator('xpath=following-sibling::div[1]')
    await accesos.scrollIntoViewIfNeeded()
    const { ancho, visible } = await accesos.evaluate((el) => ({
      ancho: el.scrollWidth,
      visible: el.clientWidth,
    }))
    expect(ancho).toBeGreaterThan(visible)
  })

  test('los acervos se ven con su nombre y entran con un toque', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' })
    const titulo = page.getByRole('heading', { name: 'Explora por acervo' })
    await titulo.scrollIntoViewIfNeeded()
    const lista = page
      .locator('ul')
      .filter({ has: page.locator('a[href^="/acervos/"]') })
      .first()
    await expect(lista).toBeVisible()
    // Nombre completo, no las siglas del acordeón.
    await expect(lista.getByText(/^Museo /).first()).toBeVisible()
    if (process.env.CAPTURAS) {
      await titulo.evaluate((el) =>
        window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80),
      )
      await page.waitForTimeout(800)
      await page.screenshot({ path: `${process.env.CAPTURAS}/acervos-movil-1.png` })
      await page.mouse.wheel(0, 700)
      await page.waitForTimeout(800)
      await page.screenshot({ path: `${process.env.CAPTURAS}/acervos-movil-2.png` })
    }
    const primero = lista.locator('a').first()
    const destino = await primero.getAttribute('href')
    await primero.click()
    await page.waitForURL(`**${destino}`)
  })
})

test('en escritorio la portada no muestra los botones del celular', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.waitForTimeout(3000)
  await expect(page.getByRole('navigation', { name: 'Empezar a explorar' })).toBeHidden()
  if (process.env.CAPTURAS)
    await page.screenshot({ path: `${process.env.CAPTURAS}/portada-escritorio.png` })
})
