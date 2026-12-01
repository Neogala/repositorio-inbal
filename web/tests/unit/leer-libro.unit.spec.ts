import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

import { cargarLibro, quitarNotas } from '@/lib/importar/leer-libro'

import { comoOpenpyxl } from '../helpers/openpyxl'

const nuevo = () => new ExcelJS.Workbook()

// Una plantilla como la que se descarga del panel: encabezado con nota y una obra.
async function plantilla() {
  const libro = new ExcelJS.Workbook()
  const hoja = libro.addWorksheet('Obras')
  hoja.addRow(['No. SIGROPAM', 'Título'])
  hoja.addRow(['13062', 'Niñas durmiendo'])
  hoja.getCell('A1').note = 'Obligatoria. Solo números.'
  return (await libro.xlsx.writeBuffer()) as ArrayBuffer
}

describe('cargarLibro', () => {
  it('abre la plantilla del panel con sus notas', async () => {
    const libro = await cargarLibro(nuevo, await plantilla())
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.getCell('B2').value).toBe('Niñas durmiendo')
    expect(hoja.getCell('A1').note).toBeTruthy()
  })

  it('abre un archivo guardado con openpyxl, que exceljs solo no puede leer', async () => {
    const datos = await comoOpenpyxl(await plantilla())
    await expect(new ExcelJS.Workbook().xlsx.load(datos)).rejects.toThrow()

    const libro = await cargarLibro(nuevo, datos)
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.getCell('A2').value).toBe('13062')
    expect(hoja.getCell('B2').value).toBe('Niñas durmiendo')
    expect(libro.worksheets).toHaveLength(1)
  })

  it('un archivo que no es .xlsx sigue fallando con el error original', async () => {
    const csv = new TextEncoder().encode('No. SIGROPAM,Título\n13062,Niñas').buffer
    await expect(cargarLibro(nuevo, csv)).rejects.toThrow()
  })
})

describe('quitarNotas', () => {
  it('quita solo las relaciones de notas y deja las hojas', async () => {
    const zip = await JSZip.loadAsync(await quitarNotas(await comoOpenpyxl(await plantilla())))
    const rels = await zip.file('xl/worksheets/_rels/sheet1.xml.rels')!.async('string')
    expect(rels).not.toMatch(/comments|vmlDrawing/)
    expect(zip.file('xl/worksheets/sheet1.xml')).not.toBeNull()
  })
})
