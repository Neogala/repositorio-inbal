// Curadurías y sus recorridos desde el CMS (colección "curadurias").
import { getPayload } from 'payload'
import { cache } from 'react'

import { SIN_IMAGEN } from '@/components/curadurias/sin-imagen'
import { muestraImagen } from '@/lib/derechos'
import config from '@/payload.config'
import type { Audio, Curaduria, Media, Obra } from '@/payload-types'

export type CuraduriaResumen = {
  id: string
  slug: string
  titulo: string
  acervo: string
  tema: string
  curador: string
  // Paradas reales del recorrido; 0 mientras está en preparación.
  numObras: number
  destacada: boolean
  portada: string
  portadaHero: string | null
  intro: string
}

export type Detalle = { x: number; y: number; zoom: number; caption: string; nota?: string }

export type Parada = {
  // Clave de imagen "<MUSEO>_<SIGROPAM>" de la obra; se usa para resolver su imagen y su ficha.
  file: string
  titulo: string
  autor: string
  anio: number | null
  texto: string
  beats: Detalle[]
}

export type Capitulo = {
  num: string
  titulo: string
  texto?: string
  stops: Parada[]
  outro?:
    | { type: 'quote'; text: string; by: string }
    | { type: 'context'; titulo: string; texto: string }
}

export type Recorrido = {
  slug: string
  titulo: string
  subtitulo: string
  portada: string | null
  curador: string
  fecha: string
  intro: { titulo: string; texto: string }
  closing: { titulo: string; texto: string; sig: string }
  credits: { textos: string; musica: string; imagenes: string }
  relacionadas: { titulo: string; file: string; slug?: string | null }[]
  chapters: Capitulo[]
  audio: { musica: string | null; audioguia: string | null; transcripcion: string | null }
}

export type ImagenRecorrido = { src: string; width: number; height: number; alt: string }

const media = (m: unknown): Media | null => (m && typeof m === 'object' ? (m as Media) : null)

const consultar = cache(async (): Promise<Curaduria[]> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'curadurias',
    where: { publicada: { equals: true } },
    sort: 'orden',
    pagination: false,
    depth: 2,
    overrideAccess: false,
  })
  return docs
})

// Como en el prototipo, Dr. Atl abre el recorrido de Paisaje y territorio mientras no tenga
// capítulos propios; al llenarlos en el panel, se muestran los suyos.
const RECORRIDO_PRESTADO: Record<string, string> = { 'dr-atl': 'paisaje-y-territorio' }

const conRecorrido = (c: Curaduria, todas: Curaduria[]) =>
  (c.capitulos?.length ? undefined : todas.find((x) => x.slug === RECORRIDO_PRESTADO[c.slug])) ?? c

// Solo cuentan las paradas que el público puede ver: una obra oculta no llega poblada.
const contarParadas = (c: Curaduria) =>
  (c.capitulos ?? []).flatMap((ch) => ch.paradas ?? []).filter((p) => p.obra && typeof p.obra === 'object')
    .length

export async function listarCuradurias(): Promise<CuraduriaResumen[]> {
  const todas = await consultar()
  return todas.map((c) => ({
    id: String(c.id),
    slug: c.slug,
    titulo: c.titulo,
    acervo: c.acervo,
    tema: c.tema ?? '',
    curador: c.curador ?? '',
    numObras: contarParadas(conRecorrido(c, todas)),
    destacada: Boolean(c.destacada),
    // Una portada privada no llega al público: va el sustituto, no un src vacío.
    portada: media(c.portada)?.url ?? SIN_IMAGEN,
    portadaHero: media(c.portadaSecundaria)?.url ?? null,
    intro: c.intro,
  }))
}

export async function slugsCuradurias(): Promise<string[]> {
  return (await consultar()).map((c) => c.slug)
}

// INBAL-330: la clave pública (No. SIGROPAM o, si no tiene, PE-XXXXX), igual que su URL.
const clave = (o: Obra) => `${o.museo}_${o.clavePublica ?? o.sigropam}`

