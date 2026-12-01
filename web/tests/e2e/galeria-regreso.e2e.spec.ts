import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-321 (panel): al abrir una obra en su página completa y regresar con "← Obras" o con
// Atrás, la galería conserva búsqueda, acervo, orden, páginas cargadas y altura.
// Crea sus propias obras: no depende del contenido del prototipo.
const PREFIJO = 'Regreso galeria e2e'
const TOTAL = 30 // 24 por página: dos páginas

test.describe('Panel: la galería de obras recuerda el listado', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  const ids: number[] = []

  test.beforeAll(async ({ browser }) => {
    const payload = await getPayload({ config })
    for (let i = 0; i < TOTAL; i++) {
      const n = String(i).padStart(2, '0')
      const obra = await payload.create({
        collection: 'obras',
        data: {
          sigropam: `99932${n}`,
          titulo: `${PREFIJO} ${n}`,
          autor: 'Prueba regreso',
          fechaTexto: 'S/F',
          tecnica: 'Óleo',
          disciplina: 'Pintura',
          museo: i % 3 === 0 ? 'MUNAL' : 'MAM',
          derechos: 'autorizada',
        },
      })
      ids.push(obra.id)
    }
    await seedTestUser()
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { id: { in: ids } },
      overrideAccess: true,
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { sigropam: { like: '99932' } },
    })
    await cleanupTestUser()
  })

  const buscador = () => page.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie')
  const tarjetas = () => page.locator('.inbal-tarjeta:not(.inbal-tarjeta--cargando)')

  async function dejarListado() {
    await page.goto('/admin/collections/obras?estado=todas')
    await expect(tarjetas().first()).toBeVisible({ timeout: 15_000 })
    await buscador().fill(PREFIJO)
    await page.getByRole('button', { name: /^MAM/ }).click()
    await page.getByLabel('Ordenar').selectOption('titulo')
    await expect(tarjetas()).toHaveCount(20, { timeout: 10_000 })
    // Solo MAM (20 de 30): 24 por página, sin segunda página. Todas las obras.
    await page.getByRole('button', { name: /^Todos los acervos/ }).click()
    await expect(tarjetas()).toHaveCount(24, { timeout: 10_000 })
    await page.getByRole('button', { name: 'Cargar más obras' }).click()
    await expect(tarjetas()).toHaveCount(TOTAL)
    await page.getByRole('button', { name: /^MAM/ }).click()
    await expect(tarjetas()).toHaveCount(20, { timeout: 10_000 })
    await expect(page).toHaveURL(/estado=todas&q=Regreso\+galeria\+e2e&acervo=MAM&orden=titulo$/)
  }

  async function revisarListado() {
    await expect(buscador()).toHaveValue(PREFIJO, { timeout: 15_000 })
    await expect(page.getByRole('button', { name: /^MAM/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('Ordenar')).toHaveValue('titulo')
    await expect(tarjetas()).toHaveCount(20, { timeout: 15_000 })
    await expect(tarjetas().first()).toContainText(`${PREFIJO} 01`)
  }

  test('la dirección lleva búsqueda, filtros, orden y páginas', async () => {
    await dejarListado()
    // Con todas las obras y la segunda página cargada, la dirección pide las dos.
    await page.getByRole('button', { name: /^Todos los acervos/ }).click()
    await expect(tarjetas()).toHaveCount(24, { timeout: 10_000 })
    await page.getByRole('button', { name: 'Cargar más obras' }).click()
    await expect(tarjetas()).toHaveCount(TOTAL)
    await expect(page).toHaveURL(/estado=todas&q=Regreso\+galeria\+e2e&orden=titulo&pag=2$/)
    // Recargar conserva todo, con las dos páginas.
    await page.reload()
    await expect(buscador()).toHaveValue(PREFIJO, { timeout: 15_000 })
    await expect(tarjetas()).toHaveCount(TOTAL, { timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Cargar más obras' })).toHaveCount(0)
  })

  test('"← Obras" en la página completa regresa al listado y a su altura', async () => {
    await dejarListado()
    await page.setViewportSize({ width: 1280, height: 600 })
    await page.mouse.wheel(0, 700)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300)
    const altura = await page.evaluate(() => window.scrollY)
    // Espera a que la altura quede guardada (se guarda al desplazarse).
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(sessionStorage.getItem('inbal:panel:obras:listado') ?? '{}').y ?? 0,
        ),
      )
      .toBeGreaterThan(300)

    await page.goto(`/admin/collections/obras/${ids[1]}`)
    const volver = page.locator('.step-nav a', { hasText: 'Obras' })
    await expect(volver).toHaveAttribute('href', /q=Regreso\+galeria\+e2e&acervo=MAM&orden=titulo/)
    await volver.click()
    await expect(page).toHaveURL(/\/admin\/collections\/obras\?estado=todas&q=Regreso/)
    await revisarListado()
    await expect
      .poll(() => page.evaluate(() => window.scrollY), { timeout: 10_000 })
      .toBeGreaterThan(altura - 50)
  })

  test('Atrás desde la página completa conserva el listado', async () => {
    await dejarListado()
    // Del buscador global a la ficha (navegación dentro del panel) y de regreso con Atrás.
    const caja = page.getByLabel('Buscar', { exact: true })
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await expect(caja).toBeVisible({ timeout: 500 })
    }).toPass({ timeout: 10_000 })
    await caja.fill(`${PREFIJO} 07`)
    await expect(page.locator('.inbal-paleta__item').first()).toContainText(`${PREFIJO} 07`, {
      timeout: 10_000,
    })
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/admin\/collections\/obras\/\d+/)
    await expect(page.locator('.step-nav a', { hasText: 'Obras' })).toBeVisible()
    await page.goBack()
    await revisarListado()
  })

  test('sin listado previo "← Obras" lleva a la galería sin filtros', async ({ browser }) => {
    const otra = await (await browser.newContext({ storageState: await page.context().storageState() })).newPage()
    await otra.goto(`/admin/collections/obras/${ids[1]}`)
    const volver = otra.locator('.step-nav a', { hasText: 'Obras' })
    await expect(volver).toHaveAttribute('href', '/admin/collections/obras?estado=todas')
    await volver.click()
    await expect(otra).toHaveURL(/\/admin\/collections\/obras\?estado=todas$/)
    await expect(otra.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie')).toHaveValue('')
    await otra.context().close()
  })

  test('"Obras" del menú lateral regresa al último listado', async () => {
    await dejarListado()
    await page.goto(`/admin/collections/obras/${ids[1]}`)
    const menu = page.locator('aside.inbal-menu').getByRole('link', { name: 'Obras', exact: true })
    await expect(menu).toHaveAttribute('href', /q=Regreso\+galeria\+e2e&acervo=MAM&orden=titulo/)
    await menu.click()
    await expect(page).toHaveURL(/\/admin\/collections\/obras\?estado=todas&q=Regreso/)
    await revisarListado()
  })

  test('sin listado previo, "Obras" del menú lleva a la galería sin parámetros', async ({ browser }) => {
    const otra = await (
      await browser.newContext({ storageState: await page.context().storageState() })
    ).newPage()
    await otra.goto(`/admin/collections/obras/${ids[1]}`)
    const menu = otra.locator('aside.inbal-menu').getByRole('link', { name: 'Obras', exact: true })
    await expect(menu).toHaveAttribute('href', '/admin/collections/obras')
    await menu.click()
    // Sin búsqueda; acervo y orden son los recordados en este navegador (localStorage), como
    // antes de INBAL-321.
    await expect(otra).toHaveURL(/\/admin\/collections\/obras\?estado=todas&acervo=MAM&orden=titulo$/)
    await expect(otra.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie')).toHaveValue('')
    await otra.context().close()
  })
})
