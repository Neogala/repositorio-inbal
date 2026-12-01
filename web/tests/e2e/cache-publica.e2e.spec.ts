import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// INBAL-288: la ficha pública se guarda en la caché de Next (unstable_cache con la etiqueta
// "obras"). Al ocultar una obra o restringir su imagen desde el panel, la ficha y el archivo
// deben dejar de servirse en segundos aunque ya estuvieran en caché. Solo tiene sentido
// contra el build (next start), que es como corre en el CI.
const SIGROPAMS = ['999288', '999289']
const PLAZO = { timeout: 15_000, intervals: [500, 1000] }

test.describe('Caché del sitio público', () => {
  test.describe.configure({ mode: 'serial' })
  let admin: Page
  const creados: { obras: number[]; media: number[] } = { obras: [], media: [] }

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    // Sin Origin, la protección CSRF de Payload ignora la cookie de sesión.
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    admin = await contexto.newPage()
    await login({ page: admin, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { id: { in: creados.obras } },
      overrideAccess: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { sigropam: { in: SIGROPAMS } },
    })
    await payload.delete({
      collection: 'media',
      where: { id: { in: creados.media } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  async function obraPublicada(sigropam: string) {
    const payload = await getPayload({ config })
    const png = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
    const imagen = await payload.create({
      collection: 'media',
      data: { alt: `Caché ${sigropam}` },
      file: {
        data: png,
        mimetype: 'image/png',
        name: `cache-${randomBytes(4).toString('hex')}.png`,
        size: png.length,
      },
    })
    creados.media.push(imagen.id)
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam,
        titulo: `Prueba de caché ${sigropam}`,
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        derechos: 'libre',
        revision: 'aprobada',
        publicada: true,
        imagen: imagen.id,
      },
    })
    creados.obras.push(obra.id)
    return { obra, archivo: `/api/media/file/${encodeURIComponent(imagen.filename!)}` }
  }

  // Dos visitas sin sesión: la segunda ya sale de la caché.
  async function enCache(request: APIRequestContext, ruta: string, titulo: string) {
    for (let i = 0; i < 2; i++) {
      const r = await request.get(ruta)
      expect(r.status()).toBe(200)
      expect(await r.text()).toContain(titulo)
    }
  }

  test('al ocultar una obra su ficha y su imagen dejan de verse', async ({ request }) => {
    const { obra, archivo } = await obraPublicada(SIGROPAMS[0])
    const ficha = `/obras/${obra.sigropam}`
    await enCache(request, ficha, obra.titulo)
    expect((await request.get(archivo)).status()).toBe(200)

    const r = await admin.request.patch(`/api/obras/${obra.id}`, { data: { publicada: false } })
    expect(r.ok()).toBe(true)

    await expect.poll(async () => (await request.get(ficha)).status(), PLAZO).toBe(404)
    await expect.poll(async () => (await request.get(archivo)).status(), PLAZO).not.toBe(200)
  })

  test('al restringir la imagen la ficha sigue pero sin la imagen', async ({ request }) => {
    const { obra, archivo } = await obraPublicada(SIGROPAMS[1])
    const ficha = `/obras/${obra.sigropam}`
    const nombre = decodeURIComponent(archivo.split('/').pop()!).replace(/\.png$/, '')
    await enCache(request, ficha, obra.titulo)
    const antes = await (await request.get(ficha)).text()
    expect(antes).toContain(nombre)
    // INBAL-297: la vista previa al compartir lleva la imagen mientras está autorizada.
    expect(antes).toMatch(/<meta property="og:image" content="[^"]*cache-/)

    const r = await admin.request.patch(`/api/obras/${obra.id}`, {
      data: { derechos: 'restringida' },
    })
    expect(r.ok()).toBe(true)

    await expect
      .poll(async () => {
        const html = await (await request.get(ficha)).text()
        return (
          html.includes(obra.titulo) &&
          !html.includes(nombre) &&
          !html.includes('property="og:image"') &&
          html.includes('<meta name="twitter:card" content="summary"/>')
        )
      }, PLAZO)
      .toBe(true)
    await expect.poll(async () => (await request.get(archivo)).status(), PLAZO).not.toBe(200)
  })
})
