import { devices, expect, test } from '@playwright/test'

import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Menú del panel: la etiqueta del atajo del buscador sigue al sistema y el rol de la
// tarjeta de usuario no se parte a media palabra.
test.describe('Panel: menú lateral', () => {
  test.beforeAll(async () => {
    await seedTestUser()
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('en Windows el atajo dice Ctrl K y abre con Ctrl+K', async ({ browser }) => {
    const contexto = await browser.newContext({
      ...devices['Desktop Chrome'],
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    })
    const page = await contexto.newPage()
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'Win32' })
      Object.defineProperty(Navigator.prototype, 'userAgentData', {
        get: () => ({ platform: 'Windows' }),
      })
    })
    await login({ page, user: testUser })
    await expect(page.locator('.inbal-menu__buscar kbd')).toHaveText('Ctrl K')
    // El atajo se escucha desde un efecto del buscador: si la tecla llega antes de que se
    // registre, se pierde. Se vuelve a pulsar solo si la paleta sigue cerrada (el atajo
    // abre y cierra).
    const paleta = page.locator('.inbal-paleta')
    await expect(async () => {
      if (!(await paleta.isVisible())) await page.keyboard.press('Control+k')
      await expect(paleta).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 10_000 })
    await contexto.close()
  })

  test('en Mac el atajo dice ⌘K', async ({ browser }) => {
    const contexto = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    })
    const page = await contexto.newPage()
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' })
      Object.defineProperty(Navigator.prototype, 'userAgentData', {
        get: () => ({ platform: 'macOS' }),
      })
    })
    await login({ page, user: testUser })
    await expect(page.locator('.inbal-menu__buscar kbd')).toHaveText('⌘K')

    // Superadministrador cabe en una línea en la tarjeta del menú.
    const rol = page.locator('.inbal-menu__nombre small')
    await expect(rol).toHaveText(/Super­administrador/)
    const { alto, linea } = await rol.evaluate((el) => ({
      alto: el.getBoundingClientRect().height,
      linea: parseFloat(getComputedStyle(el).lineHeight),
    }))
    expect(alto).toBeLessThan(linea * 1.5)
    await contexto.close()
  })
})
