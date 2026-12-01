'use client'
// Encabezado de cada campo personalizado de la ficha (INBAL-334): su nombre o, mientras se
// escribe, "Campo personalizado N".
import { useRowLabel } from '@payloadcms/ui'

export function EtiquetaCampoPersonalizado() {
  const { data, rowNumber } = useRowLabel<{ nombre?: string }>()
  const nombre = data?.nombre?.trim()
  return <span>{nombre || `Campo personalizado ${(rowNumber ?? 0) + 1}`}</span>
}
