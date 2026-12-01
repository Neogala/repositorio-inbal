import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import config from '../../src/payload.config.js'

// INBAL-333: Conexiones del acervo. La prueba crea tres obras publicadas que comparten artista
// y técnica (con una marca propia, para no cruzarse con el contenido) y las borra al terminar.
test.describe('Conexiones del acervo', () => {
  test.describe.configure({ mode: 'serial' })
  test.use({ viewport: { width: 1280, height: 900 } })

  const marca = `E2E${Date.now().toString(36).toUpperCase()}`
  const sig = String(Date.now()).slice(-6)
  const autor = `Autora Conexiones ${marca}`
  const tecnica = `Tinta de prueba ${marca}`
  const claves = [1, 2, 3].map((i) => `333${sig}${i}`)
  const titulos = [1, 2, 3].map((i) => `Obra conexión ${marca} ${i}`)
  const ids: number[] = []
  let payload: Payload

  test.beforeAll(async ({ request }) => {
    payload = await getPayload({ config })
    for (const [i, sigropam] of claves.entries()) {
      const o = await payload.create({
        collection: 'obras',
        data: {
          sigropam,
          titulo: titulos[i],
          autor,
          tecnica,
          fechaTexto: '1951',
          anioInicio: 1951,
          disciplina: 'Pintura',
          museo: 'MAM',
          derechos: 'por-confirmar',
          revision: 'aprobada',
          publicada: true,
        },
        overrideAccess: true,
      })
      ids.push(o.id)
    }
    // La API local no regenera el sitio: si hay token se le avisa, como en paginas.e2e.
    if (process.env.REVALIDAR_TOKEN)
      await request.post('/api/revalidar', {
        headers: { Authorization: `Bearer ${process.env.REVALIDAR_TOKEN}` },
      })
  })

  test.afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { id: { in: ids } },
      trash: true,
      overrideAccess: true,
    })
    await payload.db.deleteMany({ collection: 'bitacora', where: { obra: { in: ids } } })
  })

  const foco = (page: Page) => page.locator('article[aria-label^="Centro:"]')
  const grupoArtista = (page: Page) => page.getByRole('region', { name: autor, exact: true })

  test('abre centrada en la obra pedida, con sus relaciones agrupadas', async ({ page }) => {
    await page.goto(`/conexiones?obra=${claves[0]}`)
    await expect(
      page.getByRole('heading', { level: 1, name: /Conexiones del acervo/ }),
    ).toBeVisible()
    await expect(foco(page).getByRole('heading', { level: 2 })).toHaveText(titulos[0])
    await expect(foco(page).getByRole('link', { name: /Ver ficha completa/ })).toHaveAttribute(
      'href',
      `/obras/${claves[0]}`,
    )
    // Artista, técnica, disciplina, década y acervo, cada uno con su explicación.
    await expect(page.getByRole('heading', { level: 4, name: autor })).toBeVisible()
    await expect(page.getByRole('heading', { level: 4, name: tecnica })).toBeVisible()
    await expect(page.getByRole('heading', { level: 4, name: '1950–1959' })).toBeVisible()
    await expect(grupoArtista(page)).toContainText('mismo nombre de artista')
    await expect(
      grupoArtista(page).getByRole('link', { name: new RegExp(titulos[1]) }),
    ).toBeVisible()
    await expect(
      grupoArtista(page).getByRole('link', { name: new RegExp(titulos[2]) }),
    ).toBeVisible()
    // La obra del centro no se repite en su propia lista.
    await expect(
      grupoArtista(page).getByRole('link', { name: new RegExp(titulos[0]) }),
    ).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: /5 conexiones/ })).toBeVisible()
    await expect(page.getByText('no representa semejanza ni influencia artística')).toBeVisible()
  })

  test('cambia de centro al hacer clic y regresa por el recorrido', async ({ page }) => {
    await page.goto(`/conexiones?obra=${claves[0]}`)
    await grupoArtista(page)
      .getByRole('link', { name: new RegExp(titulos[1]) })
      .click()
    await expect(foco(page).getByRole('heading', { level: 2 })).toHaveText(titulos[1])
    await expect(page).toHaveURL(new RegExp(`obra=${claves[1]}`))
    await expect(foco(page)).toBeFocused()

    // Al atributo: todas las obras de la artista.
    await grupoArtista(page).getByRole('link', { name: 'Explorar artista' }).click()
    await expect(foco(page).getByRole('heading', { level: 2 })).toHaveText(autor)
    await expect(foco(page)).toContainText('3 obras comparten este atributo')
    await expect(page.getByRole('heading', { level: 3, name: 'Todas las obras' })).toBeVisible()
    for (const t of titulos)
      await expect(page.getByRole('link', { name: new RegExp(t) })).toBeVisible()

    const recorrido = page.getByRole('navigation', { name: 'Camino de exploración' })
    await expect(recorrido.getByRole('button')).toHaveText([titulos[0], titulos[1]])
    await recorrido.getByRole('button', { name: titulos[0] }).click()
    await expect(foco(page).getByRole('heading', { level: 2 })).toHaveText(titulos[0])
    await expect(recorrido.getByRole('button')).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`obra=${claves[0]}`))
  })

  test('el mapa gira, se pausa y respeta reducir movimiento', async ({ page }) => {
    await page.goto(`/conexiones?obra=${claves[0]}`)
    await expect(page.locator('[data-mapa] canvas').first()).toBeAttached()
    const giro = page.getByRole('button', { name: 'Pausar giro' })
    await giro.click()
    await expect(page.getByRole('button', { name: 'Reanudar giro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    await expect(page.getByRole('button', { name: 'Reanudar giro' })).toBeVisible()
  })

  test('el buscador elige un nuevo centro y reinicia el recorrido', async ({ page }) => {
    await page.goto(`/conexiones?obra=${claves[0]}`)
    await page.getByRole('searchbox', { name: 'Buscar en todo el acervo' }).fill(marca)
    const lista = page.getByRole('list', { name: 'Coincidencias' })
    await expect(lista.getByRole('button', { name: new RegExp(titulos[2]) })).toBeVisible()
    await lista.getByRole('button', { name: new RegExp(titulos[2]) }).click()
    await expect(foco(page).getByRole('heading', { level: 2 })).toHaveText(titulos[2])
    await expect(
      page.getByRole('navigation', { name: 'Camino de exploración' }).getByRole('button'),
    ).toHaveCount(0)
  })

  test('la ficha enlaza a Conexiones centrada en la obra', async ({ page }) => {
    await page.goto(`/obras/${claves[1]}`)
    await page.getByRole('link', { name: 'Conexiones', exact: true }).last().click()
    await expect(page).toHaveURL(new RegExp(`/conexiones\\?obra=${claves[1]}$`))
    await expect(foco(page).getByRole('heading', { level: 2 })).toHaveText(titulos[1])
  })

  test('una obra que no existe abre con otra y lo avisa', async ({ page }) => {
    await page.goto('/conexiones?obra=999999999')
    await expect(page.getByRole('alert')).toContainText('No encontramos esa obra')
    await expect(foco(page).getByRole('heading', { level: 2 })).toBeVisible()
  })

  for (const ancho of [1280, 375]) {
    test(`sin fallas de axe a ${ancho} px`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 900 })
      await page.goto(`/conexiones?obra=${claves[0]}`, { waitUntil: 'networkidle' })
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(
        violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
      ).toEqual([])
    })
  }
})
