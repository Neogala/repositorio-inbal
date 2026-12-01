import ExcelJS from 'exceljs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { armarLibro } from '@/lib/exportar/libro'
import {
  COLUMNAS_IMAGENES,
  columnasObras,
  estadoEditorial,
  filaObra,
  filasImagenes,
  hojasPanel,
  nombreAcervo,
  type ObraExport,
} from '@/lib/exportar/obras'
import { cargarLibro } from '@/lib/importar/leer-libro'
import {
  COLUMNAS_CARGA,
  filaComoObjeto,
  filaDeEncabezados,
  mapearEncabezados,
  valorCelda,
} from '@/lib/importar/plantilla-obras'

// Fichas de obra del panel a Excel (INBAL-327): columnas de la plantilla de carga más las de
// consulta, y un archivo que la carga de Excel puede leer sin tocarlo.
const obra: ObraExport = {
  id: 42,
  sigropam: '067575',
  pagoEspecie: 'PE-00012',
  titulo: '=Paisaje, con "comillas"',
  autor: 'Texto viejo',
  autorCat: { id: 3, nombre: 'Izquierdo, María', clave: 'AUT-00003', activo: true },
  tecnicaCat: { id: 9, nombre: 'Óleo/tela', clave: 'TEC-00009', activo: false },
  tecnica: 'Óleo/tela',
  disciplinaCat: 7,
  disciplina: 'Pintura',
  periodoCat: null,
  periodo: 'Siglo XIX',
  fechaTexto: 'ca. 1930',
  anioInicio: 1930,
  anioFin: 1930,
  museo: 'MAM',
  dimensiones: '39.5 × 48 cm',
  autorVida: '1902 – 1955',
  descripcion: 'Primera línea\nsegunda línea',
  fondo: '',
  localizacion: 'Bodega 3',
  observaciones: null,
  publicada: true,
  revision: null,
  derechos: 'por-confirmar',
  video: null,
  imagen: {
    id: 100,
    filename: 'a.jpg',
    url: '/api/media/file/a.jpg',
    alt: 'Paisaje',
    width: 800,
    height: 600,
    mimeType: 'image/jpeg',
  },
  galeria: [{ id: 101, filename: 'b.jpg', url: '/api/media/file/b.jpg', privada: true }, 102],
  createdAt: '2026-11-03T18:05:00.000Z',
  updatedAt: '2026-11-12T23:59:00.000Z',
}

describe('estadoEditorial', () => {
  it('nombra el estado según publicación y revisión', () => {
    expect(estadoEditorial({ publicada: true })).toBe('Publicada')
    expect(estadoEditorial({ publicada: false })).toBe('Oculta (borrador)')
    expect(estadoEditorial({ revision: 'enviada' })).toBe('En revisión')
    expect(estadoEditorial({ publicada: true, revision: 'enviada' })).toBe(
      'Publicada, con cambios en revisión',
    )
    expect(estadoEditorial({ revision: 'rechazada' })).toBe('Devuelta con observaciones')
    expect(estadoEditorial({ revision: 'aprobada' })).toBe('Aprobada sin publicar')
    expect(estadoEditorial({ publicada: true, revision: 'aprobada' })).toBe('Publicada')
  })
})

describe('columnasObras', () => {
  it('trae todas las columnas de la plantilla de carga, en su orden y sin marcar de consulta', () => {
    const columnas = columnasObras()
    const deCarga = columnas.filter((c) => !c.consulta)
    expect(deCarga.map((c) => c.encabezado)).toEqual(COLUMNAS_CARGA.map((c) => c.encabezado))
    // Las de consulta no chocan con ningún encabezado ni alias de la carga.
    const { ignoradas, repetidas } = mapearEncabezados(columnas.map((c) => c.encabezado))
    expect(repetidas).toEqual([])
    expect(ignoradas).toEqual(columnas.filter((c) => c.consulta).map((c) => c.encabezado))
    expect(columnas[0]).toMatchObject({ clave: 'id', encabezado: 'ID del registro' })
  })
})

describe('filaObra', () => {
  it('nombres legibles, claves aparte, inactivos, estado y fechas', () => {
    const f = filaObra(obra)
    expect(f).toMatchObject({
      id: '42',
      sigropam: '067575',
      // Un campo nuevo de la plantilla (INBAL-330) sale solo, con su cero inicial.
      pagoEspecie: 'PE-00012',
      titulo: '=Paisaje, con "comillas"',
      // El nombre del término ligado manda sobre la copia de texto.
      autor: 'Izquierdo, María',
      tecnica: 'Óleo/tela',
      // Sin término cargado (solo su id) o sin ligar: la copia de texto.
      disciplina: 'Pintura',
      periodo: 'Siglo XIX',
      fecha: 'ca. 1930',
      acervo: 'MAM',
      acervoNombre: nombreAcervo('MAM'),
      medida: null,
      dimensiones: '39.5 × 48 cm',
      descripcion: 'Primera línea\nsegunda línea',
      fondo: '',
      localizacion: 'Bodega 3',
      observaciones: null,
      clave_autores: 'AUT-00003',
      clave_tecnicas: 'TEC-00009',
      clave_disciplinas: null,
      inactivos: 'Técnica: Óleo/tela',
      estado: 'Publicada',
      publicada: 'Sí',
      derechos: 'Por confirmar',
      anioInicio: 1930,
      imagenes: 2,
      creada: '03/11/2026 12:05',
      modificada: '12/11/2026 17:59',
    })
  })

  it('una obra mínima no inventa datos', () => {
    const f = filaObra({ id: 1, derechos: 'otro', createdAt: 'no es fecha' })
    expect(f).toMatchObject({
      id: '1',
      sigropam: null,
      titulo: null,
      autor: null,
      inactivos: null,
      publicada: 'No',
      derechos: 'otro',
      imagenes: 0,
      creada: null,
      modificada: null,
    })
    expect(filaObra({ id: 2 }).derechos).toBeNull()
    expect(nombreAcervo('NUEVO')).toBe('NUEVO')
    expect(nombreAcervo(null)).toBeNull()
  })
})

