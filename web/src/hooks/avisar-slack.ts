import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionConfig,
  GlobalAfterChangeHook,
  GlobalConfig,
  PayloadRequest,
} from 'payload'

// Avisa en el canal de Slack del proyecto cuando una persona crea, edita o borra algo
// desde el panel o la API. Los importadores escriben sin usuario y no avisan (una carga
// del Excel no inunda el canal). Solo con SLACK_WEBHOOK_URL; sin ella no hace nada.

const SITIO = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
const ENTORNO =
  process.env.VERCEL_TARGET_ENV || process.env.VERCEL_ENV || process.env.NODE_ENV || 'local'

type Documento = Record<string, unknown> & { id?: number | string }

function quien(req: PayloadRequest): string | null {
  const usuario = req.user as { nombre?: string; email?: string } | null | undefined
  if (!usuario) return null
  return usuario.nombre || usuario.email || 'alguien'
}

function etiqueta(labels: CollectionConfig['labels'] | GlobalConfig['label'], respaldo: string) {
  const valor = labels && typeof labels === 'object' && 'singular' in labels ? labels.singular : labels
  if (typeof valor === 'string') return valor
  if (valor && typeof valor === 'object' && 'es' in valor) return String(valor.es)
  return respaldo
}

function titulo(doc: Documento, campo?: string): string {
  const valor = (campo && doc[campo]) || doc.filename || doc.email || `#${doc.id}`
  // Sin No. SIGROPAM, la obra se identifica por su No. de Pago en Especie (INBAL-330).
  const sigropam = doc.sigropam
    ? ` (SIGROPAM ${doc.sigropam})`
    : doc.clavePublica
      ? ` (${doc.clavePublica})`
      : ''
  return `${String(valor)}${sigropam}`
}

export async function avisarSlack(texto: string) {
  const url = process.env.SLACK_WEBHOOK_URL
  if (!url) return
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `[${ENTORNO}] ${texto}` }),
      // Un Slack lento o caído nunca debe frenar ni romper el guardado.
      signal: AbortSignal.timeout(3000),
    })
  } catch {
    // Se pierde el aviso, no el cambio.
  }
}

export function conAvisoSlack(coleccion: CollectionConfig): CollectionConfig {
  const nombre = etiqueta(coleccion.labels, coleccion.slug)
  const campo = coleccion.admin?.useAsTitle
  const enlace = (id: Documento['id']) => `${SITIO}/admin/collections/${coleccion.slug}/${id}`

  const alGuardar: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
    const persona = quien(req)
    if (persona) {
      const accion = operation === 'create' ? 'creó' : 'editó'
      await avisarSlack(`${persona} ${accion} ${nombre}: ${titulo(doc, campo)} ${enlace(doc.id)}`)
    }
    return doc
  }

  const alBorrar: CollectionAfterDeleteHook = async ({ doc, req }) => {
    const persona = quien(req)
    if (persona) await avisarSlack(`${persona} borró ${nombre}: ${titulo(doc, campo)}`)
    return doc
  }

  return {
    ...coleccion,
    hooks: {
      ...coleccion.hooks,
      afterChange: [...(coleccion.hooks?.afterChange ?? []), alGuardar],
      afterDelete: [...(coleccion.hooks?.afterDelete ?? []), alBorrar],
    },
  }
}

export function globalConAvisoSlack(global: GlobalConfig): GlobalConfig {
  const nombre = etiqueta(global.label, global.slug)

  const alGuardar: GlobalAfterChangeHook = async ({ doc, req }) => {
    const persona = quien(req)
    if (persona) await avisarSlack(`${persona} editó ${nombre} ${SITIO}/admin/globals/${global.slug}`)
    return doc
  }

  return {
    ...global,
    hooks: { ...global.hooks, afterChange: [...(global.hooks?.afterChange ?? []), alGuardar] },
  }
}
