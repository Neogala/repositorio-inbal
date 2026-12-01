import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-330: No. de Pago en Especie en la ficha del panel (prefijo PE- fijo y cinco dígitos),
// en el buscador de la galería y en la carga por Excel.
const s = randomBytes(3).toString('hex')
const base = 8_950_000 + Math.floor(Math.random() * 40_000)
const sig = (n: number) => String(base + n)
const pe0 = 10_000 + Math.floor(Math.random() * 80_000)
const digitos = (n: number) => String(pe0 + n).padStart(5, '0')
const pe = (n: number) => `PE-${digitos(n)}`
const nombres = {
  autores: `Pago E2E, Autora ${s}`,
  tecnicas: `Temple de pago ${s}`,
  disciplinas: `Pintura de pago ${s}`,
}

const cifra = (page: Page, texto: string) =>
  page.locator('.inbal-carga__cifra', { has: page.getByText(texto, { exact: true }) }).locator('b')

test.describe('Panel: No. de Pago en Especie', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let obraId: number
  const terminos: { coleccion: keyof typeof nombres; id: number }[] = []

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    for (const coleccion of Object.keys(nombres) as (keyof typeof nombres)[]) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `PE-${s}-${coleccion}`, nombre: nombres[coleccion] },
        overrideAccess: true,
      })
      terminos.push({ coleccion, id: t.id })
    }
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig(1),
        titulo: `Pago en especie ${s}`,
        autor: nombres.autores,
        autorCat: terminos[0].id,
        tecnicaCat: terminos[1].id,
        disciplinaCat: terminos[2].id,
        fechaTexto: '1960',
        museo: 'MAM',
      },
      overrideAccess: true,
    })
    obraId = obra.id
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3].map(sig) } },
      overrideAccess: true,
      trash: true,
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

  test('la ficha muestra PE- fijo, rechaza lo incompleto y guarda con el No. SIGROPAM', async () => {
    const payload = await getPayload({ config })
    await page.goto(`/admin/collections/obras/${obraId}`)
    await page.getByText('Catálogo', { exact: true }).click()
    const campo = page.locator('.campo-pago-especie')
    await expect(campo.getByText('No. de Pago en Especie')).toBeVisible()
    await expect(campo.locator('.campo-pago-especie__prefijo')).toHaveText('PE-')
    const entrada = page.locator('#field-pagoEspecie')

    // Incompleto: el panel no guarda y dice qué falta.
    await entrada.fill('125')
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(campo.getByText(/está incompleto: lleva cinco dígitos/)).toBeVisible()
    expect(
      (await payload.findByID({ collection: 'obras', id: obraId })).pagoEspecie ?? null,
    ).toBeNull()

    // Pegar el identificador completo deja solo los dígitos; se guarda con sus ceros.
    await entrada.fill(pe(1))
    await expect(entrada).toHaveValue(digitos(1))
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(page.getByText('Se actualizó con éxito').first()).toBeVisible()
    const guardada = await payload.findByID({ collection: 'obras', id: obraId })
    expect(guardada).toMatchObject({ sigropam: sig(1), pagoEspecie: pe(1) })
    await page.reload()
    await page.getByText('Catálogo', { exact: true }).click()
    await expect(page.locator('#field-pagoEspecie')).toHaveValue(digitos(1))
  })

  test('la galería de Obras la encuentra por su No. de Pago en Especie', async () => {
    await page.goto('/admin/collections/obras?estado=todas')
    const buscar = page.getByPlaceholder('Título, autor, No. SIGROPAM o de Pago en Especie')
    await buscar.fill(pe(1))
    await expect(page.locator('.inbal-tarjeta')).toHaveCount(1, { timeout: 10_000 })
    await expect(page.locator('.inbal-tarjeta').first()).toContainText(`Pago en especie ${s}`)
    await buscar.fill(digitos(1))
    await expect(page.locator('.inbal-tarjeta')).toHaveCount(1, { timeout: 10_000 })
  })

  test('la carga por Excel lee su columna y rechaza el formato malo', async () => {
    const payload = await getPayload({ config })
    const libro = new ExcelJS.Workbook()
    const hoja = libro.addWorksheet('Obras')
    hoja.addRow([
      'No. SIGROPAM',
      'No. de Pago en Especie',
      'Título',
      'Autor',
      'Fecha de creación',
      'Técnica',
      'Disciplina',
      'Acervo',
    ])
    const resto = [nombres.autores, '1951', nombres.tecnicas, nombres.disciplinas, 'MAM']
    hoja.addRow([sig(2), pe(2), `Carga ${s}`, ...resto])
    hoja.addRow([sig(3), 'PE-12', `Carga mal ${s}`, ...resto])
    await page.goto('/admin/collections/obras?estado=todas')
    await page.getByRole('link', { name: 'Importar Excel' }).click()
    await page.locator('input[type="file"]').setInputFiles({
      name: `pago-especie-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await libro.xlsx.writeBuffer()),
    })
    await expect(cifra(page, 'Nuevas')).toHaveText('1', { timeout: 30_000 })
    await expect(cifra(page, 'Con errores')).toHaveText('1')
    await page.getByRole('button', { name: /^Con errores/ }).click()
    const error = page.locator('.inbal-carga__tabla li[data-tono="error"]').first()
    await expect(error).toContainText('No. de Pago en Especie (celda B3):')
    await expect(error).toContainText('está incompleto')
    await expect(error).toContainText('Valor en el archivo: «PE-12»')

    await page.getByRole('button', { name: 'Cargar 1 obra…' }).click()
    await page.getByRole('button', { name: 'Sí, cargar' }).click()
    await expect(page.getByText(/^Carga terminada/)).toBeVisible({ timeout: 60_000 })
    const { docs } = await payload.find({
      collection: 'obras',
      where: { sigropam: { in: [2, 3].map(sig) } },
      depth: 0,
      overrideAccess: true,
    })
    expect(docs.map((d) => [d.sigropam, d.pagoEspecie])).toEqual([[sig(2), pe(2)]])
  })
})
