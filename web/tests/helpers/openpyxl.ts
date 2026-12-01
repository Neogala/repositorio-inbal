import JSZip from 'jszip'

// La misma plantilla guardada como lo hace openpyxl: las notas en xl/comments/ con ruta
// absoluta, y exceljs no lo abre. Así llegó el archivo de María Izquierdo que no abría (INBAL-294). La hoja
// debe tener al menos una nota.
export async function comoOpenpyxl(datos: ArrayBuffer | Buffer) {
  const zip = await JSZip.loadAsync(datos)
  const notas = await zip.file('xl/comments1.xml')!.async('string')
  zip.remove('xl/comments1.xml')
  zip.file('xl/comments/comment1.xml', notas)
  const ruta = 'xl/worksheets/_rels/sheet1.xml.rels'
  const rels = await zip.file(ruta)!.async('string')
  zip.file(
    ruta,
    rels
      .replace(/Target="[^"]*comments1\.xml"/, 'Target="/xl/comments/comment1.xml"')
      .replace(/Target="[^"]*vmlDrawing1\.vml"/, 'Target="/xl/drawings/commentsDrawing1.vml"'),
  )
  return zip.generateAsync({ type: 'arraybuffer' })
}
