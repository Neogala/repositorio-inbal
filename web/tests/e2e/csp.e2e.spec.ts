import { expect, test, type Page } from '@playwright/test'

import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// La política de seguridad se aplica solo en el build de producción, el que corre el CI.
// Una regla de más rompe páginas sin ningún otro aviso: aquí se ve lo que bloquearía.
test.skip(!process.env.CI, 'solo contra el build de producción')

const PUBLICAS = [
  '/',
  '/obras',
  '/acervos',
  '/conexiones',
  '/curadurias',
  '/curadurias/paisaje-y-territorio',
  '/investigacion?todas=1',
  '/artistas',
]

const PANEL = [
  '/admin',
  '/admin/collections/obras',
  '/admin/collections/obras/create',
  '/admin/collections/media',
  '/admin/collections/curadurias',
  '/admin/collections/users',
  '/admin/globals/inicio',
]

function vigilar(page: Page) {
  const bloqueos: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) bloqueos.push(m.text().slice(0, 200))
  })
  return bloqueos
}

test.describe('Política de seguridad de contenido', () => {
  test.beforeAll(seedTestUser)
  test.afterAll(cleanupTestUser)

  test('se aplica de verdad', async ({ request }) => {
    const r = await request.get('/')
    expect(r.headers()['content-security-policy']).toContain("default-src 'self'")
  })

  for (const ruta of PUBLICAS) {
    test(`no bloquea nada en ${ruta}`, async ({ page }) => {
      const bloqueos = vigilar(page)
      await page.goto(ruta, { waitUntil: 'networkidle' })
      expect(bloqueos).toEqual([])
    })
  }

  test('no bloquea nada en el panel', async ({ page }) => {
    test.setTimeout(120_000)
    const bloqueos = vigilar(page)
    await login({ page, user: testUser })
    for (const ruta of PANEL) await page.goto(ruta, { waitUntil: 'networkidle' })
    expect(bloqueos).toEqual([])
  })
})
