import { expect, test, type Browser } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// Reportes de Vania del 5 nov sobre los roles del panel (INBAL-314 a 318).
const cuenta = (nombre: string) => ({
  email: `e2e-${nombre}-${randomBytes(4).toString('hex')}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
})
const editor = cuenta('editor-mam')
const sinAcervo = cuenta('editor-sin')
const contenidos = cuenta('contenidos')
const sigropam = `9${Date.now().toString().slice(-8)}`
const sigropamManual = `8${Date.now().toString().slice(-8)}`

async function entrar(browser: Browser, usuario: { email: string; password: string }) {
  // Sin Origin, la protección CSRF de Payload ignora la sesión en page.request.
  const page = await (await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })).newPage()
  await login({ page, user: usuario })
  return page
}

const catalogo = {
  autores: 'autorCat',
  tecnicas: 'tecnicaCat',
  disciplinas: 'disciplinaCat',
} as const
type Catalogo = keyof typeof catalogo

test.describe('Roles del panel (INBAL-314 a 318)', () => {
  test.describe.configure({ mode: 'serial' })
  let obraId: number
  // Términos temporales: la ficha pide autor, técnica y disciplina del catálogo.
  const terminos: { coleccion: Catalogo; id: number }[] = []

  test.beforeAll(async () => {
    await seedTestUser()
    const payload = await getPayload({ config })
    for (const [u, data] of [
      [editor, { rol: 'editor', acervo: 'MAM' }],
      [sinAcervo, { rol: 'editor' }],
      [contenidos, { rol: 'contenidos' }],
    ] as const)
      await payload.create({ collection: 'users', data: { ...u, ...data }, overrideAccess: true })
    for (const coleccion of Object.keys(catalogo) as Catalogo[]) {
      const termino = await payload.create({
        collection: coleccion,
        data: { clave: `E2E-${sigropam}-${coleccion}`, nombre: `Prueba roles ${coleccion}` },
        overrideAccess: true,
      })
      terminos.push({ coleccion, id: termino.id })
    }
    // Ficha aprobada, oculta, sin imagen y con derechos por confirmar (el caso de la 314).
    const obra = await payload.create({
      collection: 'obras',
      data: {
        titulo: 'Ficha de prueba de roles',
        sigropam,
        museo: 'MAM',
        fechaTexto: 'S/F',
        tecnica: 'Óleo sobre tela',
        disciplina: 'Pintura',
        derechos: 'por-confirmar',
        publicada: false,
        revision: 'aprobada',
      },
      overrideAccess: true,
    })
    obraId = obra.id
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: [sigropam, sigropamManual] } },
      overrideAccess: true,
    })
    for (const { coleccion, id } of terminos)
      await payload.delete({ collection: coleccion, id, overrideAccess: true })
    for (const u of [editor, sinAcervo, contenidos])
      await payload.delete({
        collection: 'users',
        where: { email: { equals: u.email } },
        overrideAccess: true,
      })
    await cleanupTestUser()
  })

  test('314: con derechos por confirmar no se publica, aunque no tenga imagen', async ({
    browser,
  }) => {
    const page = await entrar(browser, contenidos)
    const r = await page.request.patch(`/api/obras/${obraId}`, { data: { publicada: true } })
    expect(r.status()).toBe(400)
    const { errors } = await r.json()
    // En español y con el nombre del campo (INBAL-315).
    expect(errors[0].message).toMatch(/^Revisa este campo/)
    expect(JSON.stringify(errors)).toContain('por confirmar')
    expect((await page.request.get(`/obras/${sigropam}`)).status()).toBe(404)
  })

  test('315: el panel deshabilita publicar y los derechos, y explica por qué', async ({
    browser,
  }) => {
    const page = await entrar(browser, contenidos)
    await page.goto(`/admin/collections/obras/${obraId}`)
    await expect(page.locator('#field-publicada')).toBeDisabled()
    await expect(page.getByText(/derechos de imagen están por confirmar/).first()).toBeVisible()
    await page.locator('.tabs-field__tab-button', { hasText: 'Datos de la imagen' }).click()
    await expect(page.getByText(/Solo lectura: los derechos los valida/)).toBeVisible()
  })

  test('316 y 317: el editor solo elige su acervo y su ficha queda como captura manual', async ({
    browser,
  }) => {
    const page = await entrar(browser, editor)
    await page.goto('/admin/collections/obras/create')
    await page.locator('.tabs-field__tab-button', { hasText: 'Catálogo' }).click()
    // El contenedor más cercano a la etiqueta "Acervo": la fila también es .field-type.
    const campo = page
      .locator('label', { hasText: /^Acervo/ })
      .locator('xpath=ancestor::div[contains(@class, "field-type")][1]')
    // Una obra nueva nace con su acervo (MAM) y la lista solo lo trae a él.
    await expect(campo.locator('.rs__single-value')).toHaveText(/Arte Moderno/)
    await campo.locator('.rs__control').click()
    await expect(page.locator('.rs__option')).toHaveCount(1)
    await page.keyboard.press('Escape')

    const r = await page.request.post('/api/obras', {
      data: {
        titulo: 'Captura manual de prueba',
        sigropam: sigropamManual,
        ...Object.fromEntries(terminos.map(({ coleccion, id }) => [catalogo[coleccion], id])),
        museo: 'MAM',
        fechaTexto: 'S/F',
        tecnica: 'Óleo sobre tela',
        disciplina: 'Pintura',
      },
    })
    expect(r.status(), await r.text()).toBe(201)
    const { doc } = await r.json()
    const recargada = await (await page.request.get(`/api/obras/${doc.id}?depth=0`)).json()
    expect(recargada.origen).toBe('manual')
  })

  test('353: el editor ve si la obra está publicada, sin interruptor', async ({ browser }) => {
    const page = await entrar(browser, editor)
    await page.goto(`/admin/collections/obras?estado=todas&q=${sigropam}`)
    const tarjeta = page.locator('.inbal-tarjeta', { hasText: 'Ficha de prueba de roles' })
    await expect(tarjeta).toBeVisible({ timeout: 15_000 })
    await expect(tarjeta.getByText('Oculta', { exact: true })).toBeVisible()
    await expect(tarjeta.getByRole('switch')).toHaveCount(0)
    await page.context().close()
  })

  test('318: sin acervo asignado no aparece "Ver todas"', async ({ browser }) => {
    const page = await entrar(browser, sinAcervo)
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: /Editadas hace poco/ })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver todas' })).toHaveCount(0)
  })
})
