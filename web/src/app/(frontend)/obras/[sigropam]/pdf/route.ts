// Descarga de la ficha pública en PDF (INBAL-298). Solo obras publicadas, con la misma
// imagen y los mismos datos que la ficha; sin imagen si los derechos no la permiten.
import { unstable_cache } from 'next/cache'
import sharp from 'sharp'

import { ETIQUETA_OBRAS } from '@/hooks/revalidar'

import { fichaPdf } from '@/lib/ficha-pdf'
import { acervoPorClave } from '@/lib/acervos'
import { identificadorDe } from '@/lib/clave-obra'
import { textoMedidas } from '@/lib/medidas'
import { imagenDe, nombreMuseo, obtener } from '@/lib/obras'

const TEXTO_DERECHOS: Record<string, string> = {
  libre: 'Dominio público',
  autorizada: 'Uso autorizado por el INBAL',
  restringida: 'Derechos reservados; imagen no disponible',
  'por-confirmar': 'Derechos por confirmar; imagen no disponible',
}

// La imagen se pide al mismo sitio, con la cookie de acceso de Vercel (dev y el enlace
// de la clienta) pero nunca con la sesión del panel: el PDF solo lleva lo público.
function cookiesPublicas(peticion: Request) {
  return (peticion.headers.get('cookie') ?? '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => c && !c.startsWith('payload-token='))
    .join('; ')
}

async function imagenJpeg(src: string, origen: string, cookies: string) {
  const url = new URL(src, origen)
  if (url.origin !== origen) return null
  try {
    const r = await fetch(url, {
      headers: cookies ? { cookie: cookies } : undefined,
      signal: AbortSignal.timeout(15_000),
    })
    if (!r.ok) return null
    const { data, info } = await sharp(Buffer.from(await r.arrayBuffer()))
      .rotate()
      .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true })
    return { jpeg: new Uint8Array(data), ancho: info.width, alto: info.height }
  } catch {
    // Sin imagen la ficha se descarga igual, con sus datos.
    return null
  }
}

// Una imagen que se esperaba y no llegó (tiempo agotado, error de Storage): ese PDF se
// entrega, pero no se guarda en la caché, para que la siguiente descarga lo intente de nuevo.
class SinImagen extends Error {}

type Ficha = { nombre: string; pdf: string }

// Arma la ficha en PDF; null si la obra no existe o no está publicada.
async function armarFicha(
  clave: string,
  origen: string,
  cookies: string,
  exigirImagen: boolean,
): Promise<Ficha | null> {
  const obra = await obtener(clave)
  if (!obra) return null
  const id = identificadorDe(obra)
  const llave = obra.clavePublica ?? id.valor

  const acervo = await acervoPorClave(obra.museo)
  const museo = acervo?.nombre ?? nombreMuseo(obra.museo)
  const filas = (
    [
      ['Fecha de la obra', obra.fechaTexto || 'Sin fecha'],
      ['Técnica', obra.tecnica],
      ['Disciplina', obra.disciplina],
      ['Dimensiones', obra.dimensiones || textoMedidas(obra)],
      ['Periodo', obra.periodo],
      ['Fondo', obra.fondo],
      ['Acervo', museo],
      [id.etiqueta, id.valor],
      ['Licencia', TEXTO_DERECHOS[obra.derechos ?? 'por-confirmar']],
    ] as [string, string | null | undefined][]
  ).filter((f): f is [string, string] => Boolean(f[1]))

  const img = imagenDe(obra, 'ficha')
  const imagen = img ? await imagenJpeg(img.src, origen, cookies) : null
  if (img && !imagen && exigirImagen) throw new SinImagen()
  const pdf = await fichaPdf({
    titulo: obra.titulo,
    autor: obra.autor ?? 'Autor sin identificar',
    autorVida: obra.autorVida,
    filas,
    descripcion: obra.descripcion,
    liga: `${origen}/obras/${encodeURIComponent(llave)}`,
    imagen,
    fecha: new Date(),
  })
  return { nombre: llave.replace(/[^\w-]/g, ''), pdf: Buffer.from(pdf).toString('base64') }
}

export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ sigropam: string }> },
) {
  // La clave de la obra: No. SIGROPAM o, si no tiene, No. de Pago en Especie (INBAL-330).
  const { sigropam: clave } = await params
  const origen = new URL(peticion.url).origin
  const cookies = cookiesPublicas(peticion)

  // Generar el PDF (bajar la imagen, reducirla con sharp y armarlo) es lo más caro del
  // sitio público. Se guarda en la caché de Next por obra y se invalida con la etiqueta
  // "obras" al guardar en el panel, como la ficha: una obra oculta o una imagen que pasa a
  // privada dejan de salir en cuanto se guardan. Las cookies solo sirven para pasar la
  // protección de Vercel al pedir la imagen; no cambian el PDF y no van en la llave.
  let ficha: Ficha | null
  try {
    ficha = await unstable_cache(
      () => armarFicha(clave, origen, cookies, true),
      ['ficha-pdf', clave, origen],
      { tags: [ETIQUETA_OBRAS], revalidate: 86400 },
    )()
  } catch (error) {
    if (!(error instanceof SinImagen)) throw error
    ficha = await armarFicha(clave, origen, cookies, false)
  }
  if (!ficha) return new Response('Obra no encontrada', { status: 404 })

  return new Response(Buffer.from(ficha.pdf, 'base64'), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="ficha-${ficha.nombre}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
