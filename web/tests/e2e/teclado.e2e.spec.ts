import { expect, test } from '@playwright/test'

// Lo que axe no revisa: recorrer el sitio con Tab. Requiere las obras del prototipo cargadas:
// npm run importar:prototipo

const RUTAS = [
  '/',
  '/obras',
  '/acervos',
  '/curadurias',
  '/curadurias/paisaje-y-territorio',
  '/investigacion?todas=1',
]

test.describe('Teclado', () => {
  test('el primer Tab ofrece saltar al contenido', async ({ page }) => {
    await page.goto('/obras')
    await page.keyboard.press('Tab')
    const saltar = page.getByRole('link', { name: 'Saltar al contenido' })
    await expect(saltar).toBeFocused()
    await expect(saltar).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()
  })

  for (const ruta of RUTAS) {
    test(`el foco siempre se ve en ${ruta}`, async ({ page }) => {
      await page.goto(ruta, { waitUntil: 'networkidle' })
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab')
        // Con espera: varios botones animan el contorno con transition: all.
        await expect
          .poll(() =>
            page.evaluate(() => {
              const e = document.activeElement as HTMLElement
              // El indicador de Next solo existe en desarrollo.
              if (!e || e === document.body || e.tagName === 'NEXTJS-PORTAL') return null
              const s = getComputedStyle(e)
              const visible = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
              return visible ? null : `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)}`
            }),
          )
          .toBeNull()
      }
    })
  }

  test.describe('en celular', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('Escape cierra el menú y el foco regresa al botón', async ({ page }) => {
      await page.goto('/obras', { waitUntil: 'networkidle' })
      const abrir = page.getByRole('button', { name: 'Abrir menú' })
      await abrir.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(abrir).toBeFocused()
    })
  })
})
