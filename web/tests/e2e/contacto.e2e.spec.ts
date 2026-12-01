import { expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-309: el contacto con curadurías de Investigación valida, envía y la consulta llega
// al panel (Consultas). Sin RESEND_API_KEY no sale correo: queda como "Sin correo del acervo".
const correo = `visitante-${randomBytes(3).toString('hex')}@ejemplo.mx`

test.describe('Contacto con curadurías', () => {
  test.beforeAll(async () => {
    await seedTestUser()
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'consultas',
      where: { correo: { equals: correo } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  test('valida junto a cada campo, envía y la consulta llega al panel', async ({ page }) => {
    await page.goto('/investigacion#contacto')
    const form = page.locator('#contacto form')
    await form.getByRole('button', { name: 'Enviar consulta' }).click()

    // Los avisos salen junto a su campo y el foco va al primero.
    await expect(page.locator('#contacto-nombre-error')).toHaveText('Escribe tu nombre.')
    await expect(page.locator('#contacto-correo-error')).toBeVisible()
    await expect(page.locator('#contacto-acervo-error')).toBeVisible()
    await expect(page.locator('#contacto-privacidad-error')).toBeVisible()
    await expect(page.locator('#contacto-nombre')).toBeFocused()
    await expect(page.locator('#contacto-nombre')).toHaveAttribute('aria-invalid', 'true')

    await page.locator('#contacto-nombre').fill('Visitante de prueba')
    await expect(page.locator('#contacto-nombre-error')).toHaveCount(0)
    await page.locator('#contacto-correo').fill(correo)
    const acervo = page.locator('#contacto-acervo')
    const opcion = await acervo.locator('option').nth(1).getAttribute('value')
    await acervo.selectOption(opcion!)
    await page.locator('#contacto-obra').fill('13154')
    await page
      .locator('#contacto-mensaje')
      .fill('Quisiera consultar la ficha completa de esta obra.')
    await page.getByLabel('Acepto el aviso de privacidad.').check()
    // Una persona tarda unos segundos en llenar el formulario.
    await page.waitForTimeout(3200)
    await form.getByRole('button', { name: 'Enviar consulta' }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Recibimos tu consulta' }),
    ).toBeVisible()
    await expect(page.locator('#contacto-mensaje')).toHaveValue('')

    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'consultas',
      where: { correo: { equals: correo } },
      overrideAccess: true,
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ nombre: 'Visitante de prueba', acervo: opcion, obra: '13154' })
    expect(docs[0].estado).toMatch(/sin-envio|enviada|fallo/)

    // En el panel aparece en Consultas.
    await login({ page, user: testUser })
    await page.goto('/admin/collections/consultas')
    await expect(page.locator('.inbal-registros')).toContainText('Visitante de prueba')
  })

  test('si el servidor no responde, el texto se conserva para reintentar', async ({ page }) => {
    await page.route('**/api/consultas/enviar', (r) => r.abort())
    await page.goto('/investigacion#contacto')
    await page.locator('#contacto-nombre').fill('Sin conexión')
    await page.locator('#contacto-mensaje').fill('Este texto no se debe perder al fallar.')
    await page.locator('#contacto form').getByRole('button', { name: 'Enviar consulta' }).click()
    await expect(page.locator('#contacto').getByRole('alert')).toContainText('revisa tu conexión')
    await expect(page.locator('#contacto-mensaje')).toHaveValue(
      'Este texto no se debe perder al fallar.',
    )
  })
})
