'use client'

import { AtajoBuscar } from './AtajoBuscar'

// Campo del Inicio: abre el buscador global del panel, el mismo de ⌘K.
export function BuscarInicio() {
  return (
    <button
      type="button"
      className="inbal-inicio__buscar"
      onClick={() => window.dispatchEvent(new Event('inbal:buscar'))}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <span>Buscar obra por título, autor o No. SIGROPAM</span>
      <AtajoBuscar />
    </button>
  )
}
