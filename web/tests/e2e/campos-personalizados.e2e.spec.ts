import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'
import { randomBytes } from 'node:crypto'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-334: el superadministrador agrega, guarda y quita campos personalizados en la ficha.
const sig = String(9_700_000 + Math.floor(Math.random() * 90_000))
const s = randomBytes(3).toString('hex')

test.describe('Ficha de obra: campos personalizados', () => {
  let page: Page
  let obraId: number

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig,
        titulo: `Campos personalizados ${s}`,
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
      },
    })
    obraId = obra.id
    page = await browser.newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'obras', id: obraId, overrideAccess: true, trash: true })
    await payload.db.deleteMany({ collection: 'bitacora', where: { sigropam: { equals: sig } } })
    await cleanupTestUser()
  })

  test('agrega dos, guarda, se conservan al recargar y quita uno', async () => {
    const payload = await getPayload({ config })
    await page.goto(`/admin/collections/obras/${obraId}`)
    await page.getByText('Catálogo', { exact: true }).click()
    const grupo = page.locator('#field-camposPersonalizados')
    await expect(page.getByText('Campos personalizados', { exact: true })).toBeVisible()

    const agregar = page.getByRole('button', { name: 'Añadir campo personalizado' })
    await agregar.click()
    await page.locator('#field-camposPersonalizados__0__nombre').fill('Procedencia')
    await page
      .locator('#field-camposPersonalizados__0__contenido')
      .fill('Colección particular, adquisición en 1985.')
    await agregar.click()
    await page.locator('#field-camposPersonalizados__1__nombre').fill('Exposiciones')
    await page.locator('#field-camposPersonalizados__1__contenido').fill('MAM, 1990.')
    // El encabezado de cada uno lleva su nombre.
    await expect(grupo.getByText('Procedencia').first()).toBeVisible()

    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(page.getByText('Se actualizó con éxito').first()).toBeVisible()
    await expect
      .poll(async () =>
        (
          (await payload.findByID({ collection: 'obras', id: obraId })).camposPersonalizados ?? []
        ).map((c) => c.nombre),
      )
      .toEqual(['Procedencia', 'Exposiciones'])

    await page.reload()
    await page.getByText('Catálogo', { exact: true }).click()
    await expect(page.locator('#field-camposPersonalizados__0__nombre')).toHaveValue('Procedencia')
    await expect(page.locator('#field-camposPersonalizados__1__contenido')).toHaveValue(
      'MAM, 1990.',
    )

    // Quitar el segundo desde su menú de fila.
    await page.locator('#camposPersonalizados-row-1 .array-actions__button').click()
    await page
      .getByRole('button', { name: /Eliminar|Quitar|Remove/ })
      .first()
      .click()
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(page.getByText('Se actualizó con éxito').first()).toBeVisible()
    await expect
      .poll(async () =>
        (
          (await payload.findByID({ collection: 'obras', id: obraId })).camposPersonalizados ?? []
        ).map((c) => c.nombre),
      )
      .toEqual(['Procedencia'])
  })
})
