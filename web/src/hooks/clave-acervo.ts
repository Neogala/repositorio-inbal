import { ValidationError, type CollectionBeforeChangeHook } from 'payload'

import { claveDeAcervo, claveNueva, type AcervoConClave } from '../lib/claves-acervo'
import { MUSEOS } from '../lib/museos'

type DatosAcervo = AcervoConClave & { id?: number | string; siglas?: string | null }

// INBAL-325: todo acervo guardado tiene una clave propia, la que une al acervo con sus obras
// y con las personas que trabajan en él (el selector de Usuarios la ofrece en cuanto se
// guarda). Si se deja vacía al crearlo se forma con las siglas. Una clave que ya usan obras
// o usuarios no se cambia ni se quita: dejaría a esas obras y personas sin acervo.
export const claveDelAcervo: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const { payload } = req
  const original = (originalDoc ?? null) as DatosAcervo | null
  const error = (message: string) =>
    new ValidationError({ collection: 'acervos', errors: [{ path: 'claveObras', message }], req })

  const { docs } = await payload.find({
    collection: 'acervos',
    pagination: false,
    depth: 0,
    select: { nombre: true, slug: true, claveObras: true },
    overrideAccess: true,
    req,
  })
  const otros = (docs as DatosAcervo[]).filter((a) => String(a.id) !== String(original?.id))

  const despues = { ...original, ...data } as DatosAcervo
  if (operation === 'create' && !claveDeAcervo(despues)) {
    const tomadas = [
      ...MUSEOS.map((m) => m.value as string),
      ...otros.map(claveDeAcervo).filter((c): c is string => Boolean(c)),
    ]
    data.claveObras = claveNueva(despues.siglas || despues.nombre, tomadas)
    return data
  }

  const antes = claveDeAcervo(original)
  let clave = claveDeAcervo(despues)
  // Cambiar la dirección web de un acervo definitivo sin clave escrita no le quita la suya.
  if (antes && clave !== antes && !data.claveObras && !original?.claveObras) {
    data.claveObras = antes
    clave = antes
  }

  if (clave) {
    const duenio = otros.find((a) => claveDeAcervo(a) === clave)
    if (duenio) throw error(`La clave ${clave} ya es de ${duenio.nombre}.`)
  }

  if (antes && clave !== antes) {
    const [obras, usuarios] = await Promise.all([
      payload.count({
        collection: 'obras',
        where: { museo: { equals: antes } },
        trash: true,
        overrideAccess: true,
        req,
      }),
      payload.count({
        collection: 'users',
        where: { acervo: { equals: antes } },
        overrideAccess: true,
        req,
      }),
    ])
    if (obras.totalDocs + usuarios.totalDocs > 0) {
      throw error(
        `La clave ${antes} la usan ${obras.totalDocs} obras y ${usuarios.totalDocs} usuarios: no se puede cambiar ni quitar.`,
      )
    }
  }
  return data
}
