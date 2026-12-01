import { expect, test, type Browser } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// INBAL-323: Editor y Responsable de acervo, al entrar directo a Acervos o Curadurías, ven una
// vista de consulta sin acciones de alta; el servidor sigue sin dejarlos guardar. Contenidos y
// Superadministrador conservan sus acciones.
const cuenta = (nombre: string) => ({
  email: `e2e-323-${nombre}-${randomBytes(4).toString('hex')}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
})
const editor = cuenta('editor')
const responsable = cuenta('responsable')
const contenidos = cuenta('contenidos')

const modulos = [
  { ruta: 'acervos', boton: '+ Agregar acervo', titulo: 'Acervos' },
  { ruta: 'curadurias', boton: '+ Agregar curaduría', titulo: 'Curadurías' },
] as const

async function entrar(browser: Browser, usuario: { email: string; password: string }) {
  // Sin Origin, la protección CSRF de Payload ignora la sesión en page.request.
  const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
  const page = await contexto.newPage()
  await login({ page, user: usuario })
  return page
}

test.describe('Acciones de alta según el rol (INBAL-323)', () => {
  test.beforeAll(async () => {
    await seedTestUser()
    const payload = await getPayload({ config })
    for (const [u, data] of [
      [editor, { rol: 'editor', acervo: 'MAM' }],
      [responsable, { rol: 'responsable', acervo: 'MAM' }],
      // Como las cuentas de contenidos que ya existían: con el permiso de exportar (INBAL-327).
      [contenidos, { rol: 'contenidos', exportaExcel: true }],
    ] as const)
      await payload.create({ collection: 'users', data: { ...u, ...data }, overrideAccess: true })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'users',
      where: { email: { in: [editor.email, responsable.email, contenidos.email] } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  for (const [rol, usuario] of [
    ['editor', editor],
    ['responsable', responsable],
  ] as const) {
    test(`${rol}: Acervos y Curadurías son de consulta y el servidor no deja crear`, async ({
      browser,
    }) => {
      const page = await entrar(browser, usuario)
      for (const m of modulos) {
        await page.goto(`/admin/collections/${m.ruta}`)
        await expect(page.getByRole('heading', { name: m.titulo, level: 1 })).toBeVisible()
        await expect(page.getByText(/Solo consulta/)).toBeVisible()
        // Espera a que carguen las tarjetas antes de comprobar que no hay alta.
        await expect(page.locator('.inbal-tarjeta--cargando')).toHaveCount(0)
        await expect(page.getByRole('button', { name: m.boton })).toHaveCount(0)
        // Al abrir uno, se consulta sin opciones para guardar, duplicar ni crear otro.
        await page.locator('.inbal-tarjeta__abrir').first().click()
        const cajon = page.locator('.drawer--is-open')
        await expect(cajon).toBeVisible()
        await expect(
          cajon.getByRole('button', { name: /^(Guardar|Publicar|Duplicar)/ }),
        ).toHaveCount(0)
        await expect(cajon.getByRole('link', { name: /Crear nuev/ })).toHaveCount(0)

        // Acceso directo al formulario de alta: una restricción clara y nada con qué guardar.
        await page.goto(`/admin/collections/${m.ruta}/create`)
        await expect(page.getByText(/Tu rol no permite ver esta página/)).toBeVisible()
        await expect(page.getByText(/Tu sesión terminó/)).toHaveCount(0)
        await expect(page.getByRole('button', { name: /^Guardar|^Publicar/ })).toHaveCount(0)

        const r = await page.request.post(`/api/${m.ruta}`, {
          data: { nombre: 'No debe crearse', titulo: 'No debe crearse', slug: `no-${rol}` },
        })
        expect(r.status()).toBe(403)
      }
      // En Obras sí puede crear: el botón sigue ahí.
      await page.goto('/admin/collections/obras')
      await expect(page.getByRole('button', { name: '+ Nueva obra' })).toBeVisible()
      await page.context().close()
    })
  }

  test('contenidos conserva el alta de Acervos y Curadurías, pero no la de obras', async ({
    browser,
  }) => {
    const page = await entrar(browser, contenidos)
    for (const m of modulos) {
      await page.goto(`/admin/collections/${m.ruta}`)
      await expect(page.getByRole('button', { name: m.boton })).toBeVisible()
      await expect(page.getByText(/Solo consulta/)).toHaveCount(0)
    }
    await page.goto('/admin/collections/obras')
    await expect(page.getByRole('button', { name: /Exportar/ })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Nueva obra' })).toHaveCount(0)
    // El buscador (Ctrl K) tampoco ofrece altas que no puede completar.
    await page.keyboard.press('ControlOrMeta+k')
    const buscador = page.getByRole('dialog', { name: 'Buscar en el panel' })
    await expect(buscador.getByRole('option', { name: /Inicio/ })).toBeVisible()
    await expect(buscador.getByRole('option', { name: /Nueva obra/ })).toHaveCount(0)
    await page.context().close()
  })

  test('el superadministrador conserva todas las altas', async ({ browser }) => {
    const page = await entrar(browser, testUser)
    for (const m of modulos) {
      await page.goto(`/admin/collections/${m.ruta}`)
      await expect(page.getByRole('button', { name: m.boton })).toBeVisible()
    }
    await page.goto('/admin/collections/obras')
    await expect(page.getByRole('button', { name: '+ Nueva obra' })).toBeVisible()
    await page.context().close()
  })
})
