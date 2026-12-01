import { expect, test, type Page } from '@playwright/test'

import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-332: en computadoras medianas el buscador y los botones se montaban sobre el título de
// las listas del panel. El título y cada herramienta deben verse completos, sin cruzarse.
const LISTAS = [
  ['/admin/collections/obras', 'Obras'],
  ['/admin/collections/media', 'Imágenes'],
  ['/admin/collections/users', 'Usuarios'],
  ['/admin/collections/autores', 'Autores'],
  ['/admin/collections/acervos', 'Acervos'],
  ['/admin/collections/curadurias', 'Curadurías'],
  ['/admin/collections/documentos', 'Documentos'],
  ['/admin/collections/paginas', 'Páginas'],
] as const
const ANCHOS = [1025, 1190, 1280, 1440, 1920]

type Caja = { x: number; y: number; width: number; height: number }
const seCruzan = (a: Caja, b: Caja) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test.describe('Panel: cabecera de las listas', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  for (const [ruta, titulo] of LISTAS) {
    test(`${titulo}: el título no queda debajo de las herramientas`, async () => {
      for (const ancho of ANCHOS) {
        await page.setViewportSize({ width: ancho, height: 900 })
        await page.goto(ruta)
        const h1 = page.locator('.inbal-galeria__cabeza h1')
        await expect(h1).toHaveText(titulo)
        const cabeza = (await page.locator('.inbal-galeria__cabeza').boundingBox())!
        const caja = (await h1.boundingBox())!
        const herramientas = page.locator('.inbal-galeria__herramientas > *')
        for (let i = 0; i < (await herramientas.count()); i++) {
          const h = await herramientas.nth(i).boundingBox()
          if (!h) continue
          expect(seCruzan(caja, h), `${titulo} a ${ancho} px, herramienta ${i + 1}`).toBe(false)
          expect(h.x, `${titulo} a ${ancho} px se sale por la izquierda`).toBeGreaterThanOrEqual(
            cabeza.x - 1,
          )
          expect(
            h.x + h.width,
            `${titulo} a ${ancho} px se sale por la derecha`,
          ).toBeLessThanOrEqual(cabeza.x + cabeza.width + 1)
        }
      }
    })
  }
})
