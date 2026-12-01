import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-143: una cifra de la portada puede calcularse sola del catálogo publicado en lugar
// de escribirse a mano. Se guarda por la API como un usuario del panel (así el sitio se
// regenera) y al final la portada queda como estaba.
test.describe('Cifras reales en la portada', () => {
  let original: unknown

  test.beforeAll(async () => {
    const payload = await getPayload({ config })
    original = (await payload.findGlobal({ slug: 'inicio', depth: 0 })).cifras ?? []
    await seedTestUser()
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.updateGlobal({ slug: 'inicio', data: { cifras: original } as never })
    await cleanupTestUser()
  })

  test('la cifra automática muestra las obras publicadas y la manual su número', async ({
    page,
  }) => {
    const payload = await getPayload({ config })
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { publicada: { equals: true } },
    })
    await login({ page, user: testUser })
    const r = await page.evaluate(async () => {
      const res = await fetch('/api/globals/inicio', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cifras: [
            { fuente: 'obras', texto: 'Obras publicadas' },
            { fuente: 'manual', valor: 7, texto: 'Cifra escrita a mano' },
          ],
        }),
      })
      return { ok: res.ok, texto: await res.text() }
    })
    expect(r.ok, r.texto).toBe(true)

    await page.goto('/')
    // El número va justo antes de su texto; su aria-label tiene el valor final sin esperar
    // la animación del contador.
    const cifra = (texto: string) =>
      page.getByText(texto, { exact: true }).locator('xpath=preceding-sibling::div[1]')
    await expect(cifra('Obras publicadas')).toHaveAttribute(
      'aria-label',
      totalDocs.toLocaleString('es-MX'),
    )
    await expect(cifra('Cifra escrita a mano')).toHaveAttribute('aria-label', '7')
  })

  test('una cifra manual sin número no se guarda', async ({ page }) => {
    await login({ page, user: testUser })
    const status = await page.evaluate(async () => {
      const res = await fetch('/api/globals/inicio', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cifras: [{ fuente: 'manual', texto: 'Sin número' }] }),
      })
      return res.status
    })
    expect(status).toBe(400)
  })
})
