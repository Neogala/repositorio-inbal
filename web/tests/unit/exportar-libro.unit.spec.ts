import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  IMAGEN_NO_DISPONIBLE,
  MAX_CELDA_EXCEL,
  SIN_IMAGEN,
  armarLibro,
  hojaNotas,
  textoCelda,
  type HojaLibro,
  type Miniatura,
} from '@/lib/exportar/libro'

// Libro de las exportaciones a Excel (INBAL-327 y 328): se abre el .xlsx generado y se
// revisa lo que verá quien lo abra en Excel.
const nuevo = () => new ExcelJS.Workbook()

async function jpeg(ancho: number, alto: number) {
  const datos = await sharp({
    create: { width: ancho, height: alto, channels: 3, background: '#1e5b4f' },
  })
    .jpeg()
    .toBuffer()
  return { estado: 'ok' as const, base64: datos.toString('base64'), ancho, alto }
}

async function abrir(datos: ArrayBuffer) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(datos)
  return libro
}

const hoja = (filas: HojaLibro['filas'], miniaturas?: (Miniatura | null)[]): HojaLibro => ({
  nombre: 'Obras',
  columnas: [
    { clave: 'id', encabezado: 'ID del registro', consulta: true, nota: 'Interno.' },
    { clave: 'sigropam', encabezado: 'No. SIGROPAM' },
    { clave: 'titulo', encabezado: 'Título', largo: true },
    { clave: 'anio', encabezado: 'Año', numero: true },
  ],
  filas,
  ...(miniaturas ? { miniaturas: { encabezado: 'Imagen', lista: miniaturas } } : {}),
})

describe('textoCelda', () => {
  it('deja vacío lo vacío, nunca cero ni "sin dato"', () => {
    expect(textoCelda(null)).toBeNull()
    expect(textoCelda(undefined)).toBeNull()
    expect(textoCelda('')).toBeNull()
    expect(textoCelda(Number.NaN)).toBeNull()
    expect(textoCelda(0)).toBe(0)
  })

  it('quita caracteres que romperían el archivo y conserva acentos y saltos de línea', () => {
    expect(textoCelda('Año\u0000 ñandú\nsegunda\tlínea\u0007')).toBe('Año ñandú\nsegunda\tlínea')
    expect(textoCelda('\u0001')).toBeNull()
  })

  it('recorta a lo que cabe en una celda de Excel', () => {
    expect((textoCelda('x'.repeat(MAX_CELDA_EXCEL + 10)) as string).length).toBe(MAX_CELDA_EXCEL)
  })
})

