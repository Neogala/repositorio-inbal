import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { comoOpenpyxl } from '../helpers/openpyxl'
import { cleanupTestUser, seedTestUser } from '../helpers/seedUser'

// Carga de obras por Excel desde el panel (INBAL-294), con un editor de acervo (MAM): el
// archivo se arma en la prueba, se revisa la vista previa, se confirma y repetirlo no duplica.
const s = randomBytes(3).toString('hex')
const base = 8_000_000 + Math.floor(Math.random() * 900_000)
const sig = (n: number) => String(base + n)
const editor = {
  email: `e2e-carga-${s}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}
const nombres = {
  autores: `Carga E2E, Autora ${s}`,
  tecnicas: `Temple de carga ${s}`,
  disciplinas: `Pintura de carga ${s}`,
}
const ENCABEZADOS = [
  'No. SIGROPAM',
  'Título',
  'Autor',
  'Fecha de creación',
  'Técnica',
  'Disciplina',
  'Acervo',
]

const fila = (n: number, extra: Partial<Record<string, string>> = {}) => {
  const d = {
    titulo: `Carga ${n} ${s}`,
    tecnica: nombres.tecnicas,
    acervo: 'MAM',
    ...extra,
  }
  return [sig(n), d.titulo, nombres.autores, '1951', d.tecnica, nombres.disciplinas, d.acervo]
}

async function excel(filas: string[][], encabezados = ENCABEZADOS) {
  const libro = new ExcelJS.Workbook()
  const hoja = libro.addWorksheet('Obras')
  hoja.addRow(encabezados)
  // Como la plantilla del panel: los encabezados traen nota.
  hoja.getCell('A1').note = 'Obligatoria. Solo números.'
  for (const f of filas) hoja.addRow(f)
  return Buffer.from(await libro.xlsx.writeBuffer())
}

const cifra = (page: Page, texto: string) =>
  page.locator('.inbal-carga__cifra', { has: page.getByText(texto, { exact: true }) }).locator('b')

test.describe('Panel: importar obras desde Excel', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let archivo: Buffer
  const terminos: { coleccion: keyof typeof nombres; id: number }[] = []

  test.beforeAll(async ({ browser }) => {
    // En una base vacía el primer usuario se vuelve administrador: primero el admin.
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'users',
      data: { ...editor, rol: 'editor', acervo: 'MAM' },
      overrideAccess: true,
    })
    for (const coleccion of Object.keys(nombres) as (keyof typeof nombres)[]) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `E2E-${s}-${coleccion}`, nombre: nombres[coleccion] },
        overrideAccess: true,
      })
      terminos.push({ coleccion, id: t.id })
    }
    // Una obra publicada del acervo: lo que el editor cambie queda por aprobar.
    await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig(1),
        titulo: `Publicada ${s}`,
        autor: nombres.autores,
        autorCat: terminos[0].id,
        fechaTexto: '1940',
        anioInicio: 1940,
        tecnicaCat: terminos[1].id,
        disciplinaCat: terminos[2].id,
        museo: 'MAM',
        publicada: true,
      },
      overrideAccess: true,
    })
    // Como la 13061 de Vania: sin fecha (S/F), del MAM y con descripción que el archivo no trae.
    await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig(6),
        titulo: `Naturaleza ${s}`,
        autor: nombres.autores,
        autorCat: terminos[0].id,
        fechaTexto: 'S/F',
        tecnicaCat: terminos[1].id,
        disciplinaCat: terminos[2].id,
        museo: 'MAM',
        dimensiones: 'Obra: 29.3 × 48.5 cm',
        descripcion: `Descripción previa ${s}`,
        publicada: false,
      },
      overrideAccess: true,
    })
    archivo = await excel([
      fila(2),
      fila(3),
      fila(1, { titulo: `Propuesta ${s}` }),
      fila(4, { tecnica: 'Técnica que no existe' }),
      fila(5, { acervo: 'MUNAL' }),
    ])
    page = await (await browser.newContext()).newPage()
    await login({ page, user: editor })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: editor.email } },
      depth: 0,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3, 4, 5, 6, 7, 8].map(sig) } },
      overrideAccess: true,
    })
    if (docs[0]) {
      await payload.db.pool.query('DELETE FROM importaciones WHERE usuario = $1', [docs[0].id])
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { usuario: { equals: docs[0].id } },
      })
      await payload.delete({ collection: 'users', id: docs[0].id, overrideAccess: true })
    }
    for (const t of terminos)
      await payload.delete({ collection: t.coleccion, id: t.id, overrideAccess: true })
    await cleanupTestUser()
  })

  test('desde Obras se abre la carga y se descarga la plantilla', async () => {
    await page.goto('/admin/collections/obras?estado=todas')
    await page.getByRole('link', { name: 'Importar Excel' }).click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Importar obras desde Excel' }),
    ).toBeVisible()
    await expect(
      page.getByText('Solo se cargan obras del acervo asignado a tu usuario.'),
    ).toBeVisible()
    const plantilla = await page.evaluate(async () => {
      const r = await fetch('/api/importar-obras/plantilla', { credentials: 'include' })
      const bytes = new Uint8Array(await r.arrayBuffer())
      return {
        status: r.status,
        tipo: r.headers.get('content-type'),
        inicio: bytes[0],
        n: bytes.length,
      }
    })
    expect(plantilla.status).toBe(200)
    expect(plantilla.tipo).toContain('spreadsheetml')
    // Un .xlsx es un zip: empieza con "PK".
    expect(plantilla.inicio).toBe(0x50)
    expect(plantilla.n).toBeGreaterThan(1000)
  })

  test('la vista previa separa nuevas, cambios y errores; confirmar crea y deja la propuesta', async () => {
    const payload = await getPayload({ config })
    await page.locator('input[type="file"]').setInputFiles({
      name: `obras-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: archivo,
    })
    await expect(cifra(page, 'Nuevas')).toHaveText('2', { timeout: 30_000 })
    await expect(cifra(page, 'Por actualizar')).toHaveText('1')
    await expect(cifra(page, 'Con errores')).toHaveText('2')
    // Nada cambia antes de confirmar.
    const antes = await payload.count({
      collection: 'obras',
      where: { sigropam: { in: [2, 3].map(sig) } },
      overrideAccess: true,
    })
    expect(antes.totalDocs).toBe(0)

    await page.getByRole('button', { name: /^Con errores/ }).click()
    await expect(page.getByText(/no está en el catálogo de/)).toBeVisible()
    await expect(page.getByText('El acervo MUNAL no está asignado a tu usuario.')).toBeVisible()

    await page.getByRole('button', { name: 'Cargar 3 obras…' }).click()
    await expect(page.getByText('Los cambios a obras publicadas quedan por aprobar.')).toBeVisible()
    await page.getByRole('button', { name: 'Sí, cargar' }).click()
    await expect(page.getByText(/^Carga terminada/)).toBeVisible({ timeout: 60_000 })
    await expect(cifra(page, 'Creadas')).toHaveText('2')
    await expect(cifra(page, 'De ellas, por aprobar')).toHaveText('1')
    await expect(cifra(page, 'Fallidas')).toHaveText('0')

    const { docs } = await payload.find({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3].map(sig) } },
      sort: 'sigropam',
      depth: 0,
      overrideAccess: true,
    })
    expect(docs.map((d) => [d.sigropam, d.publicada, d.museo])).toEqual([
      [sig(1), true, 'MAM'],
      [sig(2), false, 'MAM'],
      [sig(3), false, 'MAM'],
    ])
    // Lo publicado no cambia hasta que se apruebe.
    expect(docs[0].titulo).toBe(`Publicada ${s}`)
    expect(docs[0].revision).toBe('enviada')
    expect(docs[1]).toMatchObject({ tecnica: nombres.tecnicas, fechaTexto: '1951' })
  })

  test('repetir el mismo archivo no duplica obras', async () => {
    const payload = await getPayload({ config })
    await page.getByRole('button', { name: 'Cargar otro archivo' }).click()
    await page.locator('input[type="file"]').setInputFiles({
      name: `obras-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: archivo,
    })
    await expect(cifra(page, 'Sin cambios')).toHaveText('3', { timeout: 30_000 })
    await expect(cifra(page, 'Nuevas')).toHaveText('0')
    await expect(cifra(page, 'Por actualizar')).toHaveText('0')
    await expect(page.getByRole('button', { name: 'Nada que cargar' })).toBeDisabled()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3].map(sig) } },
      overrideAccess: true,
    })
    expect(totalDocs).toBe(3)
  })

  // INBAL-294: la plantilla llenada con otra herramienta (openpyxl) no abría y el panel
  // pedía guardarla como .xlsx aunque ya lo era.
  test('abre el mismo archivo guardado con openpyxl', async () => {
    await page.locator('input[type="file"]').setInputFiles({
      name: `obras-openpyxl-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await comoOpenpyxl(archivo)),
    })
    await expect(cifra(page, 'Sin cambios')).toHaveText('3', { timeout: 30_000 })
    await expect(cifra(page, 'Con errores')).toHaveText('2')
    await expect(page.getByText(/No se pudo abrir/)).toHaveCount(0)
    await page.getByRole('button', { name: 'Cancelar' }).click()
  })

  // INBAL-310: errores del archivo aparte de los de los datos, celda y valor rechazado,
  // sugerencias del catálogo, valor actual contra propuesto, archivo corregido y totales.
  const COMPLETOS = [...ENCABEZADOS, 'Dimensiones', 'Descripción pública']
  const DIMENSIONES =
    'Obra: 29.3 × 48.5 × 2.0 cm / Soporte: 29.3 × 48.5 × 2 cm / Marco: 55.9 × 74.9 × 5.4 cm'
  const como13061 = () => {
    const f = fila(6, { titulo: `Naturaleza muerta ${s}` })
    f[3] = 'S/F'
    return [...f, DIMENSIONES, '']
  }

  test('un archivo sin una columna obligatoria es error del archivo, no de los datos', async () => {
    await page.locator('input[type="file"]').setInputFiles({
      name: `sin-disciplina-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await excel(
        [fila(2).filter((_, i) => i !== 5)],
        ENCABEZADOS.filter((e) => e !== 'Disciplina'),
      ),
    })
    const alerta = page.locator('.inbal-carga__mensaje--error')
    await expect(alerta).toContainText('No se pudo leer el archivo; no se revisó ninguna fila.', {
      timeout: 30_000,
    })
    await expect(alerta).toContainText(
      'Faltan columnas obligatorias en la hoja "Obras": Disciplina.',
    )
  })

  test('cada error dice celda, valor y coincidencias; el reporte se descarga; el archivo corregido se carga', async () => {
    const payload = await getPayload({ config })
    const conError = [...fila(7), '', '']
    conError[2] = `${nombres.autores}x`
    await page.locator('input[type="file"]').setInputFiles({
      name: `obras-310-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await excel([como13061(), conError], COMPLETOS),
    })
    await expect(cifra(page, 'Con errores')).toHaveText('1', { timeout: 30_000 })
    await expect(cifra(page, 'Por actualizar')).toHaveText('1')
    await expect(page.locator('.inbal-carga__mensaje--error')).toHaveCount(0)

    // El error: columna Autor (C) de la fila 3, el valor y el término parecido del catálogo.
    const error = page.locator('.inbal-carga__tabla li[data-tono="error"]').first()
    await expect(error).toContainText('Autor (celda C3):')
    await expect(error).toContainText(`Valor en el archivo: «${nombres.autores}x»`)
    await expect(error).toContainText(
      `Coincidencias parecidas en el catálogo de Autores: "${nombres.autores}"`,
    )
    await expect(error).toContainText('La carga no crea términos nuevos.')

    // La obra que ya existe: valor actual y propuesto; la descripción vacía no aparece.
    await page.getByRole('button', { name: /^Por actualizar/ }).click()
    const cambios = page.locator('.inbal-carga__cambios')
    await expect(cambios.getByRole('columnheader', { name: 'Valor actual' })).toBeVisible()
    const titulo = cambios.getByRole('row', { name: /Título/ })
    await expect(titulo).toContainText(`Naturaleza ${s}`)
    await expect(titulo).toContainText(`Naturaleza muerta ${s}`)
    await expect(cambios.getByRole('row', { name: /Dimensiones/ })).toContainText(DIMENSIONES)
    await expect(cambios).not.toContainText('Descripción')

    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Descargar reporte' }).click(),
    ])
    const reporte = await (await descarga.createReadStream()).toArray()
    const csv = Buffer.concat(reporte).toString('utf8')
    expect(csv).toContain(
      'hoja,fila,no_sigropam,titulo,accion,resultado,tipo,columna,celda,valor_en_archivo,valor_actual,detalle,como_corregir',
    )
    expect(csv).toContain(`"Obras","3","${sig(7)}"`)
    expect(csv).toContain('"Error en los datos","Autor","C3"')
    expect(csv).toContain(`"Cambio","Título","B2","Naturaleza muerta ${s}","Naturaleza ${s}"`)

    // Archivo corregido: la fila 3 ya trae el autor del catálogo; la 4 tiene otro error.
    const conTecnicaMala = [...fila(8, { tecnica: 'Técnica que no existe' }), '', '']
    const [elegir] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Elegir archivo corregido' }).click(),
    ])
    await elegir.setFiles({
      name: `obras-310-corregido-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await excel([como13061(), [...fila(7), '', ''], conTecnicaMala], COMPLETOS),
    })
    await expect(cifra(page, 'Nuevas')).toHaveText('1', { timeout: 30_000 })
    await expect(cifra(page, 'Por actualizar')).toHaveText('1')
    await expect(cifra(page, 'Con errores')).toHaveText('1')
    await page.getByRole('button', { name: 'Cargar 2 obras…' }).click()
    await page.getByRole('button', { name: 'Sí, cargar' }).click()
    await expect(page.getByText(/^Carga terminada/)).toBeVisible({ timeout: 60_000 })
    await expect(cifra(page, 'Filas procesadas')).toHaveText('3')
    await expect(cifra(page, 'Creadas')).toHaveText('1')
    await expect(cifra(page, 'Actualizadas')).toHaveText('1')
    await expect(cifra(page, 'Rechazadas por errores')).toHaveText('1')
    await expect(page.getByText(/Las filas rechazadas no se guardaron/)).toBeVisible()

    // La fila con error no se guardó; la 13061 se actualizó sin duplicarse ni perder datos.
    const { docs } = await payload.find({
      collection: 'obras',
      where: { sigropam: { in: [6, 7, 8].map(sig) } },
      sort: 'sigropam',
      depth: 0,
      overrideAccess: true,
    })
    expect(docs.map((d) => d.sigropam)).toEqual([sig(6), sig(7)])
    expect(docs[0]).toMatchObject({
      titulo: `Naturaleza muerta ${s}`,
      fechaTexto: 'S/F',
      museo: 'MAM',
      dimensiones: DIMENSIONES,
      descripcion: `Descripción previa ${s}`,
    })
    // S/F nunca se vuelve cero.
    expect(docs[0].anioInicio ?? null).toBeNull()
    expect(docs[0].anioFin ?? null).toBeNull()

    // La bitácora guarda archivo, hoja, usuario, fecha y totales.
    const { docs: registros } = await payload.find({
      collection: 'bitacora',
      where: {
        accion: { equals: 'importo' },
        obraTitulo: { equals: `Carga de Excel: obras-310-corregido-${s}.xlsx` },
      },
      depth: 0,
      overrideAccess: true,
    })
    expect(registros).toHaveLength(1)
    expect(registros[0].usuarioNombre).toBeTruthy()
    expect(registros[0].createdAt).toBeTruthy()
    expect(registros[0].resumen).toMatch(/^3 filas procesadas: creadas 1, actualizadas 1/)
    expect(registros[0].cambios).toMatchObject({
      archivo: `obras-310-corregido-${s}.xlsx`,
      hoja: 'Obras',
      procesadas: 3,
      creadas: 1,
      actualizadas: 1,
      rechazadas: 1,
    })
  })

  test('volver a cargar el mismo No. SIGROPAM no duplica ni borra con celdas vacías', async () => {
    const payload = await getPayload({ config })
    await page.getByRole('button', { name: 'Cargar otro archivo' }).click()
    await page.locator('input[type="file"]').setInputFiles({
      name: `obras-310-otra-vez-${s}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await excel([como13061()], COMPLETOS),
    })
    await expect(cifra(page, 'Sin cambios')).toHaveText('1', { timeout: 30_000 })
    await expect(cifra(page, 'Por actualizar')).toHaveText('0')
    await page.getByRole('button', { name: 'Cancelar' }).click()
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { sigropam: { equals: sig(6) } },
      overrideAccess: true,
    })
    expect(totalDocs).toBe(1)
  })
})
