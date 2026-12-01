import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-249: borrar una obra desde el panel la manda a la papelera (pide confirmación), queda
// oculta y desde Obras > Papelera se restaura.
const SIGROPAM = '999249'

test.describe('Papelera de obras', () => {
  test.beforeAll(async () => {
    await seedTestUser()
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { equals: SIGROPAM } },
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { sigropam: { equals: SIGROPAM } },
    })
    await cleanupTestUser()
  })

  test('se manda a la papelera con confirmación y se restaura oculta', async ({ page }) => {
    test.setTimeout(90_000)
    const payload = await getPayload({ config })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: SIGROPAM,
        titulo: 'Obra para la papelera',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        derechos: 'libre',
        revision: 'aprobada',
        publicada: true,
      },
    })
    await login({ page, user: testUser })

    await page.goto(`/admin/collections/obras/${obra.id}`)
    await page.locator('.doc-controls__popup button').first().click()
    await page.locator('.popup__content').getByText('Eliminar').click()
    const dialogo = page.getByRole('dialog')
    await expect(dialogo).toContainText('a la papelera')
    await dialogo.getByRole('button', { name: 'Confirmar' }).click()
    await expect
      .poll(
        async () =>
          (await payload.findByID({ collection: 'obras', id: obra.id, trash: true })).deletedAt,
      )
      .toBeTruthy()
    const enPapelera = await payload.findByID({ collection: 'obras', id: obra.id, trash: true })
    expect(enPapelera.publicada).toBe(false)
    // El público ya no la ve.
    expect((await page.request.get(`/obras/${SIGROPAM}`)).status()).toBe(404)

    // Desde la galería de Obras se llega a la papelera.
    await page.goto('/admin/collections/obras')
    await page
      .locator('.inbal-galeria__herramientas')
      .getByRole('link', { name: 'Papelera' })
      .click()
    await expect(page).toHaveURL(/\/admin\/collections\/obras\/trash/)
    const fila = page.getByRole('row').filter({ hasText: 'Obra para la papelera' })
    await expect(fila).toBeVisible()
    // El título abre la obra dentro de la papelera (antes llevaba a la ruta normal, 404, y
    // regresaba a la galería), de solo lectura y sin mandarla a revisión.
    await fila.getByRole('link', { name: 'Obra para la papelera' }).click()
    await expect(page).toHaveURL(new RegExp(`/admin/collections/obras/trash/${obra.id}$`))
    await expect(page.getByText('está en la papelera y es de solo lectura')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Restaurar' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Enviar a revisión/i })).toHaveCount(0)
    await page.goBack()
    await expect(fila).toBeVisible()
    await fila.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Restaurar' }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
    await expect
      .poll(
        async () =>
          (await payload.findByID({ collection: 'obras', id: obra.id, trash: true })).deletedAt ??
          null,
      )
      .toBeNull()
    const restaurada = await payload.findByID({ collection: 'obras', id: obra.id })
    expect(restaurada.publicada).toBe(false)
    const bitacora = await payload.find({
      collection: 'bitacora',
      where: { sigropam: { equals: SIGROPAM } },
      sort: 'createdAt',
    })
    expect(bitacora.docs.map((b) => b.accion)).toEqual(
      expect.arrayContaining(['papelera', 'restauro']),
    )

    // Los últimos cambios de la obra también lo dicen, no "Editó".
    await page.goto(`/admin/collections/obras/${obra.id}`)
    const historial = page.locator('.inbal-usos').filter({ hasText: 'Últimos cambios' })
    await expect(historial).toContainText('Restauró')
    await expect(historial).toContainText('Envió a la papelera')
  })
})
