import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Listas propias de catálogos, Audios, Documentos y Bitácora (INBAL-295 fase 5):
// buscan sin acentos en el servidor, filtran, ordenan y abren el registro en un cajón.
test.describe('Panel: listas de catálogos y archivos', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  const marca = `E2E${Date.now().toString(36).toUpperCase()}`
  const ids: number[] = []

  test.beforeAll(async ({ browser }) => {
    const payload = await getPayload({ config })
    for (const [i, nombre, activo] of [
      [1, `Ñúñez ${marca}, Ánfora`, true],
      [2, `Zeta ${marca}, Inactiva`, false],
    ] as const) {
      const doc = await payload.create({
        collection: 'autores',
        data: { nombre, clave: `${marca}-${i}`, activo },
        overrideAccess: true,
      })
      ids.push(doc.id)
    }
    await seedTestUser()
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    for (const id of ids) await payload.delete({ collection: 'autores', id, overrideAccess: true })
    await cleanupTestUser()
  })

  test('busca sin acentos, filtra desactivados y ordena', async () => {
    await page.goto('/admin/collections/autores')
    await expect(page.getByRole('heading', { level: 1, name: 'Autores' })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Nuevo autor' })).toBeVisible()

    const buscar = page.getByPlaceholder('Nombre, variante o clave')
    await buscar.fill(`nunez ${marca.toLowerCase()}`)
    await expect(page.locator('.inbal-registro')).toHaveCount(1)
    await expect(page.locator('.inbal-registro')).toContainText(`Ñúñez ${marca}, Ánfora`)

    await buscar.fill(marca)
    await expect(page.locator('.inbal-registro')).toHaveCount(2)
    await page.getByRole('button', { name: /^Desactivados/ }).click()
    await expect(page.locator('.inbal-registro')).toHaveCount(1)
    await expect(page.locator('.inbal-registro')).toContainText('Desactivado')

    await page.getByRole('button', { name: /^Todos/ }).click()
    await page.getByRole('button', { name: 'Ordenar por nombre' }).click()
    await expect(page.locator('.inbal-registro').first()).toContainText('Zeta')
  })

  test('abre el registro en el cajón y lo guarda', async () => {
    await page.getByPlaceholder('Nombre, variante o clave').fill(`${marca}-1`)
    await expect(page.locator('.inbal-registro')).toHaveCount(1)
    await page.locator('.inbal-registro').click()
    const cajon = page.locator('.doc-drawer')
    await expect(cajon.getByRole('textbox', { name: /Nombre/ }).first()).toHaveValue(
      `Ñúñez ${marca}, Ánfora`,
    )
    await cajon
      .getByRole('textbox', { name: /Nombre/ })
      .first()
      .fill(`Ñúñez ${marca}, Ánfora II`)
    await cajon.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.locator('.inbal-registro')).toContainText('Ánfora II')
  })

  test('Audios, Documentos y Bitácora usan la misma lista', async () => {
    for (const [ruta, titulo] of [
      ['/admin/collections/audios', 'Audios'],
      ['/admin/collections/documentos', 'Documentos'],
      ['/admin/collections/bitacora', 'Bitácora'],
    ]) {
      await page.goto(ruta)
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible()
      await expect(page.locator('.inbal-registros')).toBeVisible()
    }
    // La bitácora no se edita: no hay botón de alta.
    await expect(page.locator('.inbal-galeria__herramientas .inbal-btn--primario')).toHaveCount(0)
  })
})
