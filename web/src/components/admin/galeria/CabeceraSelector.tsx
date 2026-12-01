'use client'

// Cabecera de las galerías cuando se abren como selector ("Elegir existente"):
// deja claro qué se está eligiendo y cómo cerrar.
import { useListDrawerContext, useModal } from '@payloadcms/ui'
import { useEffect } from 'react'

export function CabeceraSelector({ titulo, ayuda }: { titulo: string; ayuda: string }) {
  const { drawerSlug } = useListDrawerContext()
  const { closeModal } = useModal()
  const cerrar = () => drawerSlug && closeModal(drawerSlug)

  // Esc cierra el selector (y solo el selector, no el modal de abajo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !drawerSlug) return
      e.stopPropagation()
      closeModal(drawerSlug)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [drawerSlug, closeModal])

  return (
    <div className="inbal-selector">
      <div>
        <p className="inbal-selector__ceja">Seleccionar</p>
        <h2 className="inbal-selector__titulo">{titulo}</h2>
        <p className="inbal-selector__ayuda">{ayuda}</p>
      </div>
      <button type="button" className="inbal-selector__cerrar" onClick={cerrar}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
        Cerrar
        <kbd>Esc</kbd>
      </button>
    </div>
  )
}
