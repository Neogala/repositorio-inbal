import type { Endpoint, PayloadRequest } from 'payload'

import { participantesDeRevision, type Participacion } from './revision-obra'

// Versiones que se conservan por obra; las más antiguas se descartan.
export const MAX_VERSIONES = 30

export type Accion =
  | 'Creó'
  | 'Publicó'
  | 'Ocultó'
  | 'Editó'
  | 'Envió a revisión'
  | 'Aprobó'
  | 'Rechazó'
  | 'Envió a la papelera'
  | 'Restauró'

export type Cambio = {
  id: number | string
  accion: Accion
  // null: lo hizo un importador, no una persona con sesión.
  quien: string | null
  fecha: string
  motivo?: string
}

type Version = {
  id: number | string
  updatedAt: string
  version: {
    publicada?: boolean | null
    editadoPor?: unknown
    revision?: string | null
    revisionMotivo?: string | null
    deletedAt?: string | null
    revisionAutores?: unknown
  }
}

// Quiénes prepararon lo que está en revisión, con su nombre (INBAL-322). Sale de la versión
// más reciente, no de quien guardó al último: ese pudo solo publicar u ocultar.
export type Preparo = { nombre: string; como: Participacion[] }

const DECISIONES: Record<string, Accion> = {
  enviada: 'Envió a revisión',
  aprobada: 'Aprobó',
  rechazada: 'Rechazó',
}

const idDe = (v: unknown) =>
  typeof v === 'number'
    ? v
    : v && typeof v === 'object' && 'id' in v
      ? (v as { id: number }).id
      : null

// Versiones de la más nueva a la más antigua. La decisión sale de comparar cada una con
// la anterior: primero la papelera (mandarla también la oculta), luego la revisión y al
// final publicar u ocultar. Sin anterior solo es "Creó" si esa versión no se descartó por
// el tope.
export function armarHistorial(
  versiones: Version[],
  nombres: Map<number, string>,
  hayMasAntiguas: boolean,
): Cambio[] {
  return versiones.map((v, i) => {
    const anterior = versiones[i + 1]
    const publicada = Boolean(v.version.publicada)
    let accion: Accion = 'Editó'
    if (!anterior) {
      if (!hayMasAntiguas) accion = 'Creó'
    } else if (Boolean(v.version.deletedAt) !== Boolean(anterior.version.deletedAt)) {
      accion = v.version.deletedAt ? 'Envió a la papelera' : 'Restauró'
    } else if (v.version.revision && v.version.revision !== anterior.version.revision) {
      accion = DECISIONES[v.version.revision] ?? accion
    } else if (publicada !== Boolean(anterior.version.publicada)) {
      accion = publicada ? 'Publicó' : 'Ocultó'
    }
    const autor = idDe(v.version.editadoPor)
    return {
      id: v.id,
      accion,
      quien: autor === null ? null : (nombres.get(autor) ?? 'Usuario eliminado'),
      fecha: v.updatedAt,
      ...(accion === 'Rechazó' && v.version.revisionMotivo
        ? { motivo: v.version.revisionMotivo }
        : {}),
    }
  })
}

// Historial de una obra: quién hizo cada cambio, cuándo y qué decidió. Solo con sesión.
export const historialObra: Endpoint = {
  path: '/:id/historial',
  method: 'get',
  handler: async (req: PayloadRequest) => {
    if (!req.user)
      return Response.json(
        { error: 'Tu sesión terminó. Entra de nuevo al panel.' },
        { status: 401 },
      )
    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id)) return Response.json({ error: 'id inválido' }, { status: 400 })
    const { payload } = req

    const { docs, totalDocs } = await payload.findVersions({
      collection: 'obras',
      where: { parent: { equals: id } },
      sort: '-updatedAt',
      limit: MAX_VERSIONES,
      depth: 0,
      // INBAL-249: sin esto Payload omite las versiones guardadas mientras estuvo en la
      // papelera y al restaurarla el historial decía "Editó".
      trash: true,
      req,
      overrideAccess: false,
    })

    const actual = docs[0]?.version
    const preparan =
      actual?.revision === 'enviada' || actual?.revision === 'rechazada'
        ? participantesDeRevision(actual)
        : []
    const autores = [
      ...new Set(
        [...docs.map((v) => idDe(v.version.editadoPor)), ...preparan.map((p) => idDe(p.id))].filter(
          (a) => a !== null,
        ),
      ),
    ]
    // Con permisos de sistema: un editor no puede leer usuarios, pero sí saber quién editó
    // la obra. Solo sale el nombre, igual que en la galería; nunca el correo completo.
    const { docs: usuarios } = await payload.find({
      collection: 'users',
      where: { id: { in: autores } },
      limit: autores.length,
      depth: 0,
      overrideAccess: true,
    })
    const nombres = new Map(
      usuarios.map((u) => [u.id, u.nombre || u.email.split('@')[0]] as [number, string]),
    )

    const cambios = armarHistorial(docs, nombres, totalDocs >= MAX_VERSIONES)
    const prepararon: Preparo[] = preparan.map((p) => ({
      nombre: nombres.get(Number(p.id)) ?? 'Usuario eliminado',
      como: p.como,
    }))
    return Response.json({ cambios, total: totalDocs, prepararon })
  },
}
