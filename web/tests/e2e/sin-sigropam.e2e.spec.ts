import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import { readFile } from 'fs/promises'
import path from 'path'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-330: obra de Pago en Especie sin No. SIGROPAM. En la ficha del panel se marca la
// casilla, el SIGROPAM queda vacío y deshabilitado y el No. de Pago en Especie se vuelve
// obligatorio; la obra se identifica por él: imagen por nombre, ficha pública en
// /obras/PE-XXXXX, buscador, exportación y nueva carga del mismo archivo.
const s = randomBytes(3).toString('hex')
const base = 8_970_000 + Math.floor(Math.random() * 20_000)
const sig = (n: number) => String(base + n)
const pe0 = 10_000 + Math.floor(Math.random() * 80_000)
const digitos = (n: number) => String(pe0 + n).padStart(5, '0')
const pe = (n: number) => `PE-${digitos(n)}`
const marca = `Sin SIGROPAM E2E ${s}`
const nombres = {
  autores: `Especie E2E, Autora ${s}`,
  tecnicas: `Temple sin sigropam ${s}`,
  disciplinas: `Pintura sin sigropam ${s}`,
}

const cifra = (page: Page, texto: string) =>
  page.locator('.inbal-carga__cifra', { has: page.getByText(texto, { exact: true }) }).locator('b')

