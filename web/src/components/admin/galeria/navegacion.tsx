'use client'

// Navegación entre obras dentro del modal de edición ("Anterior / Siguiente").
// La galería provee el contexto; el control vive en la barra de guardado del modal.
// En la página completa de la obra no hay "Anterior / Siguiente", pero sí el regreso al
// listado.
import { useFormModified } from '@payloadcms/ui'
import { createContext, useContext, useEffect } from 'react'

import { useVolverGaleria } from './volver-galeria'

type Navegacion = {
  posicion: number
  total: number
  anterior: (() => void) | null
  siguiente: (() => void) | null
}

export const NavegacionObras = createContext<Navegacion | null>(null)

export function NavObra() {
  const nav = useContext(NavegacionObras)
  const modificado = useFormModified()
  // En la página completa de la obra, "← Obras" regresa al listado (INBAL-321).
  useVolverGaleria()

  const ir = (fn: (() => void) | null) => {
    if (!fn) return
    if (modificado && !window.confirm('Tienes cambios sin guardar. ¿Pasar a otra obra sin guardarlos?')) return
    fn()
  }

  // ⌥ ← y ⌥ → para moverse sin el mouse.
  useEffect(() => {
    if (!nav) return
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        ir(nav.anterior)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        ir(nav.siguiente)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  if (!nav) return null
  return (
    <div className="inbal-navobra" role="group" aria-label="Navegar entre obras">
      <button
        type="button"
        onClick={() => ir(nav.anterior)}
        disabled={!nav.anterior}
        aria-label="Obra anterior"
        title="Obra anterior (⌥ ←)"
      >
        ←
      </button>
      <span>
        {nav.posicion} de {nav.total}
      </span>
      <button
        type="button"
        onClick={() => ir(nav.siguiente)}
        disabled={!nav.siguiente}
        aria-label="Obra siguiente"
        title="Obra siguiente (⌥ →)"
      >
        →
      </button>
    </div>
  )
}
