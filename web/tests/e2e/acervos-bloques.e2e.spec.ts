import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Requiere las obras del prototipo y el contenido cargados (importar:prototipo y
// importar:contenido). INBAL-311 y 305: los bloques de la página del acervo se
// administran desde el panel y abren su contenido. Los cambios se hacen por la API como
// un usuario del panel (así el sitio se regenera) y al final se deja el acervo como estaba.

test.describe.configure({ mode: 'serial' })

test.describe('Bloques curatoriales del acervo', () => {
  let page: Page
  let acervoId: number
  let original: Record<string, unknown>
  let curaduria: { id: number; slug: string }
  let obras: { id: number; sigropam: string; titulo: string }[]
  let oculta: { id: number; titulo: string } | null = null

  // Desde la página: con la sesión del panel y el origen que pide la protección CSRF.
  const patch = async (ruta: string, data: Record<string, unknown>) => {
    const r = await page.evaluate(
      async ([u, d]) => {
        const res = await fetch(u, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(d),
        })
        return { ok: res.ok, texto: await res.text() }
      },
      [ruta, data] as const,
    )
    expect(r.ok, r.texto).toBe(true)
  }
  const guardar = (data: Record<string, unknown>) => patch(`/api/acervos/${acervoId}`, data)

  test.beforeAll(async ({ browser }) => {
    const payload = await getPayload({ config })
    await seedTestUser()
    const { docs: acervos } = await payload.find({
      collection: 'acervos',
      where: { slug: { equals: 'mam' } },
      depth: 0,
      limit: 1,
    })
    const mam = acervos[0]
    acervoId = mam.id
    original = {
      curaduria: mam.curaduria,
      obraMes: mam.obraMes,
      fundacional: mam.fundacional,
    }
    const { docs: curs } = await payload.find({
      collection: 'curadurias',
      where: { slug: { equals: 'paisaje-y-territorio' } },
      depth: 0,
      limit: 1,
    })
    curaduria = { id: curs[0].id, slug: curs[0].slug }
    const { docs } = await payload.find({
      collection: 'obras',
      where: { and: [{ museo: { equals: 'MAM' } }, { publicada: { equals: true } }] },
      sort: 'id',
      depth: 0,
      limit: 4,
    })
    obras = docs.map((o) => ({ id: o.id, sigropam: o.sigropam ?? '', titulo: o.titulo }))
    page = await browser.newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.update({ collection: 'acervos', id: acervoId, data: original, depth: 0 })
    if (oculta) {
      await payload.update({
        collection: 'obras',
        id: oculta.id,
        data: { publicada: true },
      })
    }
    await page.close()
    await cleanupTestUser()
  })

  test('cada bloque abre su contenido', async () => {
    await guardar({
      curaduria: {
        visible: true,
        titulo: 'Recorrido de prueba',
        intro: 'Texto breve del recorrido.',
        recorrido: curaduria.id,
      },
      obraMes: {
        visible: true,
        titulo: 'Obra comentada del mes',
        obra: obras[0].id,
        comentario: 'Comentario curatorial de prueba.',
      },
      fundacional: {
        visible: true,
        titulo: 'Colección fundacional',
        intro: 'Las piezas de origen.',
        // Orden elegido por el editor, no el de la base.
        obras: [obras[2].id, obras[0].id, obras[1].id],
      },
    })

    await page.goto('/acervos/mam')
    await expect(page.getByRole('link', { name: 'Ver el recorrido →' })).toHaveAttribute(
      'href',
      `/curadurias/${curaduria.slug}`,
    )

    await page.getByRole('link', { name: /Obra comentada del mes/ }).click()
    await expect(page).toHaveURL(/\/acervos\/mam\/obra-del-mes$/)
    await expect(page.getByText('Comentario curatorial de prueba.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver la ficha completa →' })).toHaveAttribute(
      'href',
      `/obras/${obras[0].sigropam}`,
    )

    await page.goto('/acervos/mam')
    await page.getByRole('link', { name: /Colección fundacional/ }).click()
    await expect(page).toHaveURL(/\/acervos\/mam\/coleccion-fundacional$/)
    const fichas = page.locator('main a[href^="/obras/"]')
    await expect(fichas).toHaveCount(3)
    const orden = await fichas.evaluateAll((as) => as.map((a) => a.getAttribute('href')))
    expect(orden).toEqual([2, 0, 1].map((i) => `/obras/${obras[i].sigropam}`))
  })

  test('un bloque oculto o sin destino no deja botones vacíos', async () => {
    await guardar({
      curaduria: { visible: true, titulo: 'Recorrido de prueba', recorrido: null },
      obraMes: { visible: false },
    })
    await page.goto('/acervos/mam')
    await expect(page.getByText('Recorrido en preparación')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver el recorrido →' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Obra comentada del mes/ })).toHaveCount(0)
    expect((await page.request.get('/acervos/mam/obra-del-mes')).status()).toBe(404)

    await guardar({ curaduria: { visible: false }, fundacional: { visible: false } })
    await page.goto('/acervos/mam')
    await expect(page.getByRole('heading', { name: 'Curaduría del museo' })).toHaveCount(0)
  })

  test('una obra elegida que se oculta desaparece del sitio y el panel lo avisa', async () => {
    oculta = { id: obras[3].id, titulo: obras[3].titulo }
    await guardar({ fundacional: { visible: true, obras: [obras[0].id, oculta.id] } })
    await patch(`/api/obras/${oculta.id}`, { publicada: false })

    await page.goto('/acervos/mam/coleccion-fundacional')
    await expect(page.locator('main a[href^="/obras/"]')).toHaveCount(1)

    await page.goto(`/admin/collections/acervos/${acervoId}`)
    await page.getByText('Bloques curatoriales', { exact: true }).click()
    await expect(page.getByText(`«${oculta.titulo}» está oculta`)).toBeVisible()
  })
})
