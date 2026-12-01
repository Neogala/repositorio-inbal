import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// INBAL-320: cada ambiente tiene su panel, su base y su sitio. El panel dice en cuál se
// trabaja y sus enlaces abren el sitio del mismo ambiente. Una obra publicada, modificada
// y retirada desde el panel se refleja en su URL directa y en el buscador de ese sitio.
// La caché solo se comprueba de verdad contra el build (next start), como en el CI.
const SITIO = new URL(process.env.NEXT_PUBLIC_SITE_URL || URL_E2E).host
const SIGROPAM = `9932${String(Date.now()).slice(-4)}`
// Palabra única para encontrarla en el buscador sin chocar con otras obras.
const CLAVE = `ambiente${randomBytes(3).toString('hex')}`
const PLAZO = { timeout: 15_000, intervals: [500, 1000] }

test.describe('Ambiente del panel y reflejo en el sitio', () => {
  test.describe.configure({ mode: 'serial' })
  let admin: Page
  const creados: { obras: number[]; media: number[] } = { obras: [], media: [] }
  let idObra = 0

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    // Sin Origin, la protección CSRF de Payload ignora la cookie de sesión.
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    admin = await contexto.newPage()
    await login({ page: admin, user: testUser })

    const payload = await getPayload({ config })
    const png = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
    const imagen = await payload.create({
      collection: 'media',
      data: { alt: `Ambiente ${SIGROPAM}` },
      file: {
        data: png,
        mimetype: 'image/png',
        name: `ambiente-${randomBytes(4).toString('hex')}.png`,
        size: png.length,
      },
    })
    creados.media.push(imagen.id)
    // Oculta, como una ficha nueva del panel.
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: SIGROPAM,
        titulo: `Prueba ${CLAVE}`,
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        derechos: 'libre',
        revision: 'aprobada',
        publicada: false,
        imagen: imagen.id,
      },
    })
    idObra = obra.id
    creados.obras.push(obra.id)
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { id: { in: creados.obras } },
      overrideAccess: true,
      trash: true,
    })
    await payload.db.deleteMany({ collection: 'bitacora', where: { sigropam: { equals: SIGROPAM } } })
    await payload.delete({
      collection: 'media',
      where: { id: { in: creados.media } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  test('el panel dice en qué ambiente se trabaja y en qué sitio se ve', async ({ page }) => {
    await page.goto('/admin/login')
    const aviso = page.locator('.inbal-ambiente-login')
    await expect(aviso).toContainText('Ambiente local')
    await expect(aviso).toContainText(SITIO)

    await admin.goto('/admin')
    const franja = admin.getByRole('note', { name: 'Ambiente del panel' })
    await expect(franja).toContainText('Ambiente local')
    await expect(franja).toContainText(`Los cambios solo se ven en ${SITIO}`)
    await expect(franja.getByRole('link', { name: `Abrir ${SITIO}` })).toHaveAttribute('href', '/')
    // "Ver el sitio" del inicio nombra el sitio de este ambiente.
    await expect(admin.locator('.inbal-inicio__acceso', { hasText: 'Ver el sitio' })).toContainText(
      `En ${SITIO}`,
    )
  })

  test('la vista previa y "Ver en el sitio" abren el sitio del mismo ambiente', async () => {
    await admin.goto(`/admin/collections/obras/${idObra}`)
    const previa = admin.locator('#preview-button')
    await expect(previa).toHaveAttribute('href', `/vista-previa?clave=${SIGROPAM}`)
    await expect(previa).toHaveAttribute('title', `Vista previa en ${SITIO}`)

    // La vista previa muestra la obra aunque siga oculta, en este mismo sitio.
    const [ficha] = await Promise.all([admin.context().waitForEvent('page'), previa.click()])
    await ficha.waitForLoadState()
    expect(new URL(ficha.url()).host).toBe(new URL(URL_E2E).host)
    await expect(ficha.getByRole('heading', { name: `Prueba ${CLAVE}` })).toBeVisible()
    // Sale del modo vista previa para no afectar las visitas siguientes.
    await ficha.goto(`/vista-previa?sigropam=${SIGROPAM}&salir=1`)
    await ficha.close()

    await admin.goto('/admin/collections/obras?estado=todas')
    await admin.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie').fill(SIGROPAM)
    await expect(admin.locator('.inbal-tarjeta')).toHaveCount(1, { timeout: 10_000 })
    const ver = admin.locator('.inbal-tarjeta__ver').first()
    await expect(ver).toHaveAttribute('href', `/obras/${SIGROPAM}`)
    // El título nombra el dominio en el que se abrió el panel.
    await expect(ver).toHaveAttribute('title', `Ver en ${new URL(URL_E2E).host}`)
  })

  async function ficha(request: APIRequestContext) {
    const r = await request.get(`/obras/${SIGROPAM}`)
    return { status: r.status(), html: await r.text() }
  }

  async function buscador(request: APIRequestContext) {
    return (await request.get(`/obras?q=${CLAVE}`)).text()
  }

  async function cambiar(data: Record<string, unknown>) {
    const r = await admin.request.patch(`/api/obras/${idObra}`, { data })
    expect(r.ok(), await r.text()).toBe(true)
  }

  test('publicar, modificar y retirar se reflejan en la ficha y en el buscador', async ({
    request,
  }) => {
    // Oculta: 404 en la URL directa (dos visitas, la segunda ya de la caché) y fuera del buscador.
    for (let i = 0; i < 2; i++) expect((await ficha(request)).status).toBe(404)
    expect(await buscador(request)).not.toContain(`Prueba ${CLAVE}`)

    await cambiar({ publicada: true })
    await expect.poll(async () => (await ficha(request)).status, PLAZO).toBe(200)
    expect((await ficha(request)).html).toContain(`Prueba ${CLAVE}`)
    await expect.poll(() => buscador(request), PLAZO).toContain(`Prueba ${CLAVE}`)

    await cambiar({ titulo: `Modificada ${CLAVE}` })
    await expect.poll(async () => (await ficha(request)).html, PLAZO).toContain(`Modificada ${CLAVE}`)
    await expect.poll(() => buscador(request), PLAZO).toContain(`Modificada ${CLAVE}`)
    expect(await buscador(request)).not.toContain(`Prueba ${CLAVE}`)

    await cambiar({ publicada: false })
    await expect.poll(async () => (await ficha(request)).status, PLAZO).toBe(404)
    await expect.poll(() => buscador(request), PLAZO).not.toContain(`Modificada ${CLAVE}`)
  })
})
