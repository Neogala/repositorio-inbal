import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// INBAL-256: cada archivo guarda quién lo autorizó y cómo puede usarse. Lo registra quien
// valida derechos; un editor lo ve pero no lo cambia, y el público no lo recibe.
const editor = {
  email: `e2e-permisos-${randomBytes(4).toString('hex')}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}

test.describe('Permisos de uso de los archivos', () => {
  test.describe.configure({ mode: 'serial' })
  let admin: Page
  let editorPage: Page
  let mediaId: number
  let original: unknown

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'users',
      data: { ...editor, rol: 'editor', acervo: 'MAM' },
      overrideAccess: true,
    })
    // Una imagen de una obra publicada del MAM: el editor la puede abrir.
    const { docs } = await payload.find({
      collection: 'obras',
      where: {
        and: [
          { museo: { equals: 'MAM' } },
          { publicada: { equals: true } },
          { imagen: { exists: true } },
        ],
      },
      depth: 0,
      limit: 1,
    })
    mediaId = docs[0].imagen as number
    const media = await payload.findByID({ collection: 'media', id: mediaId, depth: 0 })
    original = media.permisos ?? null
    // Sin Origin, la protección CSRF de Payload ignora la sesión en page.request.
    const contexto = { extraHTTPHeaders: { origin: URL_E2E } }
    admin = await (await browser.newContext(contexto)).newPage()
    await login({ page: admin, user: testUser })
    editorPage = await (await browser.newContext(contexto)).newPage()
    await login({ page: editorPage, user: editor })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.update({
      collection: 'media',
      id: mediaId,
      data: { permisos: original ?? { uso: 'por-confirmar' } } as never,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { equals: editor.email } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  test('quien valida derechos registra quién autorizó el archivo y cómo se usa', async () => {
    await admin.goto(`/admin/collections/media/${mediaId}`)
    await expect(admin.getByText('Permisos de uso', { exact: true })).toBeVisible()
    await admin.locator('#field-permisos__autorizadoPor').fill('Coordinación de Artes Visuales')
    await admin
      .locator('#field-permisos__restricciones')
      .fill('Dar crédito al fotógrafo. No usar en medios impresos.')
    await admin.getByRole('button', { name: /^Guardar/ }).click()
    await expect(admin.locator('#field-permisos__autorizadoPor')).toHaveValue(
      'Coordinación de Artes Visuales',
    )
    await admin.reload()
    await expect(admin.locator('#field-permisos__autorizadoPor')).toHaveValue(
      'Coordinación de Artes Visuales',
    )
  })

  test('el editor lo ve pero no lo cambia', async () => {
    const r = await editorPage.request.get(`/api/media/${mediaId}?depth=0`)
    expect(r.ok()).toBe(true)
    expect((await r.json()).permisos?.autorizadoPor).toBe('Coordinación de Artes Visuales')

    await editorPage.request.patch(`/api/media/${mediaId}`, {
      data: { permisos: { autorizadoPor: 'Otra persona', uso: 'dominio-publico' } },
    })
    const despues = await (await admin.request.get(`/api/media/${mediaId}?depth=0`)).json()
    expect(despues.permisos.autorizadoPor).toBe('Coordinación de Artes Visuales')

    await editorPage.goto(`/admin/collections/media/${mediaId}`)
    await expect(editorPage.locator('#field-permisos__autorizadoPor')).toBeDisabled()
  })

  test('el público no recibe los permisos internos', async ({ request }) => {
    const r = await request.get(`/api/media/${mediaId}?depth=0`)
    expect(r.ok()).toBe(true)
    expect((await r.json()).permisos).toBeUndefined()
  })
})