describe('filasImagenes', () => {
  it('una fila por imagen, la principal primero, con liga sin tokens', () => {
    const filas = filasImagenes(obra, 'https://coleccion.example')
    expect(filas).toHaveLength(2)
    expect(filas[0]).toMatchObject({
      obra: '42',
      orden: 1,
      principal: 'Sí',
      url: 'https://coleccion.example/api/media/file/a.jpg',
      publica: 'Sí',
      media: '100',
    })
    expect(filas[1]).toMatchObject({ orden: 2, principal: 'No', publica: 'No', alt: null })
    // Sin imagen principal, ninguna se marca como principal.
    expect(filasImagenes({ ...obra, imagen: null }, 'https://x.example')[0].principal).toBe('No')
    expect(filasImagenes({ id: 3, galeria: [{ id: 5 }] }, 'https://x.example')[0].url).toBeNull()
    expect(COLUMNAS_IMAGENES.map((c) => c.clave)).toContain('url')
  })
})

describe('hojasPanel', () => {
  const miniatura = async () => {
    const datos = await sharp({
      create: { width: 120, height: 90, channels: 3, background: '#555' },
    })
      .jpeg()
      .toBuffer()
    return { estado: 'ok' as const, base64: datos.toString('base64'), ancho: 120, alto: 90 }
  }

  it('Obras, Imágenes, Incidencias y Acerca de; se vuelve a cargar sin tocarlo', async () => {
    const lotes = [
      {
        obras: [filaObra(obra)],
        imagenes: filasImagenes(obra, 'https://x.example'),
        miniaturas: [await miniatura()],
        incidencias: [],
      },
      {
        obras: [filaObra({ ...obra, id: 43, sigropam: '13061', titulo: 'Otra', imagen: null })],
        imagenes: [],
        miniaturas: [{ estado: 'fallo' as const }],
        incidencias: [{ sigropam: '13061', titulo: 'Otra', motivo: 'Imagen no disponible' }],
      },
    ]
    const datos = await armarLibro(
      () => new ExcelJS.Workbook(),
      hojasPanel(lotes, { miniaturas: true, notas: [['Alcance', 'Resultados filtrados']] }),
    )
    // Se abre igual que en la carga de Excel del panel.
    const libro = await cargarLibro(() => new ExcelJS.Workbook(), datos)
    expect(libro.worksheets.map((h) => h.name)).toEqual([
      'Obras',
      'Imágenes',
      'Incidencias',
      'Acerca de',
    ])
    const hoja = libro.worksheets[0]
    expect(hoja.getImages()).toHaveLength(1)
    const filas: unknown[][] = []
    hoja.eachRow({ includeEmpty: false }, (f) =>
      filas.push((f.values as ExcelJS.CellValue[]).slice(1).map((v) => valorCelda(v))),
    )
    expect(filaDeEncabezados(filas)).toBe(0)
    const mapeo = mapearEncabezados(filas[0])
    expect(mapeo.faltan).toEqual([])
    expect(mapeo.ignoradas).toContain('Miniatura')
    const leida = filaComoObjeto(filas[1], mapeo.indices)
    expect(leida).toMatchObject({
      sigropam: '067575',
      titulo: '=Paisaje, con "comillas"',
      autor: 'Izquierdo, María',
      fecha: 'ca. 1930',
      tecnica: 'Óleo/tela',
      acervo: 'MAM',
      descripcion: 'Primera línea\nsegunda línea',
    })
    expect(filaComoObjeto(filas[2], mapeo.indices)).toMatchObject({ sigropam: '13061' })
    expect(filas[2][0]).toBe('Imagen no disponible')
    const notas: unknown[] = []
    libro.getWorksheet('Acerca de')!.eachRow((f) => notas.push(f.getCell(1).value))
    expect(notas).toEqual(
      expect.arrayContaining(['Alcance', 'Fichas en este archivo', 'Incidencias']),
    )
  })

  it('sin miniaturas no hay columna de imagen ni imágenes, y sin incidencias no hay su hoja', async () => {
    const hojas = hojasPanel([{ obras: [filaObra(obra)] }], { miniaturas: false, notas: [] })
    expect(hojas.map((h) => h.nombre)).toEqual(['Obras', 'Imágenes', 'Acerca de'])
    expect(hojas[0].miniaturas).toBeUndefined()
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(await armarLibro(() => new ExcelJS.Workbook(), hojas))
    expect(libro.worksheets[0].getImages()).toHaveLength(0)
    expect(libro.worksheets[0].getCell('A1').value).toBe('ID del registro')
  })

  it('con miniaturas pedidas pero sin lista en un lote, esas filas quedan sin imagen', () => {
    const [obras] = hojasPanel([{ obras: [filaObra(obra)] }], { miniaturas: true, notas: [] })
    expect(obras.miniaturas?.lista).toEqual([null])
  })
})
