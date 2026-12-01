import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-327: galería de Obras en lista además de mosaico, filtro desplegable de Autor con
// búsqueda en el catálogo y la selección de la lista en "Obras seleccionadas" del exportar.
// Crea sus propias obras y autores: no depende del contenido del prototipo.
const s = randomBytes(3).toString('hex')
const base = 7_000_000 + Math.floor(Math.random() * 900_000)
const sig = (n: number) => String(base + n)
const marca = `Lista E2E ${s}`
const autora = `Listada, Autora ${s}`
const otro = `Otro, Autor ${s}`
const pago = `PE-${10_000 + Math.floor(Math.random() * 90_000)}`

test.describe('Panel: galería de obras en lista y filtro de autor', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  const autores: number[] = []
  const obras: number[] = []

  test.beforeAll(async ({ browser }) => {
    const payload = await getPayload({ config })
    for (const [i, nombre] of [autora, otro].entries()) {
      const t = await payload.create({
        collection: 'autores',
        data: { clave: `LIS-${s}-${i}`, nombre, activo: true },
        overrideAccess: true,
      })
      autores.push(t.id)
    }
    // 6 de la autora (una aún sin ligar al catálogo, con el mismo nombre) y 3 del otro autor.
    for (let n = 1; n <= 9; n++) {
      const deAutora = n <= 6
      const obra = await payload.create({
        collection: 'obras',
        data: {
          sigropam: sig(n),
          titulo: `${marca} ${n}`,
          autor: deAutora ? autora : otro,
          ...(n === 6 ? {} : { autorCat: deAutora ? autores[0] : autores[1] }),
          fechaTexto: `ca. 19${10 + n}`,
          anioInicio: 1910 + n,
          tecnica: 'Óleo sobre tela',
          disciplina: 'Pintura',
          museo: n % 2 ? 'MAM' : 'MUNAL',
          derechos: 'autorizada',
          ...(n === 1 ? { pagoEspecie: pago } : {}),
        },
        overrideAccess: true,
      })
      obras.push(obra.id)
    }
    await seedTestUser()
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { id: { in: obras } },
      overrideAccess: true,
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { sigropam: { in: Array.from({ length: 9 }, (_, i) => sig(i + 1)) } },
    })
    for (const id of autores)
      await payload.delete({ collection: 'autores', id, overrideAccess: true })
    await cleanupTestUser()
  })

  const buscador = () => page.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie')
  const tabla = () => page.locator('.inbal-tabla-obras table')
  const filas = () => tabla().locator('tbody tr')

  test('conmuta entre mosaico y lista y lo recuerda', async () => {
    await page.goto('/admin/collections/obras?estado=todas')
    await buscador().fill(marca)
    await expect(page.locator('.inbal-tarjeta')).toHaveCount(9, { timeout: 15_000 })
    const vista = page.getByRole('group', { name: 'Vista' })
    await expect(vista.getByRole('button', { name: 'Mosaico' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await vista.getByRole('button', { name: 'Lista' }).click()
    await expect(vista.getByRole('button', { name: 'Lista' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(filas()).toHaveCount(9)
    await expect(page.locator('.inbal-tarjeta')).toHaveCount(0)

    const encabezados = await tabla().locator('thead th').allInnerTexts()
    expect(encabezados.map((t) => t.trim()).filter(Boolean)).toEqual([
      'Imagen',
      'Título',
      'Autor',
      'Fecha',
      'Técnica',
      'Acervo',
      'No. SIGROPAM',
      'No. de Pago en Especie',
      'Estado editorial',
      'Publicada',
    ])
    const primera = filas()
      .filter({ hasText: `${marca} 1` })
      .first()
    await expect(primera).toContainText(autora)
    await expect(primera).toContainText('ca. 1911')
    await expect(primera).toContainText('Óleo sobre tela')
    await expect(primera).toContainText(sig(1))
    await expect(primera).toContainText(pago)
    await expect(primera).toContainText('Sin enviar')
    await expect(primera.getByRole('switch')).toBeVisible()

    // Se recuerda al volver a entrar.
    await page.reload()
    await expect(filas()).toHaveCount(9, { timeout: 15_000 })
    await expect(
      page.getByRole('group', { name: 'Vista' }).getByRole('button', { name: 'Lista' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  test('la cabecera ordena con el mismo selector de orden', async () => {
    await page.getByRole('button', { name: 'Título', exact: true }).click()
    await expect(page.getByLabel('Ordenar')).toHaveValue('titulo')
    await expect(tabla().locator('th[aria-sort="ascending"]')).toHaveText('Título')
    await expect(filas().first()).toContainText(`${marca} 1`)
    await page.getByLabel('Ordenar').selectOption('anioInicio')
    await expect(tabla().locator('th[aria-sort="ascending"]')).toHaveText('Fecha')
    await expect(page).toHaveURL(/orden=anioInicio/)
  })

  test('la lista pasa la auditoría de accesibilidad', async () => {
    const { violations } = await new AxeBuilder({ page })
      .include('.inbal-galeria')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  })

  test('la selección de la lista va a "Obras seleccionadas" del exportar', async () => {
    await filas().nth(0).getByRole('checkbox').check()
    await filas().nth(2).getByRole('checkbox').check()
    await expect(page.getByText('2 obras seleccionadas')).toBeVisible()
    await page.getByRole('button', { name: 'Exportar a Excel' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Exportar a Excel' })
    await expect(dialogo.getByRole('radio', { name: /Obras seleccionadas/ })).toBeChecked()
    await expect(dialogo.getByText(/Se exportarán 2 fichas de obra seleccionadas\./)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialogo).toBeHidden()
    // En mosaico siguen marcadas las mismas.
    await page
      .getByRole('group', { name: 'Vista' })
      .getByRole('button', { name: 'Mosaico' })
      .click()
    await expect(page.locator('.inbal-tarjeta[data-seleccionada="true"]')).toHaveCount(2)
    // Seleccionar todas desde la cabecera de la lista.
    await page.getByRole('group', { name: 'Vista' }).getByRole('button', { name: 'Lista' }).click()
    await page.getByRole('checkbox', { name: 'Seleccionar todas las obras cargadas' }).check()
    await expect(page.getByText('9 obras seleccionadas')).toBeVisible()
    await page.getByRole('button', { name: 'Quitar selección' }).click()
  })

  test('filtra por autor con búsqueda en el catálogo', async () => {
    const boton = page.getByRole('button', { name: /Filtrar por autor/ })
    await expect(boton).toHaveText(/Todos los autores/)
    await boton.click()
    const caja = page.getByRole('combobox', { name: 'Buscar autor' })
    await expect(caja).toBeFocused()
    await caja.fill(`listada ${s}`)
    const opcion = page.getByRole('option', { name: autora })
    await expect(opcion).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('option', { name: otro })).toHaveCount(0)
    // Con el teclado: la primera es "Todos los autores", la segunda la autora.
    await caja.press('ArrowDown')
    await caja.press('Enter')
    await expect(boton).toHaveText(new RegExp(autora.replace(/[,.]/g, '.')))
    // Las 6 de la autora, también la que aún no está ligada al catálogo.
    await expect(filas()).toHaveCount(6, { timeout: 10_000 })
    await expect(filas().filter({ hasText: otro })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^MAM/ }).locator('span')).toHaveText('3')
    await expect(page).toHaveURL(new RegExp(`autor=${autores[0]}`))

    // El exportar describe el filtro y cuenta las mismas.
    await page.getByRole('button', { name: 'Exportar a Excel' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Exportar a Excel' })
    await expect(dialogo.getByText(new RegExp(`autor ${autora}`))).toBeVisible()
    await expect(
      dialogo.getByText(/Se exportarán 6 fichas de obra con los filtros actuales/),
    ).toBeVisible({ timeout: 10_000 })
    await page.keyboard.press('Escape')

    // Recargar conserva el autor con su nombre.
    await page.reload()
    await expect(page.getByRole('button', { name: /Filtrar por autor/ })).toHaveText(
      new RegExp(autora.replace(/[,.]/g, '.')),
      { timeout: 15_000 },
    )
    await expect(filas()).toHaveCount(6, { timeout: 15_000 })

    // Quitar el filtro.
    await page.getByRole('button', { name: `Quitar el filtro de autor ${autora}` }).click()
    await expect(filas()).toHaveCount(9, { timeout: 10_000 })
  })

  test('en celular la lista se ve como tarjetas', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(filas()).toHaveCount(9)
    await expect(tabla().locator('thead th', { hasText: 'Técnica' })).toBeHidden()
    const fila = filas().first()
    await expect(fila).toBeVisible()
    await expect(fila.getByRole('checkbox')).toBeVisible()
    await expect(fila.getByRole('switch')).toBeVisible()
    // Sin desplazamiento horizontal de la página.
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(desborde).toBeLessThanOrEqual(1)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page
      .getByRole('group', { name: 'Vista' })
      .getByRole('button', { name: 'Mosaico' })
      .click()
  })
})
