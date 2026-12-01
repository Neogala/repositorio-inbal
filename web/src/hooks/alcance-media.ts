import { ValidationError, type CollectionBeforeChangeHook } from 'payload'

import { alcanzaAcervo, gestionaContenidos } from '../access/roles'
import { enInicio } from '../endpoints/usos-media'

// Quien trabaja en un acervo solo cambia imágenes de obras de su acervo: no las de otro
// acervo ni las del contenido del sitio (portada, acervos, curadurías), que son del
// administrador de contenidos. Una imagen sin usos (recién subida) sí la puede cambiar.
// Va en el hook y no en el acceso: así también aplica en las operaciones en lote.
//
// Reemplazar el archivo de una imagen que ya se ve en una obra publicada cambiaría el sitio
// sin aprobación (INBAL-291). Eso queda para quien publica; los demás suben la imagen nueva
// y la eligen en la obra, y ese cambio pasa por la propuesta y la revisión como cualquier otro.

/** Si el guardado trae otro archivo: subida normal (req.file) o directa (metadatos nuevos). */
export function cambiaArchivo(
  data: Record<string, unknown> | undefined,
  original: Record<string, unknown> | undefined,
  conArchivo: boolean,
): boolean {
  if (conArchivo) return true
  return ['filename', '_objectKey', 'prefix'].some(
    (c) => data?.[c] !== undefined && (data[c] ?? null) !== (original?.[c] ?? null),
  )
}

export const alcanceMedia: CollectionBeforeChangeHook = async ({
  data,
  req,
  operation,
  originalDoc,
}) => {
  if (operation !== 'update' || !req.user || gestionaContenidos(req.user)) return data
  const id = Number(originalDoc?.id)
  if (!Number.isInteger(id)) return data
  const { payload } = req
  const comun = { depth: 0, req, overrideAccess: true } as const

  const [obras, acervos, curadurias, inicio] = await Promise.all([
    payload.find({
      ...comun,
      collection: 'obras',
      where: { or: [{ imagen: { equals: id } }, { galeria: { in: [id] } }] },
      select: { museo: true, publicada: true },
      pagination: false,
    }),
    payload.count({
      ...comun,
      collection: 'acervos',
      where: {
        or: [
          { imagen: { equals: id } },
          { 'curaduria.imagen': { equals: id } },
          { 'curaduria.extras': { in: [id] } },
        ],
      },
    }),
    payload.count({
      ...comun,
      collection: 'curadurias',
      where: { or: [{ portada: { equals: id } }, { portadaSecundaria: { equals: id } }] },
    }),
    payload.findGlobal({ ...comun, slug: 'inicio' }),
  ])
  const enLaPortada = new Set<string>()
  enInicio(inicio, id, enLaPortada)

  const error = (message: string) =>
    new ValidationError({ collection: 'media', errors: [{ path: 'alt', message }], req })
  if (acervos.totalDocs || curadurias.totalDocs || enLaPortada.size) {
    throw error(
      'Esta imagen se usa en el contenido del sitio; la cambia el administrador de contenidos.',
    )
  }
  if (obras.docs.some((o) => !alcanzaAcervo(req.user, o.museo))) {
    throw error('Esta imagen es de una obra de otro acervo.')
  }
  if (obras.docs.some((o) => o.publicada) && cambiaArchivo(data, originalDoc, Boolean(req.file))) {
    throw error(
      'Esta imagen ya se ve en el sitio en una obra publicada. Para cambiarla, sube la imagen nueva y elígela en la obra: el cambio queda pendiente hasta que se apruebe.',
    )
  }
  return data
}
