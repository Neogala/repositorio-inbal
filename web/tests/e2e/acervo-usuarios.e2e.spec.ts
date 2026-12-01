import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// INBAL-325: un acervo recién guardado (sin obras y sin publicar) aparece en el selector de
// acervo de Usuarios con su nombre, se asigna, se conserva y el editor trabaja en él.
const marca = randomBytes(3).toString('hex')
const nombreAcervo = `QA-PRUEBA Nuevo acervo ${marca}`
const correoNuevo = `e2e-325-nuevo-${marca}@coleccion-inbal.test`
const existente = {
  email: `e2e-325-existente-${marca}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}

test.describe('Acervo de Usuarios desde el catálogo (INBAL-325)', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let acervoId: number
  let clave: string

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    const acervo = await payload.create({
      collection: 'acervos',
      data: {
        nombre: nombreAcervo,
        siglas: `QA ${marca}`,
        semblanza: 'Semblanza de prueba.',
        slug: `qa-325-${marca}`,
        publicada: false,
      },
      overrideAccess: true,
    })
    acervoId = acervo.id
    clave = acervo.claveObras as string
    await payload.create({
      collection: 'users',
      data: { ...existente, nombre: `Existente 325 ${marca}`, rol: 'editor', acervo: 'MAM' },
      overrideAccess: true,
    })
    page = await browser.newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'users',
      where: { email: { in: [correoNuevo, existente.email] } },
      overrideAccess: true,
    })
    await payload.delete({ collection: 'acervos', id: acervoId, overrideAccess: true })
    await cleanupTestUser()
  })

  test('el acervo nuevo aparece una vez y se asigna al crear un usuario', async () => {
    await page.goto('/admin/collections/users')
    await page.getByRole('button', { name: '+ Nuevo usuario' }).click()
    const modal = page.getByRole('dialog', { name: 'Nuevo usuario' })
    await modal.getByLabel('Nombre', { exact: true }).fill(`Nueva 325 ${marca}`)
    await modal.getByLabel('Correo').fill(correoNuevo)
    await modal.getByRole('button', { name: 'Generar' }).click()
    await modal.getByRole('radio', { name: /Editor de acervo/ }).check()

    const grupo = modal.getByRole('radiogroup', { name: 'Acervo' })
    await expect(grupo.getByRole('radio', { name: nombreAcervo })).toHaveCount(1)
    // Los nombres salen del catálogo y no se repiten.
    const nombres = await grupo
      .getByRole('radio')
      .evaluateAll((els) => els.map((e) => e.parentElement?.textContent?.trim()))
    expect(new Set(nombres).size).toBe(nombres.length)
    await grupo.getByRole('radio', { name: nombreAcervo }).check()
    await modal.getByRole('button', { name: 'Crear usuario' }).click()
    await expect(modal).toBeHidden()

    await page.reload()
    await page.getByRole('button', { name: new RegExp(`Nueva 325 ${marca}`) }).click()
    const edicion = page.getByRole('dialog', { name: `Nueva 325 ${marca}` })
    await expect(edicion.getByRole('radio', { name: nombreAcervo })).toBeChecked()
    await page.keyboard.press('Escape')
  })

  test('se reasigna al editar un usuario existente', async () => {
    await page.getByRole('button', { name: new RegExp(`Existente 325 ${marca}`) }).click()
    const modal = page.getByRole('dialog', { name: `Existente 325 ${marca}` })
    await expect(modal.getByRole('radio', { name: 'Museo de Arte Moderno' })).toBeChecked()
    await modal.getByRole('radio', { name: nombreAcervo }).check()
    await modal.getByRole('button', { name: 'Guardar' }).click()
    await expect(modal).toBeHidden()

    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: existente.email } },
      overrideAccess: true,
    })
    expect(docs[0]?.acervo).toBe(clave)
  })

  test('el editor asignado trabaja en ese acervo', async ({ browser }) => {
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const editor = await contexto.newPage()
    await login({ page: editor, user: existente })
    await editor.goto('/admin/collections/obras/create')
    await editor.locator('.tabs-field__tab-button', { hasText: 'Catálogo' }).click()
    const campo = editor
      .locator('label', { hasText: /^Acervo/ })
      .locator('xpath=ancestor::div[contains(@class, "field-type")][1]')
    await expect(campo.locator('.rs__single-value')).toHaveText(nombreAcervo)
    await campo.locator('.rs__control').click()
    await expect(editor.locator('.rs__option')).toHaveCount(1)
    await contexto.close()
  })
})