describe('armarLibro', () => {
  it('una fila por obra con encabezados, textos, ceros iniciales y celdas vacías', async () => {
    const libro = await abrir(
      await armarLibro(nuevo, [
        hoja([
          { id: '7', sigropam: '067575', titulo: 'Paisaje con volcán\nsegunda línea', anio: 1940 },
          { id: '8', sigropam: '13061', titulo: 'ca. 1930 — «siglo XIX»', anio: null },
        ]),
      ]),
    )
    const h = libro.getWorksheet('Obras')!
    expect((h.getRow(1).values as unknown[]).slice(1)).toEqual([
      'ID del registro',
      'No. SIGROPAM',
      'Título',
      'Año',
    ])
    expect(h.rowCount).toBe(3)
    // Los identificadores como texto: el cero inicial se conserva.
    expect(h.getCell('B2').value).toBe('067575')
    expect(h.getCell('A2').value).toBe('7')
    expect(h.getColumn(2).numFmt).toBe('@')
    // El año es número; vacío queda vacío, no 0.
    expect(h.getCell('D2').value).toBe(1940)
    expect(h.getColumn(4).numFmt).toBeUndefined()
    expect(h.getCell('D3').value).toBeNull()
    expect(h.getCell('C2').value).toBe('Paisaje con volcán\nsegunda línea')
    expect(h.getCell('C2').alignment?.wrapText).toBe(true)
    expect(h.getCell('C3').value).toBe('ca. 1930 — «siglo XIX»')
    // Encabezado fijo con filtro; la columna de consulta lleva nota y otro color.
    expect(h.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(h.autoFilter).toBeTruthy()
    expect(String(h.getCell('A1').note)).toMatch(/^Solo consulta: .*Interno\.$/)
    expect((h.getCell('A1').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFE6E2D6')
    expect((h.getCell('B1').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FF1E5B4F')
  })

  it('lo que parece fórmula se guarda como texto y nunca como fórmula', async () => {
    const peligrosos = ['=1+1', '+52 55', '-3', '@SUMA(A1)', '=HYPERLINK("http://x","y")']
    const datos = await armarLibro(nuevo, [
      hoja(peligrosos.map((t, i) => ({ id: String(i), sigropam: '1', titulo: t }))),
    ])
    const h = (await abrir(datos)).getWorksheet('Obras')!
    peligrosos.forEach((t, i) => {
      const celda = h.getCell(`C${i + 2}`)
      expect(celda.value).toBe(t)
      expect(celda.type).toBe(ExcelJS.ValueType.String)
      expect(celda.numFmt).toBe('@')
    })
    // En el XML de la hoja no hay ninguna fórmula.
    const zip = await JSZip.loadAsync(datos)
    const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string')
    expect(xml).not.toMatch(/<f[ >]/)
  })

  it('incrusta cada miniatura anclada a la celda de su fila y ajusta alto y ancho', async () => {
    const vertical = await jpeg(100, 150)
    const horizontal = await jpeg(150, 75)
    const datos = await armarLibro(nuevo, [
      hoja(
        [
          { id: '1', sigropam: '1', titulo: 'Vertical' },
          { id: '2', sigropam: '2', titulo: 'Sin imagen' },
          { id: '3', sigropam: '3', titulo: 'Horizontal' },
          { id: '4', sigropam: '4', titulo: 'Rota' },
        ],
        [vertical, { estado: 'sin' }, horizontal, { estado: 'fallo' }],
      ),
    ])
    const h = (await abrir(datos)).getWorksheet('Obras')!
    expect(h.getCell('A1').value).toBe('Imagen')
    expect(h.getColumn(1).width).toBe(23)
    expect(h.getCell('B2').value).toBe('1')
    expect(h.getCell('A3').value).toBe(SIN_IMAGEN)
    expect(h.getCell('A5').value).toBe(IMAGEN_NO_DISPONIBLE)
    const imagenes = h.getImages()
    expect(imagenes).toHaveLength(2)
    const [a, b] = imagenes.map((i) => i.range as unknown as Record<string, Record<string, number>>)
    // De esquina a esquina dentro de la celda A de su fila (fila 2 = índice 1).
    expect(a.tl).toMatchObject({ nativeCol: 0, nativeRow: 1 })
    expect(a.br).toMatchObject({ nativeCol: 0, nativeRow: 1 })
    expect(b.tl).toMatchObject({ nativeCol: 0, nativeRow: 3 })
    // Proporción conservada: 100 × 150 y 150 × 75 píxeles (9525 EMU por píxel).
    expect((a.br.nativeColOff - a.tl.nativeColOff) / 9525).toBe(100)
    expect((a.br.nativeRowOff - a.tl.nativeRowOff) / 9525).toBe(150)
    expect((b.br.nativeColOff - b.tl.nativeColOff) / 9525).toBe(150)
    expect((b.br.nativeRowOff - b.tl.nativeRowOff) / 9525).toBe(75)
    // La fila crece lo justo para la imagen; la de "Sin imagen", no.
    expect(h.getRow(2).height).toBe((150 + 8) * 0.75)
    expect(h.getRow(4).height).toBe((75 + 8) * 0.75)
    expect(h.getRow(3).height).toBeFalsy()
    // Se mueven y cambian de tamaño con las celdas: siguen a su obra al ordenar.
    const zip = await JSZip.loadAsync(datos)
    const dibujo = await zip.file('xl/drawings/drawing1.xml')!.async('string')
    expect(dibujo.match(/<xdr:twoCellAnchor editAs="twoCell">/g)).toHaveLength(2)
    expect(Object.keys(zip.files).filter((f) => /^xl\/media\/.+/.test(f))).toHaveLength(2)
  })

  it('una miniatura más grande de lo debido no rebasa 150 px', async () => {
    const grande = await jpeg(150, 150)
    const h = (
      await abrir(
        await armarLibro(nuevo, [hoja([{ id: '1' }], [{ ...grande, ancho: 900, alto: 0 }])]),
      )
    ).getWorksheet('Obras')!
    const r = h.getImages()[0].range as unknown as Record<string, Record<string, number>>
    expect((r.br.nativeColOff - r.tl.nativeColOff) / 9525).toBe(150)
    expect((r.br.nativeRowOff - r.tl.nativeRowOff) / 9525).toBe(1)
  })

  it('varias hojas en orden y una hoja de notas', async () => {
    const libro = await abrir(
      await armarLibro(
        nuevo,
        [
          hoja([{ id: '1' }]),
          hojaNotas([
            ['Alcance', 'Resultados filtrados'],
            ['Total', 245],
          ]),
        ],
        'Prueba',
      ),
    )
    expect(libro.worksheets.map((w) => w.name)).toEqual(['Obras', 'Acerca de'])
    expect(libro.creator).toBe('Prueba')
    const notas = libro.getWorksheet('Acerca de')!
    expect(notas.getCell('A2').value).toBe('Alcance')
    expect(notas.getCell('B3').value).toBe(245)
  })
})
