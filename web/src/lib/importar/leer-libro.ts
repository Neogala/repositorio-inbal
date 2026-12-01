// Abre un .xlsx con exceljs aunque lo haya guardado otro programa. exceljs solo encuentra las
// notas de celda en xl/commentsN.xml con rutas relativas; openpyxl (scripts de Python y
// herramientas que llenan la plantilla) las guarda en xl/comments/comment1.xml con ruta
// absoluta, y exceljs truena al abrir el archivo. Las notas de la plantilla son ayuda para
// quien la llena: si el archivo no abre, se le quitan y se vuelve a intentar.
import type ExcelJS from 'exceljs'

type Datos = ArrayBuffer | Uint8Array

const RELACION_NOTAS = /<Relationship\b[^>]*relationships\/(?:comments|vmlDrawing)"[^>]*\/>/g

export async function quitarNotas(datos: Datos): Promise<ArrayBuffer> {
  // Bajo demanda: en el navegador solo se descarga si el archivo no abrió a la primera.
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(datos)
  for (const ruta of Object.keys(zip.files)) {
    if (!/^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(ruta)) continue
    const rels = await zip.file(ruta)!.async('string')
    zip.file(ruta, rels.replace(RELACION_NOTAS, ''))
  }
  return zip.generateAsync({ type: 'arraybuffer' })
}

// Recibe cómo crear un libro vacío porque el navegador carga exceljs bajo demanda.
export async function cargarLibro(
  nuevoLibro: () => ExcelJS.Workbook,
  datos: Datos,
): Promise<ExcelJS.Workbook> {
  const libro = nuevoLibro()
  try {
    return await libro.xlsx.load(datos as ArrayBuffer)
  } catch (e) {
    let limpio: ArrayBuffer
    try {
      limpio = await quitarNotas(datos)
    } catch {
      // Ni siquiera es un zip: no es un .xlsx (un .xls renombrado, un CSV...).
      throw e
    }
    return nuevoLibro().xlsx.load(limpio)
  }
}
