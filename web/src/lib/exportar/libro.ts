// Libro de Excel de una exportación de obras (INBAL-327 en el panel, INBAL-328 en
// Investigación). Funciones puras sobre exceljs: el navegador arma cada archivo con las
// filas que le manda el servidor, así ninguna función de Vercel sostiene en memoria un
// libro de miles de obras ni una respuesta de más de 4.5 MB. Recibe cómo crear el libro
// porque el navegador carga exceljs bajo demanda.
import type ExcelJS from 'exceljs'

import { pareceFormula } from '../filtros-investigacion'

export type Valor = string | number | null | undefined

export type ColumnaLibro = {
  clave: string
  encabezado: string
  // Ancho en caracteres de Excel.
  ancho?: number
  // Columna solo de consulta: la carga de Excel no la lee.
  consulta?: boolean
  // Texto largo con saltos de línea: se ajusta a la celda.
  largo?: boolean
  // Número que Excel puede sumar u ordenar; lo demás se guarda como texto.
  numero?: boolean
  nota?: string
}

// Miniatura ya reducida (JPEG en base64) de la imagen principal de una obra.
export type Miniatura =
  | { estado: 'ok'; base64: string; ancho: number; alto: number }
  | { estado: 'sin' }
  | { estado: 'fallo' }

export type HojaLibro = {
  nombre: string
  columnas: ColumnaLibro[]
  filas: Record<string, Valor>[]
  // Columna de miniaturas al inicio de la hoja, una por fila y en el mismo orden.
  miniaturas?: { encabezado: string; nota?: string; lista: (Miniatura | null | undefined)[] }
}

export const LADO_MINIATURA = 150
export const SIN_IMAGEN = 'Sin imagen'
export const IMAGEN_NO_DISPONIBLE = 'Imagen no disponible'
// Límite de caracteres de una celda de Excel.
export const MAX_CELDA_EXCEL = 32_767

const VERDE = 'FF1E5B4F'
const GRIS = 'FFE6E2D6'
const TINTA = 'FF3A3A36'
// Margen alrededor de la miniatura dentro de su celda, en píxeles.
const MARGEN = 4
// 1 píxel = 9525 EMU (unidad de los dibujos de Office).
const EMU = 9525
// Ancho de la columna de miniaturas: 150 px de imagen + márgenes (~7 px por carácter).
const ANCHO_MINIATURA = 23

// Caracteres de control que XML no admite: un título con uno de ellos dejaría el archivo
// sin abrir. Se conservan tabulador y saltos de línea.
const NO_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g

export function textoCelda(v: Valor): string | number | null {
  if (v == null) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v).replace(NO_XML, '')
  if (!s) return null
  return s.length > MAX_CELDA_EXCEL ? s.slice(0, MAX_CELDA_EXCEL) : s
}

function cabeza(hoja: ExcelJS.Worksheet, columnas: (ColumnaLibro & { imagen?: boolean })[]) {
  hoja.columns = columnas.map((c) => ({
    key: c.clave,
    width: c.imagen
      ? ANCHO_MINIATURA
      : (c.ancho ?? Math.min(40, Math.max(14, c.encabezado.length + 4))),
  }))
  const fila = hoja.getRow(1)
  columnas.forEach((c, i) => {
    const celda = fila.getCell(i + 1)
    celda.value = c.encabezado
    celda.font = { bold: true, color: { argb: c.consulta ? TINTA : 'FFFFFFFF' } }
    celda.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: c.consulta ? GRIS : VERDE },
    }
    celda.alignment = { vertical: 'middle', wrapText: true }
    const nota = c.consulta
      ? `Solo consulta: la carga de Excel no lee esta columna. ${c.nota ?? ''}`
      : c.nota
    if (nota) celda.note = nota.trim()
  })
  fila.height = 30
  hoja.views = [{ state: 'frozen', ySplit: 1 }]
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } }
}

function llenarHoja(libro: ExcelJS.Workbook, h: HojaLibro) {
  const hoja = libro.addWorksheet(h.nombre)
  const conImagen = Boolean(h.miniaturas)
  const columnas: (ColumnaLibro & { imagen?: boolean })[] = [
    ...(h.miniaturas
      ? [
          {
            clave: '__miniatura',
            encabezado: h.miniaturas.encabezado,
            nota: h.miniaturas.nota,
            consulta: true,
            imagen: true,
          },
        ]
      : []),
    ...h.columnas,
  ]
  cabeza(hoja, columnas)
  // Texto: que Excel no convierta "067575" en 67575 ni "1/2" en fecha al editar la celda.
  columnas.forEach((c, i) => {
    if (!c.numero) hoja.getColumn(i + 1).numFmt = '@'
  })

  h.filas.forEach((datos, i) => {
    const fila = hoja.getRow(i + 2)
    columnas.forEach((c, j) => {
      if (c.imagen) return
      const v = textoCelda(datos[c.clave])
      if (v == null) return
      const celda = fila.getCell(j + 1)
      // Una cadena siempre se escribe como texto (nunca como fórmula). Si parece fórmula,
      // además se fija el formato de texto en la celda para que tampoco lo sea al editarla.
      celda.value = v
      if (typeof v === 'string' && pareceFormula(v)) celda.numFmt = '@'
      if (c.largo) celda.alignment = { wrapText: true, vertical: 'top' }
    })

    if (!conImagen) return
    const m = h.miniaturas!.lista[i]
    const celda = fila.getCell(1)
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    if (m?.estado === 'ok') {
      const ancho = Math.min(LADO_MINIATURA, Math.max(1, Math.round(m.ancho)))
      const alto = Math.min(LADO_MINIATURA, Math.max(1, Math.round(m.alto)))
      const id = libro.addImage({ base64: m.base64, extension: 'jpeg' })
      // Anclada de esquina a esquina dentro de su celda y "se mueve y cambia de tamaño con
      // las celdas": al ordenar o filtrar sigue a la fila de su obra.
      hoja.addImage(id, {
        tl: {
          nativeCol: 0,
          nativeColOff: MARGEN * EMU,
          nativeRow: i + 1,
          nativeRowOff: MARGEN * EMU,
        },
        br: {
          nativeCol: 0,
          nativeColOff: (MARGEN + ancho) * EMU,
          nativeRow: i + 1,
          nativeRowOff: (MARGEN + alto) * EMU,
        },
        editAs: 'twoCell',
      } as never)
      // Alto de la fila en puntos (0.75 por píxel), con el margen arriba y abajo.
      fila.height = Math.max(15, (alto + MARGEN * 2) * 0.75)
    } else {
      celda.value = m?.estado === 'fallo' ? IMAGEN_NO_DISPONIBLE : SIN_IMAGEN
    }
  })
  return hoja
}

export async function armarLibro(
  nuevoLibro: () => ExcelJS.Workbook,
  hojas: HojaLibro[],
  autor = 'Colección digital INBAL',
): Promise<ArrayBuffer> {
  const libro = nuevoLibro()
  libro.creator = autor
  libro.created = new Date()
  for (const h of hojas) llenarHoja(libro, h)
  return (await libro.xlsx.writeBuffer()) as ArrayBuffer
}

// Hoja de notas al final del libro (qué es cada cosa, alcance, incidencias).
export function hojaNotas(lineas: [string, Valor][]): HojaLibro {
  return {
    nombre: 'Acerca de',
    columnas: [
      { clave: 'dato', encabezado: 'Dato', ancho: 34 },
      { clave: 'valor', encabezado: 'Valor', ancho: 100, largo: true },
    ],
    filas: lineas.map(([dato, valor]) => ({ dato, valor })),
  }
}
