import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  PayloadRequest,
  Where,
} from 'payload'

import { campoVisible, etiquetaObra, mostrarValor } from '../lib/campos-obra'
import type { Propuesta } from '../endpoints/revision-obra'

type Obra = Record<string, unknown>
type Estado = 'aprobada' | 'rechazada' | 'retirada'

export type Evento =
  | { tipo: 'nuevo'; accion: 'creo' | 'publico' | 'oculto' | 'papelera' | 'restauro'; resumen?: string }
  | { tipo: 'edicion'; resumen: string }
  | { tipo: 'pendiente'; resumen: string }
  | { tipo: 'actualizar'; resumen: string }
  | { tipo: 'decision'; estado: Estado }

const SIN_REGISTRO = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'busqueda',
  'editadoPor',
  'revision',
  'revisionMotivo',
  'propuesta',
  'revisionAutores',
])

// Las relaciones llegan pobladas o como id según la profundidad de la consulta.
const plano = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(plano)
  if (v && typeof v === 'object' && 'id' in v) return (v as { id: unknown }).id
  return v ?? null
}

const distintos = (doc: Obra, previo: Obra) =>
  Object.keys(doc).filter(
    (c) => !SIN_REGISTRO.has(c) && JSON.stringify(plano(doc[c])) !== JSON.stringify(plano(previo[c])),
  )

const resumenPropuesta = (doc: Obra) => {
  const propuesta = doc.propuesta as Propuesta | null | undefined
  if (!propuesta) return 'Obra nueva para publicar'
  return Object.entries(propuesta.cambios)
    .filter(([c]) => campoVisible(c))
    .map(([c, v]) =>
      c === 'imagen'
        ? `Imagen reemplazada (${mostrarValor(propuesta.base[c])} → ${mostrarValor(v)})`
        : `${etiquetaObra(c)}: ${mostrarValor(propuesta.base[c])} → ${mostrarValor(v)}`,
    )
    .join('\n')
}

// Qué registrar de un guardado. Sin persona con sesión o sin diferencias no hay evento.
export function eventoDeObra(
  operacion: 'create' | 'update',
  doc: Obra,
  previo: Obra,
): Evento | null {
  if (operacion === 'create') return { tipo: 'nuevo', accion: 'creo' }
  // INBAL-249: mandar a la papelera también la oculta; se registra como lo que es.
  if (doc.deletedAt && !previo.deletedAt) return { tipo: 'nuevo', accion: 'papelera' }
  if (!doc.deletedAt && previo.deletedAt) return { tipo: 'nuevo', accion: 'restauro' }
  // INBAL-322: publicar u ocultar una obra con cambios por aprobar se registra a nombre de
  // quien lo hizo; la propuesta pendiente sigue siendo de quien la preparó.
  const visible = Boolean(doc.publicada) !== Boolean(previo.publicada)
  if (visible && (doc.revision ?? null) === (previo.revision ?? null)) {
    return { tipo: 'nuevo', accion: doc.publicada ? 'publico' : 'oculto' }
  }
  if (doc.revision === 'enviada') {
    if (previo.revision !== 'enviada') return { tipo: 'pendiente', resumen: resumenPropuesta(doc) }
    return JSON.stringify(doc.propuesta) === JSON.stringify(previo.propuesta)
      ? null
      : { tipo: 'actualizar', resumen: resumenPropuesta(doc) }
  }
  if (previo.revision === 'enviada') {
    const estado = doc.revision === 'aprobada' || doc.revision === 'rechazada' ? doc.revision : null
    return { tipo: 'decision', estado: estado ?? 'retirada' }
  }
  if (visible) return { tipo: 'nuevo', accion: doc.publicada ? 'publico' : 'oculto' }
  const campos = distintos(doc, previo)
  if (!campos.length) return null
  const visibles = campos.filter(campoVisible)
  return { tipo: 'edicion', resumen: (visibles.length ? visibles : campos).map(etiquetaObra).join(', ') }
}

const quien = (req: PayloadRequest) => {
  const u = req.user as { id: number; nombre?: string | null; email?: string } | null
  return { id: u?.id, nombre: u?.nombre || u?.email || null }
}

// Dentro de la misma transacción (req): si la bitácora falla, el cambio tampoco se guarda.
export const registrarEnBitacora: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  // Los importadores se quedan fuera: la carga del catálogo serían decenas de miles de filas.
  if (!req.user || (operation !== 'create' && operation !== 'update')) return doc
  const evento = eventoDeObra(operation, doc, previousDoc ?? {})
  if (!evento) return doc
  // La carga de Excel deja un solo registro con su resultado; por obra solo lo que queda
  // pendiente de aprobar, para que la decisión se anote donde siempre.
  if (req.context?.importacion && (evento.tipo === 'nuevo' || evento.tipo === 'edicion')) return doc

  const { payload } = req
  const yo = quien(req)
  const pendientes: Where = {
    and: [{ obra: { equals: doc.id } }, { estado: { equals: 'pendiente' } }],
  }
  if (evento.tipo === 'actualizar') {
    await payload.update({
      collection: 'bitacora',
      where: pendientes,
      data: { resumen: evento.resumen, cambios: doc.propuesta },
      req,
    })
  } else if (evento.tipo === 'decision') {
    await payload.update({
      collection: 'bitacora',
      where: pendientes,
      data: {
        estado: evento.estado,
        motivo: doc.revisionMotivo,
        decidio: yo.id,
        decidioNombre: yo.nombre,
        decidioEn: new Date().toISOString(),
      },
      req,
    })
  } else {
    await payload.create({
      collection: 'bitacora',
      data: {
        accion:
          evento.tipo === 'nuevo' ? evento.accion : evento.tipo === 'edicion' ? 'edito' : 'envio',
        estado: evento.tipo === 'pendiente' ? 'pendiente' : undefined,
        obra: doc.id,
        obraTitulo: (previousDoc?.titulo as string) || doc.titulo,
        // Sin No. SIGROPAM va su No. de Pago en Especie (INBAL-330).
        sigropam: doc.sigropam || doc.clavePublica,
        usuario: yo.id,
        usuarioNombre: yo.nombre,
        resumen: 'resumen' in evento ? evento.resumen : undefined,
        cambios: evento.tipo === 'pendiente' ? doc.propuesta : undefined,
      },
      req,
    })
  }
  return doc
}

export const registrarBorrado: CollectionAfterDeleteHook = async ({ doc, req }) => {
  if (!req.user) return doc
  const yo = quien(req)
  await req.payload.create({
    collection: 'bitacora',
    data: {
      accion: 'borro',
      obraTitulo: doc.titulo,
      sigropam: doc.sigropam || doc.clavePublica,
      usuario: yo.id,
      usuarioNombre: yo.nombre,
    },
    req,
  })
  return doc
}
