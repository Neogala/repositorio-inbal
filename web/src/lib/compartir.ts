// INBAL-297: compartir la ficha de una obra. Aquí van las ligas de cada red, los metadatos
// de la vista previa (Open Graph y Twitter Card) y la copia al portapapeles con respaldo;
// el menú (components/obras/VisorObra.tsx) solo decide qué mensaje mostrar.
import type { Metadata } from 'next'

const SITIO_POR_OMISION = 'http://localhost:3000'

// Dirección pública del ambiente (producción o dev), nunca la de quien abrió la página:
// una visita desde una URL de despliegue de Vercel o desde el panel comparte igual la del sitio.
export function sitioPublico(sitio = process.env.NEXT_PUBLIC_SITE_URL): string {
  return (sitio || SITIO_POR_OMISION).replace(/\/+$/, '')
}

export function urlPublicaObra(sigropam: string, sitio?: string): string {
  return `${sitioPublico(sitio)}/obras/${encodeURIComponent(sigropam)}`
}

// Flujos para compartir de cada red: abren una ventana donde la persona revisa y confirma;
// nada se publica solo. Facebook ya no acepta texto propio, solo la liga (toma el título
// de la vista previa); X acepta el título como texto.
export function enlacesRedes(url: string, titulo: string): { facebook: string; x: string } {
  const u = encodeURIComponent(url)
  return {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    x: `https://x.com/intent/post?url=${u}&text=${encodeURIComponent(titulo)}`,
  }
}

type DatosMetadatos = {
  sigropam: string
  titulo: string
  // Autor, fecha, técnica y acervo, en ese orden; los vacíos se omiten.
  datos: (string | null | undefined)[]
  // Imagen ya filtrada por derechos (imagenDe en lib/obras): null si no se puede mostrar.
  imagen: { src: string; width: number; height: number; alt: string } | null
}

// Metadatos de la ficha para buscadores y para la vista previa al compartir. La imagen
// llega ya filtrada con la regla del sitio (publicada y con derechos validados, la misma
// que se ve en la ficha); sin imagen autorizada la tarjeta es la chica, sin foto.
export function metadatosObra(obra: DatosMetadatos, sitio?: string): Metadata {
  const url = urlPublicaObra(obra.sigropam, sitio)
  const descripcion = obra.datos.filter(Boolean).join(' · ')
  const img = obra.imagen
  const imagen = img
    ? {
        url: new URL(img.src, `${sitioPublico(sitio)}/`).href,
        width: img.width,
        height: img.height,
        alt: img.alt,
      }
    : null
  return {
    title: obra.titulo,
    description: descripcion,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: 'Colección Digital INBAL',
      locale: 'es_MX',
      url,
      title: obra.titulo,
      description: descripcion,
      images: imagen ? [imagen] : [],
    },
    twitter: {
      card: imagen ? 'summary_large_image' : 'summary',
      title: obra.titulo,
      description: descripcion,
      images: imagen ? [{ url: imagen.url, alt: imagen.alt }] : [],
    },
  }
}

// Lo mínimo del navegador que usan las funciones de abajo; en las pruebas se pasa uno falso.
type Portapapeles = { writeText?: (t: string) => Promise<void> }
type Documento = {
  createElement: (tag: 'textarea') => HTMLTextAreaElement
  body: { appendChild: (n: Node) => unknown; removeChild: (n: Node) => unknown }
  execCommand?: (cmd: string) => boolean
  activeElement?: Element | null
}

// Copia con la API del portapapeles y, si no existe o la niega (http, iframe, permisos),
// con el método antiguo de seleccionar un campo oculto. Devuelve si de verdad se copió.
export async function copiarTexto(
  texto: string,
  portapapeles: Portapapeles | undefined,
  documento: Documento | undefined,
): Promise<boolean> {
  try {
    if (portapapeles?.writeText) {
      await portapapeles.writeText(texto)
      return true
    }
  } catch {
    // Sigue con el respaldo.
  }
  if (!documento?.execCommand) return false
  const campo = documento.createElement('textarea')
  campo.value = texto
  campo.setAttribute('readonly', '')
  campo.style.position = 'fixed'
  campo.style.opacity = '0'
  // Seleccionar el campo le quita el foco al menú; al terminar se le devuelve.
  const previo = documento.activeElement as HTMLElement | null | undefined
  documento.body.appendChild(campo)
  try {
    campo.select()
    return documento.execCommand('copy') === true
  } catch {
    return false
  } finally {
    documento.body.removeChild(campo)
    previo?.focus?.()
  }
}

export type ResultadoSistema = 'abierto' | 'cancelado' | 'error' | 'no-disponible'

// Menú de compartir del sistema (Web Share API). Que se resuelva solo dice que la persona
// eligió una app; cerrar el menú (AbortError) es cancelar, no un error ni un envío.
export async function compartirConSistema(
  datos: { title: string; url: string },
  share: ((d: { title: string; url: string }) => Promise<void>) | undefined,
): Promise<ResultadoSistema> {
  if (typeof share !== 'function') return 'no-disponible'
  try {
    await share(datos)
    return 'abierto'
  } catch (e) {
    return (e as { name?: string } | null)?.name === 'AbortError' ? 'cancelado' : 'error'
  }
}

// Mensajes del menú. Ninguno dice que algo se publicó: abrir una red o el menú del teléfono
// no permite saberlo, y la persona confirma el envío dentro de la app.
export const MENSAJES_COMPARTIR = {
  copiado: 'Enlace copiado',
  sinCopia: 'No se pudo copiar el enlace. Selecciónalo abajo y cópialo a mano.',
  red: (red: string) =>
    `Se abrió la opción de compartir en ${red}. Revisa y confirma el envío en esa ventana.`,
  sistema:
    'Se abrió la opción de compartir. Termina el envío en la app que elegiste; si Instagram no aparece, usa Copiar enlace.',
  cancelado: 'Se canceló. No se compartió nada.',
  errorSistema: 'No se pudo abrir el menú para compartir de este dispositivo.',
  instagram:
    'Enlace copiado. Instagram no permite compartir enlaces desde el navegador: abre Instagram y pégalo en un mensaje directo, en una historia (sticker «Enlace») o en tu biografía.',
  instagramSinCopia:
    'Instagram no permite compartir enlaces desde el navegador. Copia el enlace de abajo y pégalo en Instagram, en un mensaje directo, una historia o tu biografía.',
  citaCopiada: 'Cita copiada',
  citaSinCopia: 'No se pudo copiar la cita. Inténtalo de nuevo o selecciónala a mano.',
} as const
