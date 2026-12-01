'use client'

import { useAuth, useListDrawerContext } from '@payloadcms/ui'
import Link from 'next/link'

// INBAL-249: acceso a la papelera desde la cabecera de Obras, Imágenes y Audios.
/** Botón a la papelera, solo para quien puede borrar en esa colección (no en selectores). */
export function EnlacePapelera({ coleccion }: { coleccion: 'obras' | 'media' | 'audios' }) {
  const { permissions } = useAuth()
  const { isInDrawer } = useListDrawerContext()
  const puede = Boolean(
    (permissions?.collections?.[coleccion] as { delete?: unknown } | undefined)?.delete,
  )
  if (!puede || isInDrawer) return null
  return (
    <Link className="inbal-btn" href={`/admin/collections/${coleccion}/trash`}>
      Papelera
    </Link>
  )
}
