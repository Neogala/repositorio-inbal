import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// INBAL-37: una página de texto sin publicar no existe para el público y su liga del pie dice
// "Próximamente"; al publicarla desde el panel aparece en su dirección, en el pie y en el
// formulario de contacto de Investigación.
const SLUG = 'aviso-de-privacidad'

test.describe('Páginas del sitio', () => {
  test.beforeAll(async ({ request }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'paginas', where: { slug: { equals: SLUG } } })
    // Regenera el sitio: una corrida anterior pudo dejar la página en la caché.
    if (process.env.REVALIDAR_TOKEN)
      await request.post('/api/revalidar', {
        headers: { Authorization: `Bearer ${process.env.REVALIDAR_TOKEN}` },
      })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'paginas', where: { slug: { equals: SLUG } } })
    await cleanupTestUser()
  })

  test('sin publicar no se ve; publicada sale en su dirección, el pie y el contacto', async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000)
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'paginas', where: { slug: { equals: SLUG } } })
    const pagina = await payload.create({
      collection: 'paginas',
      data: {
        slug: SLUG,
        titulo: 'Aviso de privacidad',
        resumen: 'Cómo tratamos tus datos.',
        contenido: {
          root: {
            type: 'root',
            version: 1,
            direction: 'ltr',
            format: '',
            indent: 0,
            children: [
              {
                type: 'paragraph',
                version: 1,
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                children: [
                  {
                    type: 'text',
                    version: 1,
                    text: 'Texto de prueba del aviso.',
                    format: 0,
                    mode: 'normal',
                    style: '',
                    detail: 0,
                  },
                ],
              },
            ],
          },
        },
        publicada: false,
      },
    })

    expect((await page.request.get(`/${SLUG}`)).status()).toBe(404)
    await page.goto('/')
    const pie = page.locator('footer')
    await expect(pie.getByText('Aviso de privacidad')).toBeVisible()
    await expect(pie.getByRole('link', { name: 'Aviso de privacidad' })).toHaveCount(0)

    // Se publica desde el panel (la API con sesión regenera el sitio).
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const admin = await contexto.newPage()
    await login({ page: admin, user: testUser })
    const r = await admin.request.patch(`/api/paginas/${pagina.id}`, { data: { publicada: true } })
    expect(r.ok()).toBe(true)
    await contexto.close()

    await expect.poll(async () => (await page.request.get(`/${SLUG}`)).status()).toBe(200)
    await page.goto(`/${SLUG}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Aviso de privacidad' })).toBeVisible()
    await expect(page.getByText('Texto de prueba del aviso.')).toBeVisible()
    await expect(page.getByText(/Última actualización/)).toBeVisible()
    await expect(pie.getByRole('link', { name: 'Aviso de privacidad' })).toHaveAttribute(
      'href',
      `/${SLUG}`,
    )

    await page.goto('/investigacion#contacto')
    await expect(
      page
        .locator('#contacto')
        .getByRole('link', { name: 'Consulta el aviso de privacidad integral.' }),
    ).toHaveAttribute('href', `/${SLUG}`)
  })
})