test.describe('Obra de Pago en Especie sin No. SIGROPAM', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let obraId: number
  let conSigropamId: number
  const terminos: { coleccion: keyof typeof nombres; id: number }[] = []

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    for (const coleccion of Object.keys(nombres) as (keyof typeof nombres)[]) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `SS-${s}-${coleccion}`, nombre: nombres[coleccion] },
        overrideAccess: true,
      })
      terminos.push({ coleccion, id: t.id })
    }
    const crear = async (n: number, titulo: string) =>
      (
        await payload.create({
          collection: 'obras',
          data: {
            sigropam: sig(n),
            titulo,
            autor: nombres.autores,
            autorCat: terminos[0].id,
            tecnicaCat: terminos[1].id,
            disciplinaCat: terminos[2].id,
            fechaTexto: '1962',
            anioInicio: 1962,
            anioFin: 1962,
            museo: 'MAM',
            derechos: 'autorizada',
          },
          overrideAccess: true,
        })
      ).id
    obraId = await crear(1, `${marca} sin numero`)
    // Una obra con SIGROPAM al lado: debe seguir como siempre.
    conSigropamId = await crear(2, `${marca} con numero`)
    page = await (await browser.newContext({ acceptDownloads: true })).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { id: { in: [obraId, conSigropamId] } },
      overrideAccess: true,
      trash: true,
    })
    await payload.delete({
      collection: 'media',
      where: { filename: { like: `MAM_${pe(1)}` } },
      overrideAccess: true,
    })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: testUser.email } },
      depth: 0,
      overrideAccess: true,
    })
    if (docs[0]) {
      await payload.db.pool.query('DELETE FROM importaciones WHERE usuario = $1', [docs[0].id])
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { usuario: { equals: docs[0].id } },
      })
    }
    for (const t of terminos)
      await payload.delete({ collection: t.coleccion, id: t.id, overrideAccess: true })
    await cleanupTestUser()
  })

  test('la casilla vacía el SIGROPAM y exige el No. de Pago en Especie', async () => {
    const payload = await getPayload({ config })
    await page.goto(`/admin/collections/obras/${obraId}`)
    await page.getByText('Catálogo', { exact: true }).click()
    const sigropam = page.locator('#field-sigropam')
    await expect(sigropam).toHaveValue(sig(1))
    await page.getByLabel('No se cuenta con No. SIGROPAM').check()
    await expect(sigropam).toHaveValue('')
    await expect(sigropam).toBeDisabled()

    // Sin el No. de Pago en Especie no se guarda y dice por qué.
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(
      page.getByText('Esta obra no tiene No. SIGROPAM: escribe su No. de Pago en Especie'),
    ).toBeVisible()
    expect((await payload.findByID({ collection: 'obras', id: obraId })).sigropam).toBe(sig(1))

    await page.locator('#field-pagoEspecie').fill(digitos(1))
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(page.getByText('Se actualizó con éxito').first()).toBeVisible()
    expect(await payload.findByID({ collection: 'obras', id: obraId })).toMatchObject({
      sigropam: null,
      sinSigropam: true,
      pagoEspecie: pe(1),
      clavePublica: pe(1),
    })
    await page.reload()
    await page.getByText('Catálogo', { exact: true }).click()
    await expect(page.getByLabel('No se cuenta con No. SIGROPAM')).toBeChecked()
    await expect(page.locator('#field-sigropam')).toBeDisabled()
  })

  test('una imagen llamada con su PE se asigna sola a la obra', async () => {
    await page.goto('/admin/collections/media')
    await page.locator('input[type=file][multiple]').setInputFiles({
      name: `MAM_${pe(1)}.png`,
      mimeType: 'image/png',
      buffer: readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png')),
    })
    await expect(page.locator('.inbal-subidas li').first()).toContainText('Asignada', {
      timeout: 30_000,
    })
    const payload = await getPayload({ config })
    const obra = await payload.findByID({ collection: 'obras', id: obraId, depth: 1 })
    expect((obra.imagen as { filename?: string } | null)?.filename).toBe(`MAM_${pe(1)}.png`)
  })

  test('publicada, su ficha está en /obras/PE-XXXXX y el buscador la encuentra', async () => {
    const payload = await getPayload({ config })
    await payload.update({
      collection: 'obras',
      where: { id: { in: [obraId, conSigropamId] } },
      data: { publicada: true },
      overrideAccess: true,
    })
    const r = await page.goto(`/obras/${pe(1)}`)
    expect(r?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${marca} sin numero`)
    const fila = page.locator('dl > div', { has: page.getByText('No. de Pago en Especie') })
    await expect(fila.locator('dd')).toHaveText(pe(1))
    await expect(page.locator('dl dt', { hasText: 'No. SIGROPAM' })).toHaveCount(0)
    // En minúsculas también; el SIGROPAM que tenía ya no lleva a ninguna ficha.
    expect((await page.goto(`/obras/${pe(1).toLowerCase()}`))?.status()).toBe(200)
    expect((await page.goto(`/obras/${sig(1)}`))?.status()).toBe(404)

    // La obra con SIGROPAM sigue en su URL de siempre.
    expect((await page.goto(`/obras/${sig(2)}`))?.status()).toBe(200)
    await expect(
      page.locator('dl > div', { has: page.getByText('No. SIGROPAM') }).locator('dd'),
    ).toHaveText(sig(2))

    await page.goto(`/obras?q=${pe(1)}`)
    const tarjeta = page.locator(`a[href="/obras/${pe(1)}"]`)
    await expect(tarjeta).toHaveCount(1)
    await tarjeta.click()
    await expect(page).toHaveURL(new RegExp(`/obras/${pe(1)}$`))

    // Investigación: por su PE en el campo del No. SIGROPAM, con la liga a su ficha.
    await page.goto(`/investigacion?sigropam=${pe(1)}`)
    await expect(page.getByRole('cell', { name: `${pe(1)} (Pago en Especie)` })).toBeVisible()
    await expect(page.locator(`a[href="/obras/${pe(1)}"]`).first()).toBeVisible()
  })

  test('se exporta con el SIGROPAM vacío y su PE, y al volver a cargarlo no cambia nada', async () => {
    await page.goto('/admin/collections/obras?estado=todas')
    await page.getByRole('searchbox', { name: 'Buscar obras' }).fill(marca)
    await expect(page.getByText('2 obras', { exact: true })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Exportar a Excel' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Exportar a Excel' })
    await dialogo.getByRole('checkbox', { name: /Incluir miniaturas/ }).uncheck()
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      dialogo.getByRole('button', { name: 'Exportar 2 fichas de obra' }).click(),
    ])
    const archivo = await readFile(await descarga.path())
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(archivo)
    const hoja = libro.getWorksheet('Obras')!
    const encabezados = (hoja.getRow(1).values as unknown[]).slice(1)
    const col = (t: string) => encabezados.indexOf(t) + 1
    const filas = [2, 3].map((r) => ({
      sigropam: hoja.getRow(r).getCell(col('No. SIGROPAM')).value ?? null,
      pago: hoja.getRow(r).getCell(col('No. de Pago en Especie')).value ?? null,
      titulo: hoja.getRow(r).getCell(col('Título')).value,
    }))
    expect(filas).toEqual(
      expect.arrayContaining([
        { sigropam: null, pago: pe(1), titulo: `${marca} sin numero` },
        { sigropam: sig(2), pago: null, titulo: `${marca} con numero` },
      ]),
    )
    await dialogo.getByRole('button', { name: 'Cerrar', exact: true }).last().click()

    // El mismo archivo, sin tocarlo: las dos obras se reconocen (una por su PE).
    await page.getByRole('link', { name: 'Importar Excel' }).click()
    await page.locator('input[type="file"]').setInputFiles({
      name: `sin-sigropam-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: archivo,
    })
    await expect(cifra(page, 'Sin cambios')).toHaveText('2', { timeout: 30_000 })
    await expect(cifra(page, 'Nuevas')).toHaveText('0')
    await expect(cifra(page, 'Con errores')).toHaveText('0')
  })
})
