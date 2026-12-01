import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Recorrido } from '@/components/curadurias/Recorrido'
import { RecorridoEnPreparacion } from '@/components/curadurias/RecorridoEnPreparacion'
import { JsonLd } from '@/components/JsonLd'
import { sitioPublico, urlPublicaObra } from '@/lib/compartir'
import { recorridoPorSlug, slugsCuradurias } from '@/lib/curadurias'
import { jsonLdCuraduria } from '@/lib/datos-estructurados'

type Props = { params: Promise<{ slug: string }> }

export async function generateStaticParams() {
  return (await slugsCuradurias()).map((slug) => ({ slug }))
}

// Imagen de la vista previa: la primera parada o, en preparación, la portada.
const portadaDe = (r: NonNullable<Awaited<ReturnType<typeof recorridoPorSlug>>>) =>
  r.imagenes[r.recorrido.chapters[0]?.stops[0]?.file ?? '']?.src ?? r.recorrido.portada

// INBAL-345: las paradas con ficha pública, sin repetir. La llave de imagen es
// "<MUSEO>_<clave pública>"; una obra oculta no está en obrasEnCatalogo.
function obrasDelRecorrido(r: NonNullable<Awaited<ReturnType<typeof recorridoPorSlug>>>, sitio: string) {
  const publicas = new Set(r.obrasEnCatalogo)
  const vistas = new Set<string>()
  return r.recorrido.chapters.flatMap((ch) =>
    ch.stops.flatMap((p) => {
      const clave = p.file.slice(p.file.indexOf('_') + 1)
      if (!publicas.has(clave) || vistas.has(clave)) return []
      vistas.add(clave)
      return [{ titulo: p.titulo, url: urlPublicaObra(clave, sitio) }]
    }),
  )
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const r = await recorridoPorSlug(slug)
  if (!r) return { title: 'Curaduría no encontrada' }
  const portada = portadaDe(r)
  return {
    title: `${r.recorrido.titulo} · Recorrido`,
    description: r.recorrido.subtitulo,
    openGraph: portada ? { images: [{ url: portada, alt: r.recorrido.titulo }] } : undefined,
  }
}

export default async function RecorridoPage({ params }: Props) {
  const { slug } = await params
  const r = await recorridoPorSlug(slug)
  if (!r) notFound()
  const sitio = sitioPublico()
  // INBAL-345: el recorrido para buscadores.
  const datos = (
    <JsonLd
      datos={jsonLdCuraduria(
        {
          // La dirección pedida: una curaduría puede mostrar el recorrido de otra (Dr. Atl).
          url: `${sitio}/curadurias/${slug}`,
          titulo: r.recorrido.titulo,
          subtitulo: r.recorrido.subtitulo,
          texto: r.recorrido.intro.texto,
          obras: obrasDelRecorrido(r, sitio),
          curador: r.recorrido.curador,
          imagen: portadaDe(r),
        },
        sitio,
      )}
    />
  )
  if (!r.recorrido.chapters.length)
    return (
      <>
        {datos}
        <RecorridoEnPreparacion recorrido={r.recorrido} />
      </>
    )

  return (
    <>
      {datos}
      <Recorrido recorrido={r.recorrido} obrasEnCatalogo={r.obrasEnCatalogo} imagenes={r.imagenes} />
    </>
  )
}
