import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionSlug,
  PayloadRequest,
} from 'payload'

// INBAL-249: papelera de Obras, Imágenes y Audios (trash de Payload). Borrar desde el panel
// manda el registro a la papelera; desde ahí se restaura o se borra para siempre. Lo que
// lleva más de DIAS_PAPELERA días se borra solo la próxima vez que alguien abre la papelera
// o manda algo a ella: no hace falta un proceso programado.

export const DIAS_PAPELERA = 30

export const limitePapelera = (ahora: number = Date.now()): string =>
  new Date(ahora - DIAS_PAPELERA * 24 * 60 * 60 * 1000).toISOString()

const enPapelera = (d: unknown) =>
  Boolean((d as { deletedAt?: string | null } | undefined)?.deletedAt)

/** El guardado manda el registro a la papelera (no estaba y ahora sí). */
export const vaAPapelera = (data: unknown, original: unknown) =>
  enPapelera(data) && !enPapelera(original)

async function vaciarVencidos(req: PayloadRequest, coleccion: CollectionSlug) {
  if (req.context?.vaciandoPapelera) return
  req.context = { ...req.context, vaciandoPapelera: true }
  try {
    await req.payload.delete({
      collection: coleccion,
      where: { deletedAt: { less_than: limitePapelera() } },
      trash: true,
      overrideAccess: true,
      req,
    })
  } catch (error) {
    // Un fallo al vaciar no debe impedir ver la papelera ni mandar algo a ella.
    req.payload.logger.error({ err: error, coleccion }, 'No se pudo vaciar la papelera vencida.')
  } finally {
    req.context = { ...req.context, vaciandoPapelera: false }
  }
}

/** Al abrir la papelera con sesión, primero se borra lo que ya venció. */
export const vaciarAlAbrir =
  (coleccion: CollectionSlug): CollectionBeforeOperationHook =>
  async ({ args, operation, req }) => {
    if (operation === 'read' && (args as { trash?: boolean }).trash && req.user)
      await vaciarVencidos(req, coleccion)
    return args
  }

/** Al mandar algo a la papelera, también se borra lo que ya venció. */
export const vaciarAlMandar =
  (coleccion: CollectionSlug): CollectionAfterChangeHook =>
  async ({ doc, previousDoc, req }) => {
    if (vaAPapelera(doc, previousDoc)) await vaciarVencidos(req, coleccion)
    return doc
  }

/**
 * Una obra en la papelera deja de estar publicada (sus imágenes se vuelven privadas y deja de
 * contar en las cifras). Al restaurarla vuelve oculta, para revisarla antes de publicarla.
 */
export const ocultarAlMandarAPapelera: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  if (vaAPapelera(data, originalDoc)) return { ...data, publicada: false }
  return data
}
