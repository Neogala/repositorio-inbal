import { unstable_cache } from 'next/cache'
import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
// Acervos desde el CMS (colección "acervos").
import { getPayload } from 'payload'
import { cache } from 'react'

import { claveDeAcervo, clavesDeObras } from '@/lib/claves-acervo'
import config from '@/payload.config'
import type { Acervo as AcervoDoc, Curaduria, Media } from '@/payload-types'

export type Acervo = {
  slug: string
  nombre: string
  siglas: string
  rgb: string
  zona: string
  totalObras: number
  digitalizadas: number
  fundacion: number
  imagen: string | null
  semblanza: string
  direccion: string
  horario: string
  sitioWeb: string
  // Clave del acervo en la colección Obras (MUNAL, MACG, CENCROPAM...). Los acervos definitivos
  // sin clave escrita la toman por su slug (INBAL-357); null solo en uno nuevo sin clave.
  claveObras: string | null
  // Claves de las obras que muestra su página: la suya y las agrupadas con ella (MPBA + GPBA).
  clavesObras: string[]
  curaduria: {
    visible: boolean
    titulo: string
    intro: string
    autoria: string
    numObras: number
    imagen: { src: string; alt: string } | null
    // Recorrido que abre el botón; null si no se eligió o no está publicado.
    recorrido: { slug: string; titulo: string } | null
    extras: { src: string; alt: string }[]
  }
  // INBAL-311. Las obras van por id: la página las consulta como públicas, así que una
  // obra oculta no aparece aunque siga elegida en el panel.
  obraMes: {
    visible: boolean
    titulo: string
    obra: number | null
    comentario: string
    imagen: { src: string; alt: string } | null
  }
  fundacional: {
    visible: boolean
    titulo: string
    intro: string
    obras: number[]
    imagen: { src: string; alt: string } | null
  }
}

const url = (m: unknown): string | null =>
  m && typeof m === 'object' ? ((m as Media).url ?? null) : null
const idDe = (v: unknown): number | null =>
  typeof v === 'number'
    ? v
    : v && typeof v === 'object'
      ? ((v as { id?: number }).id ?? null)
      : null

// Sin sesión, Payload no llena una curaduría oculta: solo queda el id.
const recorridoDe = (v: unknown): { slug: string; titulo: string } | null =>
  v && typeof v === 'object' && (v as Curaduria).publicada && (v as Curaduria).slug
    ? { slug: (v as Curaduria).slug, titulo: (v as Curaduria).titulo }
    : null

const conAlt = (m: unknown) =>
  m && typeof m === 'object' && (m as Media).url
    ? { src: (m as Media).url!, alt: (m as Media).alt }
    : null

export function aAcervo(d: AcervoDoc): Acervo {
  return {
    slug: d.slug,
    nombre: d.nombre,
    siglas: d.siglas,
    rgb: d.color ?? '30,91,79',
    zona: d.zona ?? '',
    totalObras: d.totalObras ?? 0,
    digitalizadas: d.digitalizadas ?? 0,
    fundacion: d.fundacion ?? 0,
    imagen: url(d.imagen),
    semblanza: d.semblanza,
    direccion: d.direccion ?? '',
    horario: d.horario ?? '',
    sitioWeb: d.sitioWeb ?? '',
    claveObras: claveDeAcervo(d),
    clavesObras: clavesDeObras(claveDeAcervo(d)),
    curaduria: {
      visible: d.curaduria?.visible !== false,
      titulo: d.curaduria?.titulo ?? '',
      intro: d.curaduria?.intro ?? '',
      autoria: d.curaduria?.autoria ?? '',
      numObras: d.curaduria?.numObras ?? 0,
      imagen: conAlt(d.curaduria?.imagen),
      recorrido: recorridoDe(d.curaduria?.recorrido),
      extras: (d.curaduria?.extras ?? [])
        .map(conAlt)
        .filter((x): x is { src: string; alt: string } => Boolean(x)),
    },
    obraMes: {
      visible: d.obraMes?.visible !== false,
      titulo: d.obraMes?.titulo || 'Obra comentada del mes',
      obra: idDe(d.obraMes?.obra),
      comentario: d.obraMes?.comentario ?? '',
      imagen: conAlt(d.obraMes?.imagen),
    },
    fundacional: {
      visible: d.fundacional?.visible !== false,
      titulo: d.fundacional?.titulo || 'Colección fundacional',
      intro: d.fundacional?.intro ?? '',
      obras: (d.fundacional?.obras ?? []).map(idDe).filter((x): x is number => x != null),
      imagen: conAlt(d.fundacional?.imagen),
    },
  }
}

export const listarAcervos = cache(
  unstable_cache(
    async (): Promise<Acervo[]> => {
      const payload = await getPayload({ config })
      const { docs } = await payload.find({
        collection: 'acervos',
        sort: 'orden',
        pagination: false,
        depth: 1,
        // De la curaduría elegida solo hace falta su liga.
        populate: { curadurias: { slug: true, titulo: true, publicada: true } },
        overrideAccess: false,
      })
      return docs.map(aAcervo)
    },
    // v2 (INBAL-357): con clavesObras; la caché anterior no la trae.
    ['acervos-publicos-v2'],
    { tags: [ETIQUETA_OBRAS], revalidate: 300 },
  ),
)

export async function acervoPorSlug(slug: string): Promise<Acervo | undefined> {
  return (await listarAcervos()).find((a) => a.slug === slug)
}

export async function acervoPorClave(clave: string): Promise<Acervo | undefined> {
  return (await listarAcervos()).find((a) => a.clavesObras.includes(clave))
}
