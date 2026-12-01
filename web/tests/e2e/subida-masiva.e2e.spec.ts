import { expect, test } from '@playwright/test'
import { readFileSync } from 'fs'
import path from 'path'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Una imagen llamada <ACERVO>_<No. SIGROPAM> se asigna sola a su obra.
const SIGROPAM = '999001'

test.describe('Subida masiva de imágenes', () => {
  test.beforeAll(async () => {
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'obras',
      data: { sigropam: SIGROPAM, titulo: 'Obra de prueba', autor: 'Prueba', fechaTexto: 'S/F', tecnica: 'Óleo', disciplina: 'Pintura', museo: 'MAM', publicada: false },
      overrideAccess: true,
    })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'obras', where: { sigropam: { equals: SIGROPAM } }, overrideAccess: true })
    await payload.delete({ collection: 'media', where: { filename: { like: 'PRUEBA_999001' } }, overrideAccess: true })
    await payload.delete({ collection: 'media', where: { filename: { like: 'REINTENTO_' } }, overrideAccess: true })
    await cleanupTestUser()
  })

  const archivo = (name: string) => ({
    name,
    mimeType: 'image/png',
    buffer: readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png')),
  })

  test('si el servidor falla, explica cómo seguir y al repetir se completa', async ({ page }) => {
    await login({ page, user: testUser })
    await page.goto('/admin/collections/media')
    const entrada = page.locator('input[type=file][multiple]')
    const panel = page.locator('.inbal-subidas')
    const falla = '**/api/media'
    await page.route(falla, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500 }) : r.continue()))

    await entrada.setInputFiles(archivo('REINTENTO_1.png'))
    await expect(panel.locator('li')).toContainText('El servidor falló', { timeout: 20_000 })
    await expect(panel).toContainText('No se guardó ninguna. Vuelve a elegir los mismos archivos')

    await page.unroute(falla)
    await entrada.setInputFiles(archivo('REINTENTO_1.png'))
    await expect(panel.locator('li')).toContainText('Subida', { timeout: 20_000 })
    await expect(panel.locator('.inbal-subidas__ayuda')).toHaveCount(0)
  })

  test('sin sesión se detiene y no intenta los demás archivos', async ({ page }) => {
    await login({ page, user: testUser })
    await page.goto('/admin/collections/media')
    let intentos = 0
    await page.route('**/api/media', (r) => {
      if (r.request().method() !== 'POST') return r.continue()
      intentos++
      return r.fulfill({ status: 403 })
    })

    await page
      .locator('input[type=file][multiple]')
      .setInputFiles([archivo('REINTENTO_2.png'), archivo('REINTENTO_3.png')])
    const renglones = page.locator('.inbal-subidas li')
    await expect(renglones.first()).toContainText('Entra de nuevo al panel', { timeout: 20_000 })
    await expect(renglones.last()).toContainText('No se intentó')
    expect(intentos).toBe(1)
  })

  test('sube y asigna por nombre de archivo', async ({ page }) => {
    await login({ page, user: testUser })
    await page.goto('/admin/collections/media')
    await page.locator('input[type=file][multiple]').setInputFiles(path.resolve('tests/fixtures/PRUEBA_999001.png'))
    await expect(page.locator('.inbal-subidas li').first()).toContainText('Asignada', { timeout: 20_000 })

    const payload = await getPayload({ config })
    const { docs } = await payload.find({ collection: 'obras', where: { sigropam: { equals: SIGROPAM } }, depth: 0 })
    expect(docs[0].imagen).toBeTruthy()
  })
})
