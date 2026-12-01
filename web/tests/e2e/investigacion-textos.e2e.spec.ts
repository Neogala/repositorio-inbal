import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-282: los textos y enlaces de Investigación se editan en Textos del sitio y el sitio
// los muestra sin tocar código. Se guarda por la API como un usuario del panel (así el
// sitio se regenera) y al final se deja el global como estaba.
test.describe('Investigación editable desde el panel', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let original: Record<string, unknown>

  const guardar = async (data: Record<string, unknown>) => {
    const r = await page.evaluate(async (d) => {
      const res = await fetch('/api/globals/sitio', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d),
      })
      return { ok: res.ok, texto: await res.text() }
    }, data)
    expect(r.ok, r.texto).toBe(true)
  }

  test.beforeAll(async ({ browser }) => {
    const payload = await getPayload({ config })
    const sitio = await payload.findGlobal({ slug: 'sitio', depth: 0 })
    original = {
      investigacionTitulo: sitio.investigacionTitulo ?? null,
      investigacionLicenciasTitulo: sitio.investigacionLicenciasTitulo ?? null,
      investigacionEnlaces: sitio.investigacionEnlaces ?? [],
    }
    await seedTestUser()
    page = await browser.newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.updateGlobal({ slug: 'sitio', data: original as never })
    await page.close()
    await cleanupTestUser()
  })

  test('los textos y los enlaces guardados se ven en Investigación', async () => {
    await guardar({
      investigacionTitulo: 'Investigación y consulta',
      investigacionLicenciasTitulo: 'Cómo usar las imágenes',
      investigacionEnlaces: [
        {
          etiqueta: 'Guía de catalogación',
          enlace: 'https://www.gob.mx/cultura',
          descripcion: 'Norma interna de registro.',
        },
      ],
    })
    await page.goto('/investigacion')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Investigación y consulta' }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Cómo usar las imágenes' })).toBeVisible()
    const guia = page.locator('#recursos').getByRole('link', { name: /Guía de catalogación/ })
    await expect(guia).toHaveAttribute('href', 'https://www.gob.mx/cultura')
    await expect(guia).toHaveAttribute('target', '_blank')
    await expect(page.getByRole('link', { name: 'Documentos' })).toHaveAttribute(
      'href',
      '#recursos',
    )
    // La fecha de actualización sale de las obras, ya no es un texto fijo.
    await expect(page.getByText('oct 2026', { exact: true })).toHaveCount(0)
  })

  test('un campo vacío usa el texto original y sin enlaces no hay sección', async () => {
    await guardar({ investigacionTitulo: '', investigacionEnlaces: [] })
    await page.goto('/investigacion')
    await expect(page.getByRole('heading', { level: 1, name: 'Investigación' })).toBeVisible()
    await expect(page.locator('#recursos')).toHaveCount(0)
  })

  test('un enlace que no es web ni del sitio no se guarda', async () => {
    const r = await page.evaluate(async () => {
      const res = await fetch('/api/globals/sitio', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          investigacionEnlaces: [{ etiqueta: 'Malo', enlace: 'javascript:alert(1)' }],
        }),
      })
      return res.status
    })
    expect(r).toBe(400)
  })
})
