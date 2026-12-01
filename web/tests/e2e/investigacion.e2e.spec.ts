import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'
import { readFile } from 'fs/promises'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'

// Requiere las obras del prototipo cargadas: npm run importar:prototipo

const resultados = (page: import('@playwright/test').Page) =>
  page
    .locator('#busqueda tbody tr')
    .filter({ has: page.getByRole('link', { name: 'Ver ficha →' }) })

test.describe('Investigación', () => {
  test('busca en el servidor y deja la búsqueda en la URL', async ({ page }) => {
    await page.goto('/investigacion')
    await page.getByRole('textbox', { name: 'Título o palabra clave' }).fill('paisaje')
    await page.locator('#busqueda').getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page).toHaveURL(/q=paisaje/)
    await expect(resultados(page).first()).toBeVisible()
    const total = Number(await page.locator('#busqueda [role="status"] b').first().textContent())
    expect(total).toBeGreaterThan(0)
    await expect(resultados(page)).toHaveCount(Math.min(total, 50))
  })

  // INBAL-312: el campo se llama No. SIGROPAM y trae exactamente esa obra.
  test('busca por No. SIGROPAM exacto', async ({ page }) => {
    await page.goto('/investigacion?todas=1')
    const sigropam = (await resultados(page).first().locator('td').nth(8).textContent())!.trim()
    await page.getByRole('textbox', { name: 'No. SIGROPAM', exact: true }).fill(sigropam)
    await page.locator('#busqueda').getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`sigropam=${sigropam}`))
    await expect(resultados(page)).toHaveCount(1)
    await expect(resultados(page).first()).toContainText(sigropam)
    await expect(page.getByText('ID CENCROPAM')).toHaveCount(0)
  })

  test('pagina de 50 en 50 y ordena por columna', async ({ page }) => {
    await page.goto('/investigacion?todas=1')
    await expect(resultados(page)).toHaveCount(50)
    await page.getByRole('link', { name: 'Página 2' }).click()
    await expect(page).toHaveURL(/pagina=2/)
    await page.getByRole('button', { name: /^Año/ }).click()
    await expect(page).toHaveURL(/orden=anio/)
    await expect(page).not.toHaveURL(/pagina=2/)
    await expect(page.getByRole('columnheader', { name: /Año/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
  })

  test('la selección para citar se conserva entre páginas', async ({ page }) => {
    await page.goto('/investigacion?todas=1')
    const primera = resultados(page).first()
    const titulo = (await primera.locator('td').nth(1).textContent())!.trim()
    await primera.getByRole('checkbox').check()
    await page.getByRole('link', { name: 'Página 2' }).click()
    await expect(page).toHaveURL(/pagina=2/)
    const cita = page.locator('#citacion')
    await expect(cita.getByText('1', { exact: true }).first()).toBeVisible()
    await expect(cita.getByText(titulo).first()).toBeVisible()
    await expect(cita.getByText(/APA/).first()).toBeVisible()
  })

  // INBAL-328: Excel con miniaturas, todos los resultados (sin tope) y en el orden de la tabla.
  test('exporta a Excel todos los resultados con filtros, orden y miniaturas', async ({ page }) => {
    await page.goto('/investigacion?todas=1&orden=autor')
    const total = Number(
      (await page.locator('#busqueda [role="status"] b').first().textContent())!.replace(/\D/g, ''),
    )
    expect(total).toBeGreaterThan(50)
    const primera = (await resultados(page).first().locator('td').nth(8).textContent())!.trim()
    await page.getByRole('button', { name: 'Exportar Excel' }).click()
    const panel = page.getByRole('region', { name: 'Exportar a Excel' })
    await expect(
      panel.getByText(/de la búsqueda, con sus filtros y en el orden de la tabla/),
    ).toBeVisible()
    await expect(panel.getByRole('checkbox', { name: /Incluir miniaturas/ })).toBeChecked()
    await expect(panel.getByText(/pueden aumentar el tiempo de generación y el peso/)).toBeVisible()
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: /^Descargar/ }).click(),
    ])
    expect(descarga.suggestedFilename()).toMatch(/^inbal-busqueda-\d{4}-\d{2}-\d{2}\.xlsx$/)
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(await readFile(await descarga.path()))
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.getCell('A1').value).toBe('Imagen')
    // Todas las páginas, una fila por obra, en el orden de la tabla.
    expect(hoja.rowCount).toBe(total + 1)
    expect(hoja.getCell('J2').value).toBe(primera)
    const imagenes = hoja.getImages()
    expect(imagenes.length).toBeGreaterThan(0)
    // Cada imagen en la columna Imagen de una fila con obra, una por fila.
    const filas = imagenes.map((i) => (i.range.tl as unknown as { nativeRow: number }).nativeRow)
    expect(new Set(filas).size).toBe(filas.length)
    for (const f of filas) expect(hoja.getRow(f + 1).getCell(1).value).toBeNull()
    await expect(
      panel.getByText(new RegExp(`Listo: ${total.toLocaleString('es-MX')} obras`)),
    ).toBeVisible()
  })

  test('exporta solo las seleccionadas, sin miniaturas', async ({ page }) => {
    await page.goto('/investigacion?todas=1')
    await resultados(page).nth(0).getByRole('checkbox').check()
    await resultados(page).nth(3).getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Exportar Excel (2)' }).click()
    const panel = page.getByRole('region', { name: 'Exportar a Excel' })
    await panel.getByRole('checkbox', { name: /Incluir miniaturas/ }).uncheck()
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: 'Descargar 2 obras' }).click(),
    ])
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(await readFile(await descarga.path()))
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.getCell('A1').value).toBe('Título')
    expect(hoja.rowCount).toBe(3)
    expect(hoja.getImages()).toHaveLength(0)
  })

  test('la exportación solo lleva obras publicadas, datos e imágenes públicos', async ({
    request,
  }) => {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'media',
      where: { 'sizes.miniatura.filename': { exists: true } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const base = {
      autor: 'Prueba',
      museo: 'MAM',
      fechaTexto: 'ca. 1920-1925',
      tecnica: 'Óleo',
      disciplina: 'Pintura',
    }
    const crear = (sigropam: string, titulo: string, publicada: boolean, derechos = 'autorizada') =>
      payload.create({
        collection: 'obras',
        data: {
          ...base,
          sigropam,
          titulo,
          publicada,
          derechos,
          imagen: docs[0]?.id,
          localizacion: 'Bodega interna',
          observaciones: 'Nota interna',
        } as never,
        overrideAccess: true,
      })
    await crear('999101', 'Xlsprueba visible', true)
    await crear('999102', 'Xlsprueba oculta', false)
    await crear('999103', 'Xlsprueba restringida', true, 'restringida')
    try {
      const r = await request.get('/investigacion/exportar?q=xlsprueba&lote=0&miniaturas=1')
      expect(r.status()).toBe(200)
      const lote = await r.json()
      expect(lote.obras.map((o: { titulo: string }) => o.titulo)).toEqual([
        'Xlsprueba restringida',
        'Xlsprueba visible',
      ])
      expect(lote.obras[1]).toMatchObject({ fecha: 'ca. 1920-1925', sigropam: '999101' })
      // La restringida se exporta sin su imagen.
      expect(lote.miniaturas.map((m: { estado: string }) => m.estado)).toEqual(['sin', 'ok'])
      expect(JSON.stringify(lote)).not.toMatch(/interna|Xlsprueba oculta/)
      const sel = await (await request.get('/investigacion/exportar?sel=999102,999101')).json()
      expect(sel.obras.map((o: { sigropam: string }) => o.sigropam)).toEqual(['999101'])
      expect((await request.get('/investigacion/exportar?q=xlsprueba')).status()).toBe(400)
    } finally {
      await payload.delete({
        collection: 'obras',
        where: { sigropam: { in: ['999101', '999102', '999103'] } },
        overrideAccess: true,
        trash: true,
      })
    }
  })

  // INBAL-324: el rango de años invertido se avisa junto a los campos y no se busca.
  test.describe('rango de años', () => {
    const MENSAJE = 'El año inicial no puede ser mayor que el año final.'
    const desde = (page: import('@playwright/test').Page) =>
      page.getByRole('spinbutton', { name: 'Año desde' })
    const hasta = (page: import('@playwright/test').Page) =>
      page.getByRole('spinbutton', { name: 'Año hasta' })
    const botonBuscar = (page: import('@playwright/test').Page) =>
      page.locator('#busqueda').getByRole('button', { name: 'Buscar', exact: true })

    test('2000 a 1900 muestra el error, conserva los valores y no busca', async ({ page }) => {
      await page.goto('/investigacion')
      await desde(page).fill('2000')
      await hasta(page).fill('1900')
      await botonBuscar(page).click()
      const error = page.getByText(MENSAJE)
      await expect(error).toBeVisible()
      // Se anuncia y queda ligado a los dos campos, que se marcan como inválidos.
      await expect(error).toHaveAttribute('aria-live', 'polite')
      const id = await error.getAttribute('id')
      for (const campo of [desde(page), hasta(page)]) {
        await expect(campo).toHaveAttribute('aria-invalid', 'true')
        await expect(campo).toHaveAttribute('aria-describedby', id!)
      }
      await expect(desde(page)).toBeFocused()
      await expect(desde(page)).toHaveValue('2000')
      await expect(hasta(page)).toHaveValue('1900')
      // No se presenta como una búsqueda válida sin coincidencias.
      await expect(page).not.toHaveURL(/min=/)
      await expect(page.getByText(/Sin resultados/)).toHaveCount(0)
      await expect(page.locator('#busqueda tbody')).toHaveCount(0)
    })

    test('con el teclado: Enter en el campo también valida', async ({ page }) => {
      await page.goto('/investigacion')
      await desde(page).fill('2000')
      await hasta(page).fill('1900')
      await hasta(page).press('Enter')
      await expect(page.getByText(MENSAJE)).toBeVisible()
      await expect(desde(page)).toBeFocused()
    })

    test('corregir el rango quita el error y permite buscar 1900 a 2000', async ({ page }) => {
      await page.goto('/investigacion')
      await desde(page).fill('2000')
      await hasta(page).fill('1900')
      await botonBuscar(page).click()
      await expect(page.getByText(MENSAJE)).toBeVisible()
      await desde(page).fill('1900')
      await hasta(page).fill('2000')
      await expect(page.getByText(MENSAJE)).toHaveCount(0)
      await expect(desde(page)).not.toHaveAttribute('aria-invalid', 'true')
      await botonBuscar(page).click()
      await expect(page).toHaveURL(/min=1900&max=2000/)
      await expect(page.locator('#busqueda [role="status"]').first()).toContainText('resultados')
    })

    test('el mismo año en ambos campos es válido', async ({ page }) => {
      await page.goto('/investigacion')
      await desde(page).fill('1950')
      await hasta(page).fill('1950')
      await botonBuscar(page).click()
      await expect(page).toHaveURL(/min=1950&max=1950/)
      await expect(page.getByText(MENSAJE)).toHaveCount(0)
      await expect(page.locator('#busqueda [role="status"]').first()).toContainText('resultados')
    })

    test('un solo extremo sigue funcionando', async ({ page }) => {
      await page.goto('/investigacion')
      await desde(page).fill('1900')
      await botonBuscar(page).click()
      await expect(page).toHaveURL(/min=1900/)
      await expect(page).not.toHaveURL(/max=/)
      await expect(page.getByText(MENSAJE)).toHaveCount(0)
      await expect(resultados(page).first()).toBeVisible()
    })

    test('Limpiar quita el rango y su error', async ({ page }) => {
      await page.goto('/investigacion')
      await desde(page).fill('2000')
      await hasta(page).fill('1900')
      await botonBuscar(page).click()
      await expect(page.getByText(MENSAJE)).toBeVisible()
      await page.locator('#busqueda').getByRole('button', { name: 'Limpiar' }).click()
      await expect(page.getByText(MENSAJE)).toHaveCount(0)
      await expect(desde(page)).toHaveValue('')
      await expect(hasta(page)).toHaveValue('')
      await expect(desde(page)).not.toHaveAttribute('aria-invalid', 'true')
    })

    test('una URL con el rango invertido muestra el error y no Sin resultados', async ({
      page,
    }) => {
      await page.goto('/investigacion?min=2000&max=1900')
      await expect(page.getByText(MENSAJE)).toBeVisible()
      await expect(desde(page)).toHaveValue('2000')
      await expect(hasta(page)).toHaveValue('1900')
      await expect(desde(page)).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByText(/Sin resultados/)).toHaveCount(0)
      await expect(page.locator('#busqueda tbody')).toHaveCount(0)
    })
  })

  test('el índice de autores filtra la búsqueda', async ({ page }) => {
    await page.goto('/investigacion')
    const letra = page.locator('#autores').getByRole('button', { disabled: false }).first()
    await letra.click()
    await expect(page).toHaveURL(/letra=/)
    const autor = page.locator('#autores').getByRole('button').filter({ hasNotText: /^.$/ }).first()
    const nombre = (await autor.textContent())!.trim()
    await autor.click()
    await expect(page).toHaveURL(/autor=/)
    await expect(resultados(page).first().locator('td').nth(2)).toHaveText(nombre)
  })
})
