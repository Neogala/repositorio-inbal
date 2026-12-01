import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Lo que el equipo hace en el panel y cómo se refleja en el sitio.
// Requiere las obras del prototipo cargadas: npm run importar:prototipo
const SIGROPAM = '999201'

// Desde el navegador: la cookie de sesión es Secure y page.request no la manda por http.
const api = (page: Page, metodo: string, ruta: string, datos?: unknown) =>
  page.evaluate(
    async ([m, r, d]) => {
      const res = await fetch(r as string, {
        method: m as string,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: d === undefined ? undefined : JSON.stringify(d),
      })
      return { ok: res.ok, status: res.status, json: await res.json().catch(() => null) }
    },
    [metodo, ruta, datos],
  )

test.describe('Contenido desde el panel', () => {
  test.beforeAll(seedTestUser)
  test.afterAll(cleanupTestUser)

  test('un cambio en la Página de inicio se ve en el sitio', async ({ page }) => {
    test.setTimeout(90_000)
    await login({ page, user: testUser })
    const { json: original } = await api(page, 'GET', '/api/globals/inicio?depth=0')
    const accesos = original.accesos.map((a: { id: string; titulo: string }, i: number) =>
      i === 0 ? { ...a, titulo: 'Tarjeta de prueba' } : a,
    )
    try {
      expect((await api(page, 'POST', '/api/globals/inicio', { accesos })).ok).toBe(true)
      await expect
        .poll(async () => (await page.request.get('/')).text(), { timeout: 60_000 })
        .toContain('Tarjeta de prueba')
    } finally {
      await api(page, 'POST', '/api/globals/inicio', { accesos: original.accesos })
    }
  })

  test('agregar una obra a la portada la lleva a la animación', async ({ page }) => {
    test.setTimeout(90_000)
    await login({ page, user: testUser })
    const { json: original } = await api(page, 'GET', '/api/globals/inicio?depth=0')
    const { json: fuera } = await api(
      page,
      'GET',
      `/api/media?limit=1&depth=0&where[privada][not_equals]=true&where[id][not_in]=${original.portadaObras.join(',')}`,
    )
    const imagen = fuera.docs[0]
    try {
      const r = await api(page, 'POST', '/api/globals/inicio', {
        portadaObras: [...original.portadaObras, imagen.id],
      })
      expect(r.ok).toBe(true)
      // El home es estático: se regenera poco después de guardar, antes de un minuto.
      await expect
        .poll(async () => (await page.request.get('/')).text(), { timeout: 60_000 })
        .toContain(imagen.filename.replace(/\.[^.]+$/, ''))
    } finally {
      await api(page, 'POST', '/api/globals/inicio', { portadaObras: original.portadaObras })
    }
  })

  test('una curaduría nueva elige sus obras con buscador y aparece al publicarla', async ({
    page,
  }) => {
    await login({ page, user: testUser })
    const { json: obras } = await api(page, 'GET', '/api/obras?limit=1&depth=0')
    const { json: imagenes } = await api(page, 'GET', '/api/media?limit=1&depth=0')
    const crear = await api(page, 'POST', '/api/curadurias', {
      titulo: 'Curaduría de prueba',
      slug: 'curaduria-de-prueba',
      intro: 'Introducción',
      acervo: 'MAM',
      portada: imagenes.docs[0].id,
      publicada: true,
      capitulos: [
        {
          num: 'I',
          titulo: 'Capítulo',
          paradas: [{ obra: obras.docs[0].id, texto: 'Texto curatorial' }],
        },
      ],
    })
    expect(crear.json.errors).toBeUndefined()
    const { doc } = crear.json
    try {
      await page.goto('/curadurias')
      await expect(page.getByText('Curaduría de prueba').first()).toBeVisible()

      await page.goto(`/admin/collections/curadurias/${doc.id}`)
      await page.locator('.tabs-field__tab-button', { hasText: 'Recorrido' }).click()
      await page.getByRole('button', { name: 'Mostrar Todo' }).first().click()
      await page.getByRole('button', { name: 'Mostrar Todo' }).last().click()
      const buscador = page.locator('.rs__control:visible input').last()
      await buscador.fill('a')
      await expect(page.locator('.rs__menu .rs__option').first()).toBeVisible({ timeout: 10_000 })
    } finally {
      const payload = await getPayload({ config })
      await payload.delete({ collection: 'curadurias', id: doc.id, overrideAccess: true })
    }
  })

  test('el historial guarda cada edición con su autor y se puede restaurar', async ({ page }) => {
    await login({ page, user: testUser })
    const payload = await getPayload({ config })
    const crear = await api(page, 'POST', '/api/obras', {
      sigropam: SIGROPAM,
      titulo: 'Versión uno',
      autor: 'Prueba',
      fechaTexto: 'S/F',
      tecnica: 'Óleo',
      disciplina: 'Pintura',
      museo: 'MAM',
      publicada: false,
    })
    const { doc } = crear.json
    try {
      await api(page, 'PATCH', `/api/obras/${doc.id}`, { titulo: 'Versión dos' })
      await api(page, 'PATCH', `/api/obras/${doc.id}`, { titulo: 'Versión tres' })

      const { docs } = await payload.findVersions({
        collection: 'obras',
        where: { parent: { equals: doc.id } },
        sort: '-createdAt',
        depth: 0,
      })
      expect(docs.map((v) => v.version.titulo)).toEqual([
        'Versión tres',
        'Versión dos',
        'Versión uno',
      ])
      expect(docs[0].version.editadoPor).toBeTruthy()

      await page.goto(`/admin/collections/obras/${doc.id}/versions`)
      await expect(page.locator('table tbody tr')).toHaveCount(3)
      await page.locator('table tbody tr a').nth(1).click()
      await page.getByRole('button', { name: /Restaurar/ }).click()
      await page.getByRole('button', { name: /Confirmar|Restaurar/ }).last().click()
      await expect
        .poll(async () => (await payload.findByID({ collection: 'obras', id: doc.id })).titulo)
        .toBe('Versión dos')
    } finally {
      await payload.delete({
        collection: 'obras',
        where: { sigropam: { equals: SIGROPAM } },
        overrideAccess: true,
      })
    }
  })

  test('el historial dice quién hizo cada cambio y qué decidió', async ({ page }) => {
    await login({ page, user: testUser })
    const payload = await getPayload({ config })
    const crear = await api(page, 'POST', '/api/obras', {
      sigropam: SIGROPAM,
      titulo: 'Con historial',
      autor: 'Prueba',
      fechaTexto: 'S/F',
      tecnica: 'Óleo',
      disciplina: 'Pintura',
      museo: 'MAM',
      publicada: false,
      // Con los derechos por confirmar no se publica (INBAL-314).
      derechos: 'autorizada',
    })
    const { doc } = crear.json
    const nombre = testUser.email.split('@')[0]
    try {
      await api(page, 'PATCH', `/api/obras/${doc.id}`, { publicada: true })
      await api(page, 'PATCH', `/api/obras/${doc.id}`, { titulo: 'Con historial 2' })
      // Un importador no tiene sesión: no debe quedar a nombre de la última persona.
      await payload.update({ collection: 'obras', id: doc.id, data: { titulo: 'Importada' } })

      const { json } = await api(page, 'GET', `/api/obras/${doc.id}/historial`)
      expect(json.cambios.map((c: { accion: string }) => c.accion)).toEqual([
        'Editó',
        'Editó',
        'Publicó',
        'Creó',
      ])
      expect(json.cambios.map((c: { quien: string | null }) => c.quien)).toEqual([
        null,
        nombre,
        nombre,
        nombre,
      ])

      await page.goto(`/admin/collections/obras/${doc.id}`)
      const historial = page.locator('.inbal-usos', { hasText: 'Últimos cambios' })
      await expect(historial.locator('li')).toHaveCount(4)
      await expect(historial.getByRole('link', { name: 'Importación de datos' })).toBeVisible()

      // Sigue siendo privado: sin sesión no se consulta.
      await page.context().clearCookies()
      expect((await api(page, 'GET', `/api/obras/${doc.id}/historial`)).status).toBe(401)
    } finally {
      await payload.delete({
        collection: 'obras',
        where: { sigropam: { equals: SIGROPAM } },
        overrideAccess: true,
      })
    }
  })

  test('la audioguía suena, se pausa y sus controles tienen nombre', async ({ page }) => {
    await page.goto('/curadurias/paisaje-y-territorio', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /Comenzar/ }).first().click()
    const guia = page.getByRole('button', { name: 'Audioguía', exact: true })
    await guia.click({ timeout: 10_000 })
    const pausado = () =>
      page.evaluate(() => [...document.querySelectorAll('audio')].every((a) => a.paused))
    const presionado = await guia.getAttribute('aria-pressed')
    await expect.poll(pausado).toBe(presionado !== 'true')
    await guia.click()
    await expect.poll(pausado).toBe(presionado === 'true')
  })
})
