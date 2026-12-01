import { expect, test, type Page } from '@playwright/test'

import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// El panel en un celular de 390 px: barra propia, menú encima de la página,
// buscador desde la lupa y Guardar fijo abajo en los formularios.
// Con CAPTURAS=<carpeta> guarda imágenes de cada paso para revisarlas a ojo.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const capturas = process.env.CAPTURAS

async function capturar(page: Page, nombre: string) {
  if (!capturas) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${capturas}/movil-${nombre}.png` })
}

test.describe('Panel en celular', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('la barra muestra la marca, la lupa y el menú', async () => {
    const barra = page.locator('.inbal-barra')
    await expect(barra).toBeVisible()
    await expect(barra.getByText('Administración')).toBeVisible()
    await expect(barra.getByRole('button', { name: 'Abrir el buscador' })).toBeVisible()
    // La barra de Payload no se muestra.
    await expect(page.locator('.app-header')).toBeHidden()
    await capturar(page, '1-inicio')
  })

  test('el menú se abre encima de la página y se cierra al elegir', async () => {
    const contenido = page.locator('.template-default__wrap')
    const anchoAntes = (await contenido.boundingBox())?.width
    await page.getByRole('button', { name: 'Abrir el menú' }).click()
    const menu = page.locator('.inbal-menu.nav--nav-open')
    await expect(menu).toBeVisible()
    // Encima, no al lado: la página no se aplasta.
    expect((await contenido.boundingBox())?.width).toBe(anchoAntes)
    await capturar(page, '2-menu')
    await menu.getByRole('link', { name: 'Obras' }).click()
    await page.waitForURL('**/admin/collections/obras')
    await expect(page.locator('.inbal-menu.nav--nav-open')).toHaveCount(0)
  })

  test('el fondo oscuro cierra el menú', async () => {
    await page.getByRole('button', { name: 'Abrir el menú' }).click()
    await expect(page.locator('.inbal-menu.nav--nav-open')).toBeVisible()
    await page.locator('.inbal-barra__fondo--visible').click({ position: { x: 20, y: 400 } })
    await expect(page.locator('.inbal-menu.nav--nav-open')).toHaveCount(0)
  })

  test('la lupa abre el buscador', async () => {
    await page.getByRole('button', { name: 'Abrir el buscador' }).click()
    await expect(page.getByRole('dialog', { name: 'Buscar en el panel' })).toBeVisible()
    await capturar(page, '3-buscador')
    await page.keyboard.press('Escape')
  })

  test('al crear una obra la barra regresa a la lista y Guardar queda abajo', async () => {
    await page.goto('/admin/collections/obras/create')
    const regresar = page.locator('.inbal-barra__regresar')
    await expect(regresar).toContainText('Nueva obra')
    await expect(regresar).toHaveAttribute('href', '/admin/collections/obras')
    const guardar = page.locator('.doc-controls .btn--style-primary')
    await expect(guardar).toBeVisible()
    const caja = await guardar.boundingBox()
    expect((caja?.y ?? 0) + (caja?.height ?? 0)).toBeGreaterThan(844 - 80)
    await capturar(page, '4-crear-obra')
  })

  test('las pantallas principales no se salen del ancho', async () => {
    const pantallas = [
      ['/admin/collections/obras', '.inbal-galeria__cabeza'],
      ['/admin/globals/inicio', '.inbal-portada'],
      ['/admin/importar-obras', '.inbal-carga'],
      ['/admin/collections/autores', '.inbal-registros'],
      ['/admin/account', '.payload-settings'],
    ]
    for (const [ruta, espera] of pantallas) {
      await page.goto(ruta)
      await page.locator(espera).first().waitFor()
      await page.waitForLoadState('networkidle').catch(() => {})
      const ancho = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(ancho, ruta).toBeLessThanOrEqual(390)
    }
  })

  test('los botones del encabezado de Obras caben completos', async () => {
    await page.goto('/admin/collections/obras')
    const botones = page.locator('.inbal-galeria__herramientas .inbal-btn')
    await expect(botones.first()).toBeVisible()
    for (const boton of await botones.all()) {
      const medida = await boton.evaluate((b) => ({
        derecha: b.getBoundingClientRect().right,
        cabe: b.scrollWidth <= b.clientWidth,
      }))
      expect(medida.derecha).toBeLessThanOrEqual(390)
      expect(medida.cabe).toBe(true)
    }
  })
})
