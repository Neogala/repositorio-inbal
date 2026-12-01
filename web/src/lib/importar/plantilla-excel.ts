// Plantilla descargable de la carga de obras (INBAL-294): hoja Obras con los encabezados,
// instrucciones de cada columna y los valores admitidos de cada catálogo. Se arma al pedirla,
// así siempre trae los catálogos vigentes y solo los acervos de quien la descarga.
import ExcelJS from 'exceljs'
import type { PayloadRequest } from 'payload'

import { editaAcervo } from '../../access/roles'
import { CATALOGOS, SLUGS_CATALOGO } from '../catalogos'
import { MUSEOS } from '../museos'
import { COLUMNAS_CARGA, MAX_FILAS_CARGA } from './plantilla-obras'

const VERDE = 'FF1E5B4F'
const ARENA = 'FFDBD3B6'

function cabeza(hoja: ExcelJS.Worksheet, valores: string[], anchos: number[]) {
  hoja.addRow(valores)
  hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } }
  hoja.columns.forEach((c, i) => (c.width = anchos[i] ?? 20))
  hoja.views = [{ state: 'frozen', ySplit: 1 }]
}

export async function generarPlantilla(req: PayloadRequest): Promise<ArrayBuffer> {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Colección digital INBAL'

  // La primera hoja es la que se lee al cargar.
  const obras = libro.addWorksheet('Obras')
  cabeza(
    obras,
    COLUMNAS_CARGA.map((c) => c.encabezado),
    COLUMNAS_CARGA.map((c) => Math.max(16, c.encabezado.length + 4)),
  )
  COLUMNAS_CARGA.forEach((c, i) => {
    const celda = obras.getRow(1).getCell(i + 1)
    if (!c.obligatoria) {
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARENA } }
      celda.font = { bold: true, color: { argb: VERDE } }
    }
    celda.note = `${c.obligatoria ? 'Obligatoria. ' : 'Opcional. '}${c.formato}`
  })
  // Texto: que Excel no convierta "1940" en número ni "1/2" en fecha.
  obras.columns.forEach((c) => (c.numFmt = '@'))

  const instrucciones = libro.addWorksheet('Instrucciones')
  cabeza(instrucciones, ['Columna', 'Obligatoria', 'Formato', 'Ejemplo'], [24, 12, 90, 24])
  for (const c of COLUMNAS_CARGA)
    instrucciones.addRow([c.encabezado, c.obligatoria ? 'Sí' : 'No', c.formato, c.ejemplo])
  instrucciones.addRow([])
  for (const linea of [
    'Llena la hoja Obras desde la fila 2; una obra por fila. Las columnas verdes son obligatorias.',
    'El No. SIGROPAM identifica la obra: si ya existe se actualiza, si no se crea. Cargar el mismo archivo otra vez no duplica obras.',
    'El No. de Pago en Especie es aparte del No. SIGROPAM: va en su propia columna, como texto (PE-00125), y no se repite entre obras.',
    'Una obra de Pago en Especie sin No. SIGROPAM lleva vacía la celda del No. SIGROPAM y su No. de Pago en Especie; ese número la identifica al volver a cargar el archivo. Sin ninguno de los dos, la fila no se carga.',
    'Una celda vacía no borra el dato de una obra que ya existe; para borrarlo, hazlo en su ficha.',
    'Las obras nuevas entran ocultas. Si eres editor o responsable de acervo, los cambios a una obra publicada pasan a revisión del responsable de su acervo.',
    'Antes de guardar verás una vista previa con lo que se crea, lo que cambia y los errores por fila y columna.',
    `Máximo ${MAX_FILAS_CARGA.toLocaleString('es-MX')} filas por archivo.`,
  ])
    instrucciones.addRow([linea]).getCell(1).alignment = { wrapText: false }
  instrucciones.getColumn(3).alignment = { wrapText: true, vertical: 'top' }

  const acervos = libro.addWorksheet('Acervos')
  cabeza(acervos, ['Clave', 'Nombre'], [14, 60])
  for (const m of MUSEOS) if (editaAcervo(req.user, m.value)) acervos.addRow([m.value, m.label])

  for (const slug of SLUGS_CATALOGO) {
    const hoja = libro.addWorksheet(CATALOGOS[slug].plural)
    cabeza(hoja, ['Nombre', 'Clave'], [60, 16])
    const { rows } = await req.payload.db.pool.query(
      `SELECT nombre, clave FROM "${slug}" WHERE activo IS NOT FALSE ORDER BY ${slug === 'periodos' ? 'orden NULLS LAST,' : ''} nombre`,
    )
    for (const r of rows as { nombre: string; clave: string }[]) hoja.addRow([r.nombre, r.clave])
  }

  return (await libro.xlsx.writeBuffer()) as ArrayBuffer
}