// Recorrido con sus imágenes resueltas (originales de las obras para que el zoom sea nítido).
export async function recorridoPorSlug(
  slug: string,
): Promise<{ recorrido: Recorrido; imagenes: Record<string, ImagenRecorrido>; obrasEnCatalogo: string[] } | null> {
  const curadurias = await consultar()
  const pedida = curadurias.find((x) => x.slug === slug)
  if (!pedida) return null
  const c = conRecorrido(pedida, curadurias)

  const imagenes: Record<string, ImagenRecorrido> = {}
  const obrasEnCatalogo: string[] = []

  const chapters: Capitulo[] = (c.capitulos ?? []).map((ch) => ({
    num: ch.num,
    titulo: ch.titulo,
    texto: ch.texto ?? undefined,
    stops: (ch.paradas ?? []).flatMap((p) => {
      const obra = p.obra && typeof p.obra === 'object' ? (p.obra as Obra) : null
      if (!obra) return []
      const file = clave(obra)
      const m = muestraImagen(obra.derechos) ? media(obra.imagen) : null
      if (m?.url) imagenes[file] = { src: m.url, width: m.width ?? 2000, height: m.height ?? 1500, alt: m.alt }
      const llave = obra.clavePublica ?? obra.sigropam
      if (obra.publicada && llave) obrasEnCatalogo.push(llave)
      return [
        {
          file,
          titulo: p.titulo || obra.titulo,
          autor: p.autor || obra.autor || '',
          anio: p.anio ?? obra.anioInicio ?? null,
          texto: p.texto,
          beats: (p.detalles?.length ? p.detalles : [{ x: 50, y: 50, zoom: 1, caption: 'La obra completa' }]).map(
            (d) => ({ x: d.x, y: d.y, zoom: d.zoom, caption: d.caption, nota: d.nota ?? undefined }),
          ),
        },
      ]
    }),
    outro:
      ch.interludio?.tipo === 'cita'
        ? { type: 'quote', text: ch.interludio.texto ?? '', by: ch.interludio.por ?? '' }
        : ch.interludio?.tipo === 'contexto'
          ? { type: 'context', titulo: ch.interludio.titulo ?? '', texto: ch.interludio.texto ?? '' }
          : undefined,
  }))

  const relacionadas = (c.relacionadas ?? []).flatMap((r) => {
    if (!r || typeof r !== 'object') return []
    const rc = r as Curaduria
    const file = `curaduria:${rc.slug}`
    const m = media(rc.portada)
    if (m?.url) imagenes[file] = { src: m.url, width: m.width ?? 1200, height: m.height ?? 900, alt: m.alt }
    return [{ titulo: rc.titulo, file, slug: rc.slug }]
  })

  const audio = (a: unknown) => (a && typeof a === 'object' ? ((a as Audio).url ?? null) : null)

  return {
    recorrido: {
      slug: c.slug,
      titulo: c.titulo,
      subtitulo: c.subtitulo || c.intro,
      portada: media(c.portada)?.url ?? null,
      curador: c.curador ?? '',
      fecha: c.fecha ?? '',
      intro: { titulo: c.notaSala?.titulo ?? '', texto: c.notaSala?.texto ?? '' },
      closing: { titulo: c.cierre?.titulo ?? '', texto: c.cierre?.texto ?? '', sig: c.cierre?.firma ?? '' },
      credits: {
        textos: c.creditos?.textos ?? '',
        musica: c.creditos?.musica ?? '',
        imagenes: c.creditos?.imagenes ?? '',
      },
      relacionadas,
      chapters,
      audio: {
        musica: audio(c.musica),
        audioguia: audio(c.audioguia),
        transcripcion:
          c.audioguia && typeof c.audioguia === 'object' ? (c.audioguia as Audio).transcripcion || null : null,
      },
    },
    imagenes,
    obrasEnCatalogo,
  }
}
