'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import type { Cambio } from '@/endpoints/historial-obra'

const VISIBLES = 8

const formatoFecha = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Mexico_City',
})

// Barra lateral de una obra: quién hizo cada cambio, cuándo y si la publicó u ocultó.
// Cada renglón abre esa versión para compararla o restaurarla.
export function HistorialObra() {
  const { id, lastUpdateTime } = useDocumentInfo()
  const [datos, setDatos] = useState<{ cambios: Cambio[]; total: number } | null>(null)
  const [error, setError] = useState(false)

  // lastUpdateTime: vuelve a consultar después de guardar.
  useEffect(() => {
    if (!id) return
    const control = new AbortController()
    fetch(`/api/obras/${id}/historial`, { credentials: 'include', signal: control.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setDatos)
      .catch((e) => (e as Error).name !== 'AbortError' && setError(true))
    return () => control.abort()
  }, [id, lastUpdateTime])

  if (!id) return null
  return (
    <div className="inbal-usos inbal-usos--verde">
      <p className="inbal-usos__titulo">Últimos cambios</p>
      {error ? (
        <p className="inbal-usos__nota">No se pudo consultar. Recarga la página.</p>
      ) : !datos ? (
        <p className="inbal-usos__nota">Buscando…</p>
      ) : datos.total === 0 ? (
        <p className="inbal-usos__nota">Esta obra todavía no tiene cambios registrados.</p>
      ) : (
        <ul>
          {datos.cambios.slice(0, VISIBLES).map((c) => (
            <li key={c.id}>
              <span>
                {c.accion} · {formatoFecha.format(new Date(c.fecha))}
              </span>
              <Link href={`/admin/collections/obras/${id}/versions/${c.id}`}>
                {c.quien ?? 'Importación de datos'}
              </Link>
              {c.motivo && <small>{c.motivo}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
