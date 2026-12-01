import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'
import { randomBytes } from 'crypto'
import { readFile } from 'fs/promises'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser } from '../helpers/seedUser'

// Exportar fichas de obra a Excel desde la galería (INBAL-327), con un editor del MAM: total
// antes de descargar, filtros en todas las páginas, selección, miniaturas incrustadas y sin
// ellas. Requiere las obras del prototipo (npm run importar:prototipo) para la imagen.
const s = randomBytes(3).toString('hex')
const base = 8_000_000 + Math.floor(Math.random() * 900_000)
const sig = (n: number) => String(base + n)
const marca = `Exportar E2E ${s}`
const editor = {
  email: `e2e-exportar-${s}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}
// INBAL-327: exportar es un permiso por usuario; este editor no lo tiene.
const sinPermiso = {
  email: `e2e-exportar-sin-${s}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}

async function abrirLibro(page: Page, accion: () => Promise<void>) {
  const [descarga] = await Promise.all([page.waitForEvent('download'), accion()])
  const ruta = await descarga.path()
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(await readFile(ruta))
  return { libro, nombre: descarga.suggestedFilename() }
}

test.describe('Panel: exportar obras a Excel', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'users',
      data: { ...editor, rol: 'editor', acervo: 'MAM', exportaExcel: true },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'users',
      data: { ...sinPermiso, rol: 'editor', acervo: 'MAM' },
      overrideAccess: true,
    })
    const { docs } = await payload.find({
      collection: 'media',
      where: { 'sizes.miniatura.filename': { exists: true } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    // 30 obras del MAM (más de una página de la galería) y una de otro acervo.
    for (let n = 1; n <= 31; n++)
      await payload.create({
        collection: 'obras',
        data: {
          sigropam: sig(n),
          titulo: `${marca} ${String(n).padStart(2, '0')}`,
          autor: 'Autor de prueba',
          fechaTexto: n === 1 ? 'ca. 1930' : 'S/F',
          museo: n === 31 ? 'MUNAL' : 'MAM',
          publicada: false,
          ...(n === 1 && docs[0] ? { imagen: docs[0].id } : {}),
        },
        overrideAccess: true,
      })
    page = await (await browser.newContext({ acceptDownloads: true })).newPage()
    await login({ page, user: editor })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: Array.from({ length: 31 }, (_, i) => sig(i + 1)) } },
      overrideAccess: true,
      trash: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { equals: sinPermiso.email } },
      overrideAccess: true,
    })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: editor.email } },
      depth: 0,
      overrideAccess: true,
    })
    if (docs[0]) {
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { usuario: { equals: docs[0].id } },
      })
      await payload.delete({ collection: 'users', id: docs[0].id, overrideAccess: true })
    }
    await cleanupTestUser()
  })

  test('resultados filtrados: total antes de descargar y todas las páginas', async () => {
    await page.goto('/admin/collections/obras?estado=todas')
    await page.getByRole('searchbox', { name: 'Buscar obras' }).fill(marca)
    await expect(page.getByText('30 obras', { exact: true })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Exportar a Excel' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Exportar a Excel' })
    await expect(dialogo.getByRole('radio', { name: /Resultados de los filtros/ })).toBeChecked()
    await expect(dialogo.getByRole('radio', { name: /Obras seleccionadas/ })).toBeDisabled()
    await expect(
      dialogo.getByText(/Se exportarán 30 fichas de obra con los filtros actuales/),
    ).toBeVisible()
    await expect(dialogo.getByRole('checkbox', { name: /Incluir miniaturas/ })).toBeChecked()
    await expect(dialogo.getByText(/Con miniaturas el archivo pesa más/)).toBeVisible()
    // Sin la animación de entrada: a media opacidad axe mide mal el contraste.
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running'),
    )
    const { violations } = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])

    const { libro, nombre } = await abrirLibro(page, () =>
      dialogo.getByRole('button', { name: 'Exportar 30 fichas de obra' }).click(),
    )
    expect(nombre).toMatch(/^obras-inbal-\d{4}-\d{2}-\d{2}\.xlsx$/)
    await expect(dialogo.getByText(/Listo: 30 fichas de obra en un archivo/)).toBeVisible()
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Obras', 'Imágenes', 'Acerca de'])
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.getCell('A1').value).toBe('Miniatura')
    expect(hoja.rowCount).toBe(31)
    // Orden de la galería (autor y luego id): la primera es la de la imagen.
    const encabezados = (hoja.getRow(1).values as unknown[]).slice(1)
    const col = (t: string) => encabezados.indexOf(t) + 1
    expect(hoja.getRow(2).getCell(col('No. SIGROPAM')).value).toBe(sig(1))
    expect(hoja.getRow(2).getCell(col('Fecha de creación')).value).toBe('ca. 1930')
    expect(hoja.getRow(3).getCell(1).value).toBe('Sin imagen')
    expect(hoja.getImages()).toHaveLength(1)
    const sigropams = Array.from({ length: 30 }, (_, i) =>
      String(hoja.getRow(i + 2).getCell(col('No. SIGROPAM')).value),
    )
    expect(new Set(sigropams).size).toBe(30)
    expect(sigropams).not.toContain(sig(31))
    await dialogo.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
    await expect(dialogo).toBeHidden()
  })

  test('obras seleccionadas, sin miniaturas', async () => {
    const tarjetas = page.locator('.inbal-tarjeta')
    await tarjetas.nth(1).getByRole('checkbox').check()
    await tarjetas.nth(2).getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Exportar a Excel' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Exportar a Excel' })
    await expect(dialogo.getByRole('radio', { name: /Obras seleccionadas/ })).toBeChecked()
    await dialogo.getByRole('checkbox', { name: /Incluir miniaturas/ }).uncheck()
    await expect(dialogo.getByText(/Se exportarán 2 fichas de obra seleccionadas\./)).toBeVisible()
    const { libro } = await abrirLibro(page, () =>
      dialogo.getByRole('button', { name: 'Exportar 2 fichas de obra' }).click(),
    )
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.getCell('A1').value).toBe('ID del registro')
    expect(hoja.rowCount).toBe(3)
    expect(hoja.getImages()).toHaveLength(0)
    await expect(dialogo.getByText(/Listo: 2 fichas de obra en un archivo/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialogo).toBeHidden()

    // La bitácora guarda las dos exportaciones del editor, con su alcance.
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'bitacora',
      where: { accion: { equals: 'exportar' }, usuarioNombre: { equals: editor.email } },
      sort: 'createdAt',
      overrideAccess: true,
    })
    expect(docs.map((d) => (d.cambios as { alcance: string; estado: string }).alcance)).toEqual([
      'filtros',
      'seleccion',
    ])
    expect(docs.map((d) => (d.cambios as { estado: string }).estado)).toEqual([
      'terminada',
      'terminada',
    ])
  })

  test('sin resultados avisa y no genera archivo', async () => {
    await page.getByRole('searchbox', { name: 'Buscar obras' }).fill(`no-existe-${s}`)
    await expect(page.getByText('No hay obras con estos filtros')).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Exportar a Excel' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Exportar a Excel' })
    // La selección sigue marcada: se elige el alcance de los filtros.
    await dialogo.getByRole('radio', { name: /Resultados de los filtros/ }).check()
    await expect(
      dialogo.getByText(/No hay fichas de obra para exportar con este alcance/),
    ).toBeVisible()
    await expect(dialogo.getByRole('button', { name: /^Exportar/ })).toBeDisabled()
  })

  test('sin el permiso de exportar no aparece el botón', async ({ browser }) => {
    const otra = await (await browser.newContext()).newPage()
    await login({ page: otra, user: sinPermiso })
    await otra.goto('/admin/collections/obras?estado=todas')
    await expect(otra.locator('.inbal-tarjeta').first()).toBeVisible({ timeout: 20_000 })
    await expect(otra.getByRole('link', { name: 'Importar Excel' })).toBeVisible()
    await expect(otra.getByRole('button', { name: 'Exportar a Excel' })).toHaveCount(0)
    await otra.context().close()
  })
})
