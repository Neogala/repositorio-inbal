// PDF de la ficha pública de una obra (INBAL-298): imagen, datos, descripción y la liga
// de consulta. Se arma en el servidor con pdf-lib y las fuentes estándar del PDF, que
// cubren el español (acentos, ñ, ¿¡, ×, comillas); lo que no cubren se cambia por "?"
// para que un carácter raro en los datos no impida descargar la ficha.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

export type DatosFichaPdf = {
  titulo: string
  autor: string
  autorVida?: string | null
  filas: [string, string][]
  descripcion?: string | null
  liga: string
  // JPEG ya preparado; sin imagen la ficha sale solo con los datos.
  imagen?: { jpeg: Uint8Array; ancho: number; alto: number } | null
  fecha: Date
}

const CARTA = { ancho: 612, alto: 792 }
const MARGEN = 54
const TINTA = rgb(0.13, 0.1, 0.11)
const GRIS = rgb(0.42, 0.4, 0.4)
const GUINDA = rgb(0.45, 0.13, 0.2)
const FECHA = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'long',
  timeZone: 'America/Mexico_City',
})

// Cambia lo que la fuente no puede escribir por "?" y une los espacios raros.
export function textoSeguro(fuente: PDFFont, texto: string): string {
  let salida = ''
  for (const c of texto.replace(/[\t   ]/g, ' ')) {
    try {
      fuente.encodeText(c)
      salida += c
    } catch {
      salida += '?'
    }
  }
  return salida
}

// Parte el texto en renglones que caben en el ancho; respeta los saltos de línea.
export function renglones(fuente: PDFFont, texto: string, tamano: number, ancho: number) {
  const salida: string[] = []
  for (const parrafo of textoSeguro(fuente, texto).split(/\r?\n/)) {
    let linea = ''
    for (const palabra of parrafo.split(/ +/)) {
      const prueba = linea ? `${linea} ${palabra}` : palabra
      if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho || !linea) {
        linea = prueba
      } else {
        salida.push(linea)
        linea = palabra
      }
      // Una palabra más larga que el renglón (una URL) se corta por caracteres.
      while (fuente.widthOfTextAtSize(linea, tamano) > ancho && linea.length > 1) {
        let corte = linea.length - 1
        while (corte > 1 && fuente.widthOfTextAtSize(linea.slice(0, corte), tamano) > ancho) corte--
        salida.push(linea.slice(0, corte))
        linea = linea.slice(corte)
      }
    }
    salida.push(linea)
  }
  return salida
}

export async function fichaPdf(d: DatosFichaPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(textoSeguroLatin(d.titulo))
  pdf.setAuthor('Colección Digital INBAL')
  pdf.setCreator('Colección Digital INBAL')
  pdf.setLanguage('es-MX')
  const normal = await pdf.embedFont(StandardFonts.Helvetica)
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ancho = CARTA.ancho - 2 * MARGEN

  let pagina: PDFPage = pdf.addPage([CARTA.ancho, CARTA.alto])
  let y = CARTA.alto - MARGEN

  const nuevaPagina = () => {
    pagina = pdf.addPage([CARTA.ancho, CARTA.alto])
    y = CARTA.alto - MARGEN
  }
  const espacio = (alto: number) => {
    if (y - alto < MARGEN) nuevaPagina()
  }
  const escribir = (
    texto: string,
    { fuente = normal, tamano = 10.5, color = TINTA, x = MARGEN, w = ancho, interlinea = 1.4 } = {},
  ) => {
    for (const r of renglones(fuente, texto, tamano, w)) {
      espacio(tamano * interlinea)
      y -= tamano * interlinea
      pagina.drawText(r, { x, y, size: tamano, font: fuente, color })
    }
  }

  escribir('COLECCIÓN DIGITAL INBAL · FICHA DE OBRA', { tamano: 8, color: GUINDA, fuente: negrita })
  y -= 12

  if (d.imagen) {
    const img = await pdf.embedJpg(d.imagen.jpeg)
    // Deja lugar en la misma hoja para la ficha completa de una obra cuadrada o vertical.
    const maxAlto = 300
    const escala = Math.min(ancho / d.imagen.ancho, maxAlto / d.imagen.alto, 1)
    const w = d.imagen.ancho * escala
    const h = d.imagen.alto * escala
    y -= h
    pagina.drawImage(img, { x: MARGEN + (ancho - w) / 2, y, width: w, height: h })
    y -= 22
  }

  escribir(d.titulo, { fuente: negrita, tamano: 18, interlinea: 1.25 })
  y -= 4
  escribir(d.autorVida ? `${d.autor} (${d.autorVida})` : d.autor, { tamano: 12, color: GRIS })
  y -= 14

  const anchoEtiqueta = 120
  for (const [k, v] of d.filas) {
    const lineas = renglones(normal, v, 10.5, ancho - anchoEtiqueta)
    espacio(lineas.length * 14.7 + 8)
    pagina.drawLine({
      start: { x: MARGEN, y },
      end: { x: MARGEN + ancho, y },
      thickness: 0.5,
      color: rgb(0.85, 0.83, 0.8),
    })
    const arriba = y
    pagina.drawText(textoSeguro(negrita, k.toUpperCase()), {
      x: MARGEN,
      y: arriba - 14,
      size: 8,
      font: negrita,
      color: GRIS,
    })
    escribir(v, { x: MARGEN + anchoEtiqueta, w: ancho - anchoEtiqueta })
    y = Math.min(y, arriba - 14) - 7
  }

  if (d.descripcion?.trim()) {
    y -= 14
    escribir('Descripción curatorial', { fuente: negrita, tamano: 13 })
    y -= 4
    escribir(d.descripcion.trim(), { tamano: 10.5, interlinea: 1.5 })
  }

  // El pie (liga y fecha) va junto: si no cabe entero, pasa completo a la hoja siguiente.
  y -= 18
  espacio(9 * 1.4 * (2 + renglones(normal, d.liga, 9, ancho).length))
  escribir('Consulta en línea:', { tamano: 9, color: GRIS })
  escribir(d.liga, { tamano: 9, color: GUINDA })
  escribir(`Ficha descargada el ${FECHA.format(d.fecha)}.`, { tamano: 9, color: GRIS })

  return pdf.save()
}

// Los metadatos del PDF aceptan cualquier carácter, pero se limpian los de control.
function textoSeguroLatin(t: string) {
  return t.replace(/[\u0000-\u001f]/g, ' ')
}
