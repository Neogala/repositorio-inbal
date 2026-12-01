import { PDFDocument, StandardFonts } from 'pdf-lib'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { fichaPdf, renglones, textoSeguro } from '@/lib/ficha-pdf'

const datos = {
  titulo: 'Naturaleza muerta (con cepillo de dientes)',
  autor: 'Izquierdo, María',
  autorVida: '1902-1955',
  filas: [
    ['Fecha de la obra', 'S/F'],
    ['Técnica', 'Óleo sobre tela'],
    ['Dimensiones', '29.3 × 48.5 × 2.0 cm'],
    ['No. SIGROPAM', '13061'],
  ] as [string, string][],
  liga: 'https://coleccion.inbal/obras/13061',
  fecha: new Date('2026-11-05T12:00:00Z'),
}

async function fuente() {
  const pdf = await PDFDocument.create()
  return pdf.embedFont(StandardFonts.Helvetica)
}

describe('ficha en PDF (INBAL-298)', () => {
  it('arma un PDF de una página con los datos y sin imagen', async () => {
    const bytes = await fichaPdf(datos)
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getTitle()).toBe(datos.titulo)
  })

  it('incluye la imagen cuando la hay', async () => {
    const jpeg = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#7a3' },
    })
      .jpeg()
      .toBuffer()
    const sin = await fichaPdf(datos)
    const con = await fichaPdf({ ...datos, imagen: { jpeg, ancho: 400, alto: 300 } })
    expect(con.length).toBeGreaterThan(sin.length + 1000)
  })

  // En dev, "Las dos Fridas" (172 × 172 cm) dejaba la fecha de descarga sola en otra hoja.
  it('una obra cuadrada con todos sus datos cabe en una hoja', async () => {
    const jpeg = await sharp({
      create: { width: 1400, height: 1400, channels: 3, background: '#557' },
    })
      .jpeg()
      .toBuffer()
    const filas: [string, string][] = [
      ['Fecha de la obra', '1939'],
      ['Técnica', 'Óleo sobre tela'],
      ['Disciplina', 'Pintura'],
      ['Dimensiones', '172 × 172 cm'],
      ['Periodo', 'Arte Moderno'],
      ['Acervo', 'Museo de Arte Moderno'],
      ['No. SIGROPAM', '13157'],
      ['Licencia', 'Derechos reservados · consulta la política de uso'],
    ]
    const bytes = await fichaPdf({
      ...datos,
      titulo: 'Las dos Fridas',
      autor: 'Frida Kahlo Calderón',
      autorVida: null,
      filas,
      liga: 'https://coleccion-inbal-dev.vercel.app/obras/13157',
      imagen: { jpeg, ancho: 1400, alto: 1400 },
    })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1)
  })

  it('una descripción larga pasa a otra página en vez de salirse', async () => {
    const descripcion = Array.from({ length: 220 }, () => 'Texto curatorial de prueba.').join(
      ' ',
    )
    const doc = await PDFDocument.load(await fichaPdf({ ...datos, descripcion }))
    expect(doc.getPageCount()).toBeGreaterThan(1)
  })

  it('un carácter que la fuente no tiene no impide descargar la ficha', async () => {
    const f = await fuente()
    expect(textoSeguro(f, 'Ñandú ¿sí? 29 × 48 cm')).toBe('Ñandú ¿sí? 29 × 48 cm')
    expect(textoSeguro(f, '葛飾北斎')).toBe('????')
    await expect(fichaPdf({ ...datos, titulo: 'La gran ola 神奈川' })).resolves.toBeTruthy()
  })

  it('parte en renglones que caben y corta una URL larga', async () => {
    const f = await fuente()
    const r = renglones(f, 'uno dos tres cuatro cinco seis', 10, 60)
    expect(r.length).toBeGreaterThan(1)
    for (const l of r) expect(f.widthOfTextAtSize(l, 10)).toBeLessThanOrEqual(60)
    const url = renglones(f, 'https://coleccion.inbal/obras/13061/una/ruta/muy/larga', 10, 80)
    expect(url.length).toBeGreaterThan(1)
    for (const l of url) expect(f.widthOfTextAtSize(l, 10)).toBeLessThanOrEqual(80)
  })
})
