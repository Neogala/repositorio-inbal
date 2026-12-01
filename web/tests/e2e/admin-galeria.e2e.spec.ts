import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Galería del panel: filtros, publicar/ocultar y selector de imágenes.
// Requiere las obras del prototipo cargadas (npm run importar:prototipo).
test.describe('Panel: galería de obras', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('las cifras del inicio abren la galería ya filtrada', async () => {
    await page.goto('/admin')
    await page.getByRole('link', { name: /Obras sin imagen/ }).click()
    await expect(page.getByRole('button', { name: /^Sin imagen/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.inbal-tarjeta__sin').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.inbal-tarjeta img')).toHaveCount(0)
  })

  test('muestra la galería y filtra por acervo y búsqueda', async () => {
    await page.goto('/admin/collections/obras?estado=todas')
    await expect(page.getByRole('heading', { level: 1, name: 'Obras' })).toBeVisible()
    await expect(page.locator('.inbal-tarjeta').first()).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: /^MUNAE/ }).click()
    await expect(page.getByRole('button', { name: /^MUNAE/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.inbal-tarjeta__meta').first()).toContainText('MUNAE')

    // INBAL-351: los acervos sin chip se eligen en "Más acervos", con su conteo.
    await page.getByLabel('Más acervos').selectOption('MNSC')
    await expect(page.getByLabel('Más acervos')).toHaveValue('MNSC')
    await expect(page.locator('.inbal-tarjeta__meta').first()).toContainText('San Carlos')

    await page.getByRole('button', { name: /^Todos los acervos/ }).click()
    await page.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie').fill('Fridas')
    await expect(page.locator('.inbal-tarjeta')).toHaveCount(1, { timeout: 10_000 })
  })

  // INBAL-321: el enlace "Obras" del menú lateral regresa a la última galería de la pestaña,
  // y "Limpiar filtros" quita búsqueda y filtros de una vez.
  test('el menú lateral regresa a la búsqueda y "Limpiar filtros" la quita', async () => {
    const buscador = page.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie')
    const limpiar = page.getByRole('button', { name: 'Limpiar filtros' })
    const menuObras = page.locator('aside.inbal-menu').getByRole('link', { name: 'Obras', exact: true })
    await page.goto('/admin/collections/obras?estado=todas')
    await expect(page.locator('.inbal-tarjeta').first()).toBeVisible({ timeout: 15_000 })
    await expect(limpiar).toHaveCount(0)

    await buscador.fill('Frida')
    await page.getByRole('button', { name: /^MAM/ }).click()
    await expect(page).toHaveURL(/estado=todas&q=Frida&acervo=MAM$/)
    await expect(page.locator('.inbal-tarjeta__meta').first()).toContainText('MAM', { timeout: 10_000 })
    const conFiltros = await page.locator('.inbal-tarjeta').count()

    // A la página completa de una obra (buscador global) y de regreso por el menú lateral.
    const caja = page.getByLabel('Buscar', { exact: true })
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await expect(caja).toBeVisible({ timeout: 500 })
    }).toPass({ timeout: 10_000 })
    await caja.fill('fridas')
    await expect(page.locator('.inbal-paleta__item').first()).toContainText('Las dos Fridas', { timeout: 10_000 })
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/admin\/collections\/obras\/\d+/)
    await expect(menuObras).toHaveAttribute('href', '/admin/collections/obras?estado=todas&q=Frida&acervo=MAM')
    await menuObras.click()
    await expect(page).toHaveURL(/\/admin\/collections\/obras\?estado=todas&q=Frida&acervo=MAM$/)
    await expect(buscador).toHaveValue('Frida', { timeout: 15_000 })
    await expect(page.getByRole('button', { name: /^MAM/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.inbal-tarjeta:not(.inbal-tarjeta--cargando)')).toHaveCount(conFiltros, { timeout: 15_000 })

    // Limpiar filtros: sin búsqueda ni acervo, y la dirección y el menú quedan sin filtros.
    await limpiar.click()
    await expect(buscador).toHaveValue('')
    await expect(page.getByRole('button', { name: /^Todos los acervos/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/\/admin\/collections\/obras\?estado=todas$/)
    await expect(limpiar).toHaveCount(0)
    await expect(menuObras).toHaveAttribute('href', '/admin/collections/obras?estado=todas')
  })

  test('oculta y vuelve a publicar una obra desde la tarjeta', async () => {
    // Obra propia con derechos confirmados: las del prototipo están "Por confirmar" y, con
    // imagen, ya no se vuelven a publicar (INBAL-292). Así la prueba no deja oculta una obra
    // que usan las demás.
    const payload = await getPayload({ config })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: '999231',
        titulo: 'Galería: publicar y ocultar',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        derechos: 'autorizada',
        publicada: true,
      },
    })
    try {
      await page.goto('/admin/collections/obras?estado=todas')
      await page.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie').fill('999231')
      await expect(page.locator('.inbal-tarjeta')).toHaveCount(1, { timeout: 10_000 })
      const interruptor = page.locator('.inbal-tarjeta').first().getByRole('switch')
      await expect(interruptor).toHaveAttribute('aria-checked', 'true')
      await interruptor.click()
      await expect(interruptor).toHaveAttribute('aria-checked', 'false')
      await interruptor.click()
      await expect(interruptor).toHaveAttribute('aria-checked', 'true')
      await expect
        .poll(async () => (await payload.findByID({ collection: 'obras', id: obra.id })).publicada)
        .toBe(true)
    } finally {
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      await payload.db.deleteMany({ collection: 'bitacora', where: { sigropam: { equals: '999231' } } })
    }
  })

  test('el selector de imagen del formulario elige la imagen', async () => {
    await page.goto('/admin/collections/obras/create')
    await page.getByText('Datos de la imagen', { exact: true }).click()
    await page.getByRole('button', { name: /Elegir|existente/i }).first().click()
    const primera = page.locator('.drawer .inbal-tarjeta__abrir').first()
    await expect(primera).toBeVisible({ timeout: 15_000 })
    const nombre = (await primera.locator('.inbal-tarjeta__archivo').textContent())?.trim() ?? ''
    await expect(page.getByRole('button', { name: /Cerrar/ }).last()).toBeVisible()
    await primera.click()
    await expect(page.locator('.drawer .inbal-galeria')).toHaveCount(0)
    await expect(page.getByText(nombre).first()).toBeVisible()
  })

  test('el botón Buscar del menú abre el buscador al centro', async () => {
    await page.goto('/admin')
    await page.locator('.inbal-menu__buscar').click()
    const caja = page.locator('.inbal-paleta__caja')
    await expect(caja).toBeVisible()
    const box = (await caja.boundingBox())!
    const ancho = page.viewportSize()!.width
    // Fuera del menú lateral: centrada en la ventana.
    expect(Math.abs(box.x + box.width / 2 - ancho / 2)).toBeLessThan(40)
    await page.keyboard.press('Escape')
    await expect(caja).toHaveCount(0)
  })

  test('el buscador global abre una obra con el teclado', async () => {
    await page.goto('/admin')
    // Reintenta: justo al cargar, el atajo todavía no está escuchando.
    const caja = page.getByLabel('Buscar', { exact: true })
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await expect(caja).toBeVisible({ timeout: 500 })
    }).toPass({ timeout: 10_000 })
    await caja.fill('fridas')
    await expect(page.locator('.inbal-paleta__item').first()).toContainText('Las dos Fridas', { timeout: 10_000 })
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/admin\/collections\/obras\/\d+/)
  })
})
