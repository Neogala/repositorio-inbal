'use client'

// Término de catálogo en la ficha de una obra (INBAL-326). Si el valor elegido está inactivo
// en su catálogo, lo marca «Inactivo» junto al campo: la obra lo conserva y se puede guardar
// sin cambiarlo. Es solo del panel; el sitio público muestra el dato sin etiqueta.
import { RelationshipField, useField } from '@payloadcms/ui'
import type { RelationshipFieldClientProps } from 'payload'
import { useEffect, useState } from 'react'

const idDe = (v: unknown) =>
  v && typeof v === 'object'
    ? ((v as { id?: unknown; value?: unknown }).id ?? (v as { value?: unknown }).value)
    : v

export function CampoTermino(props: RelationshipFieldClientProps) {
  const { path, field } = props
  const { value } = useField({ path })
  const id = idDe(value)
  const coleccion = Array.isArray(field.relationTo) ? null : field.relationTo
  const [inactivo, setInactivo] = useState<{ id: unknown; si: boolean } | null>(null)

  useEffect(() => {
    if (id == null || !coleccion) return
    const control = new AbortController()
    fetch(`/api/${coleccion}/${id}?depth=0&select[activo]=true`, {
      credentials: 'include',
      signal: control.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ activo?: boolean | null }>) : null))
      .then((t) => setInactivo({ id, si: t?.activo === false }))
      .catch(() => {})
    return () => control.abort()
  }, [id, coleccion])

  const marcar = id != null && inactivo?.id === id && inactivo.si
  return (
    <div className="inbal-termino" data-inactivo={marcar || undefined}>
      <RelationshipField {...props} />
      {marcar && (
        <p className="inbal-termino__aviso" role="note">
          <span className="inbal-pill inbal-pill--off">Inactivo</span>
          Ya no se puede asignar a otras obras. Esta ficha lo conserva y puedes guardar otros
          cambios sin sustituirlo.
        </p>
      )}
    </div>
  )
}
