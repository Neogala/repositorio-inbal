import { claveDeArchivo } from '../lib/clave-obra'
import { sinDerechosDeImagen } from '../lib/derechos'
import type { CollectionAfterChangeHook, GlobalAfterChangeHook, PayloadRequest } from 'payload'

const referencia = (v: unknown): number | undefined =>
  typeof v === 'number'
    ? v
    : v && typeof v === 'object' && 'id' in v && typeof v.id === 'number'
      ? v.id
      : undefined

async function publicar(req: PayloadRequest, valores: unknown[]) {
  const ids = new Set(
    valores
      .flatMap((v) => (Array.isArray(v) ? v : [v]))
      .map(referencia)
      .filter((id): id is number => id !== undefined),
  )
  for (const id of ids) {
    const media = await req.payload.findByID({ collection: 'media', id, depth: 0, req })
    if (!media.privada || media.prefix !== 'inbal-finales') continue
    const clave = claveDeArchivo(media.filename)
    // Una asociación editorial no debe abrir una imagen de una obra sin derechos validados.
    const restringidas = await req.payload.find({
      collection: 'obras',
      req,
      depth: 0,
      limit: 1,
      where: {
        and: [
          {
            or: [
              { imagen: { equals: id } },
              { galeria: { in: [id] } },
              ...(clave ? [{ clavePublica: { equals: clave } }] : []),
            ],
          },
          { or: [{ publicada: { not_equals: true } }, sinDerechosDeImagen] },
        ],
      },
    })
    if (!restringidas.docs.length)
      await req.payload.update({ collection: 'media', id, data: { privada: false }, req, depth: 0 })
  }
}

export const publicarImagenesContenido: CollectionAfterChangeHook = async ({
  doc,
  collection,
  req,
}) => {
  if (!process.env.S3_BUCKET || !doc.publicada) return doc
  const valores =
    collection.slug === 'acervos'
      ? [doc.imagen, doc.curaduria?.imagen, doc.curaduria?.extras]
      : [doc.portada, doc.portadaSecundaria]
  await publicar(req, valores)
  return doc
}

export const publicarImagenesInicio: GlobalAfterChangeHook = async ({ doc, req }) => {
  if (!process.env.S3_BUCKET) return doc
  const valores: unknown[] = []
  const recorrer = (valor: unknown) => {
    if (Array.isArray(valor)) {
      valor.forEach(recorrer)
      return
    }
    if (!valor || typeof valor !== 'object') return
    for (const [campo, v] of Object.entries(valor)) {
      if (['portadaObras', 'portadaInicial', 'imagen', 'curaduriaImagen'].includes(campo))
        valores.push(v)
      else recorrer(v)
    }
  }
  recorrer(doc)
  await publicar(req, valores)
  return doc
}
