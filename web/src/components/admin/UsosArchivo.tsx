'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import type { Uso } from '@/endpoints/usos-media'

// Barra lateral de una imagen: en qué obras y páginas aparece, para saber qué se afecta
// antes de borrarla o reemplazarla.
export function UsosArchivo() {
  const { id } = useDocumentInfo()
  const [datos, setDatos] = useState<{ usos: Uso[]; total: number } | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!id) return
    const control = new AbortController()
    fetch(`/api/media/${id}/usos`, { credentials: 'include', signal: control.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setDatos)
      .catch((e) => (e as Error).name !== 'AbortError' && setError(true))
    return () => control.abort()
  }, [id])

  if (!id) return null
  return (
    <div className="inbal-usos">
      <p className="inbal-usos__titulo">Dónde se usa</p>
      {error ? (
        <p className="inbal-usos__nota">No se pudo consultar. Recarga la página.</p>
      ) : !datos ? (
        <p className="inbal-usos__nota">Buscando…</p>
      ) : datos.total === 0 ? (
        <p className="inbal-usos__nota">
          No aparece en ninguna obra ni página. Se puede borrar sin afectar el sitio.
        </p>
      ) : (
        <>
          <p className="inbal-usos__nota">
            {datos.total === 1 ? 'Aparece en 1 lugar' : `Aparece en ${datos.total} lugares`}. Si la
            borras, ahí se mostrará sin imagen.
          </p>
          <ul>
            {datos.usos.map((u) => (
              <li key={u.href + u.titulo}>
                <span>{u.donde}</span>
                <Link href={u.href}>{u.titulo}</Link>
              </li>
            ))}
          </ul>
          {datos.total > datos.usos.length && (
            <p className="inbal-usos__nota">y {datos.total - datos.usos.length} más.</p>
          )}
        </>
      )}
    </div>
  )
}
