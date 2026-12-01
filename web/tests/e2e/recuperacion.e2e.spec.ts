import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Lo escrito se puede recuperar después de una interrupción (INBAL-247).
const SIGROPAM = '999230'
const otro = {
  email: `e2e-otro-${randomBytes(4).toString('hex')}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}

test.describe('Copia de recuperación', () => {
  let id: number

  const banner = (page: Page) => page.locator('.inbal-copia')
  const titulo = (page: Page) => page.locator('#field-titulo')
  const abrir = async (page: Page) => {
    await page.goto(`/admin/collections/obras/${id}`)
    await expect(titulo(page)).toHaveValue(/.+/)
  }
  // Pasa la pausa antes de guardar la copia.
  const escribir = async (page: Page, texto: string) => {
    await titulo(page).fill(texto)
    await page.waitForFunction(
      (t) =>
        Object.keys(localStorage).some(
          (k) => k.startsWith('inbal:copia:') && localStorage.getItem(k)?.includes(t),
        ),
      texto,
    )
  }

  test.beforeAll(async () => {
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.create({ collection: 'users', data: { ...otro, rol: 'admin' }, overrideAccess: true })
    const obra = await payload.create({
      collection: 'obras',
      data: { sigropam: SIGROPAM, titulo: 'Original', autor: 'Prueba', fechaTexto: 'S/F', tecnica: 'Óleo', disciplina: 'Pintura', museo: 'MAM', publicada: false },
    })
    id = obra.id
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'obras', id, overrideAccess: true })
    await payload.delete({
      collection: 'users',
      where: { email: { equals: otro.email } },
      overrideAccess: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { sigropam: { equals: SIGROPAM } },
    })
    await cleanupTestUser()
  })

  test('tras cerrar la pestaña se recupera y al guardar desaparece', async ({ page, context }) => {
    await login({ page, user: testUser })
    await abrir(page)
    await escribir(page, 'Escrito sin guardar')

    const nueva = await context.newPage()
    await page.close()
    await abrir(nueva)
    await expect(titulo(nueva)).toHaveValue('Original')
    await nueva.getByRole('button', { name: 'Recuperar' }).click()
    await expect(titulo(nueva)).toHaveValue('Escrito sin guardar')
    await expect(banner(nueva)).toHaveCount(0)

    await nueva.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(nueva.getByText('Se actualizó con éxito').first()).toBeVisible()
    await nueva.reload()
    await expect(titulo(nueva)).toHaveValue('Escrito sin guardar')
    await expect(banner(nueva)).toHaveCount(0)
  })

  test('sin internet al guardar no se pierde lo escrito', async ({ page, context }) => {
    await login({ page, user: testUser })
    await abrir(page)
    await escribir(page, 'Sin internet')
    await context.setOffline(true)
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(titulo(page)).toHaveValue('Sin internet')
    await context.setOffline(false)

    await abrir(page)
    await expect(banner(page)).toBeVisible()
    await page.getByRole('button', { name: 'Descartar' }).click()
    await expect(banner(page)).toHaveCount(0)
    await page.reload()
    await expect(titulo(page)).toBeVisible()
    await expect(banner(page)).toHaveCount(0)
  })

  test('sigue disponible cuando termina la sesión, y no para otra persona', async ({
    page,
    context,
  }) => {
    await login({ page, user: testUser })
    await abrir(page)
    await escribir(page, 'Antes de que expire')

    await context.clearCookies()
    await login({ page, user: otro })
    await abrir(page)
    await expect(titulo(page)).toBeVisible()
    await expect(banner(page)).toHaveCount(0)

    await context.clearCookies()
    await login({ page, user: testUser })
    await abrir(page)
    await expect(banner(page)).toBeVisible()
  })

  test('cerrar sesión borra la copia', async ({ page }) => {
    await login({ page, user: testUser })
    await abrir(page)
    await escribir(page, 'Antes de salir')
    await page.getByRole('link', { name: 'Cerrar sesión' }).click()
    // Con cambios sin guardar el panel pregunta primero.
    await page.getByRole('button', { name: 'Salir de todos modos' }).click()
    await page.waitForURL(/login/)
    await expect(page.locator('#field-email')).toBeVisible()
    const copias = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('inbal:copia:')),
    )
    expect(copias).toEqual([])
  })

  test('una obra nueva también se recupera', async ({ page }) => {
    await login({ page, user: testUser })
    await page.goto('/admin/collections/obras/create')
    await expect(titulo(page)).toBeVisible()
    await escribir(page, 'Obra nueva sin guardar')
    await page.reload()
    await page.getByRole('button', { name: 'Recuperar' }).click()
    await expect(titulo(page)).toHaveValue('Obra nueva sin guardar')
    await page.evaluate(() => localStorage.clear())
  })
})
