import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import config from '../../src/payload.config.js'

// Buscador de /obras: el acervo entra al índice (INBAL-337), "¿Quisiste decir…?" ante un
// error de una letra (INBAL-338) y orden por relevancia al buscar (INBAL-339). Crea dos obras
// publicadas con un apellido inventado (solo letras: con números no se sugiere nada) y las
// borra al terminar.
test.describe('Buscador de obras', () => {
  test.describe.configure({ mode: 'serial' })
  test.use({ viewport: { width: 1280, height: 900 } })

  const letras = Date.now()
    .toString(36)
    .replace(/\d/g, (d) => 'qrstuvwxyz'[Number(d)])
  const apellido = `Zapotlanejo${letras}`
  // La misma palabra con una letra cambiada.
  const conError = apellido.replace('Zapot', 'Zapod')
  const sig = String(Date.now()).slice(-6)
  const ids: number[] = []
  let payload: Payload

  test.beforeAll(async ({ request }) => {
    payload = await getPayload({ config })
    const obras = [
      // Su autor coincide: va primero por relevancia aunque por artista (A-Z) iría después.
      { titulo: 'Paisaje de prueba', autor: `${apellido}, Ana`, museo: 'MUNAL', n: 1 },
      // Solo el título coincide, como el "Retrato de José Clemente Orozco" de Siqueiros.
      { titulo: `Retrato de ${apellido}`, autor: 'Aaa Autor E2E', museo: 'MAM', n: 2 },
    ]
    for (const o of obras) {
      const creada = await payload.create({
        collection: 'obras',
        data: {
          sigropam: `339${sig}${o.n}`,
          titulo: o.titulo,
          autor: o.autor,
          fechaTexto: String(1900 + o.n),
          anioInicio: 1900 + o.n,
          museo: o.museo,
          derechos: 'por-confirmar',
          revision: 'aprobada',
          publicada: true,
        },
        overrideAccess: true,
      })
      ids.push(creada.id)
    }
    // La API local no regenera el sitio (facetas en caché): si hay token se le avisa.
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

  // Tarjetas de estas obras; el apellido es único, así que son todos los resultados.
  const tarjetas = (page: Page) => page.locator(`a[href^="/obras/339${sig}"]`)

  test('al buscar ordena por relevancia y al borrar regresa al orden anterior', async ({
    page,
  }) => {
    await page.goto('/obras?orden=anio-desc')
    const orden = page.getByLabel('Orden')
    await expect(orden).toHaveValue('anio-desc')
    await expect(orden.locator('option[value="relevancia"]')).toHaveCount(0)

    await page.locator('#q-obras').fill(apellido)
    await expect(page).toHaveURL(new RegExp(`/obras\\?q=${apellido}$`))
    await expect(orden).toHaveValue('relevancia')
    await expect(tarjetas(page)).toHaveCount(2)
    await expect(tarjetas(page).first()).toContainText(`${apellido}, Ana`)

    // Por artista, la del título va primero ("Aaa Autor E2E").
    await orden.selectOption('artista')
    await expect(page).toHaveURL(/orden=artista/)
    await expect(tarjetas(page).first()).toContainText('Aaa Autor E2E')

    await page.locator('#q-obras').fill('')
    await expect(page).toHaveURL(/\/obras\?orden=anio-desc$/)
    await expect(orden).toHaveValue('anio-desc')
  })

  test('encuentra las obras por la clave o el nombre del acervo', async ({ page }) => {
    for (const acervo of ['munal', 'MUNAL', 'Museo Nacional de Arte']) {
      await page.goto(`/obras?q=${encodeURIComponent(`${acervo} ${apellido}`)}`)
      await expect(tarjetas(page)).toHaveCount(1)
      await expect(tarjetas(page).first()).toContainText(`${apellido}, Ana`)
    }
  })

  test('con un error de una letra sugiere el apellido del catálogo', async ({ page }) => {
    await page.goto(`/obras?q=${conError.toLowerCase()}`)
    await expect(page.getByText('No encontramos obras con esos filtros')).toBeVisible()
    const sugerencia = page.getByRole('link', { name: apellido, exact: true })
    await expect(sugerencia).toBeVisible()
    await sugerencia.click()
    await expect(page).toHaveURL(new RegExp(`q=${apellido}`))
    await expect(tarjetas(page)).toHaveCount(2)
  })
})
