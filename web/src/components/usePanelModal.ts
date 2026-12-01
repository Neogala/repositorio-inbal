'use client'

import { useEffect, useEffectEvent, type RefObject } from 'react'

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Panel lateral o modal: al abrir lleva el foco adentro y lo mantiene ahí con Tab;
// Escape lo cierra y al cerrar el foco regresa a donde estaba (el botón que lo abrió).
export function usePanelModal(
  abierto: boolean,
  panel: RefObject<HTMLElement | null>,
  cerrar: () => void,
) {
  const alCerrar = useEffectEvent(cerrar)

  useEffect(() => {
    if (!abierto) return
    const previo = document.activeElement as HTMLElement | null
    const enfocables = () => [...(panel.current?.querySelectorAll<HTMLElement>(ENFOCABLES) ?? [])]
    enfocables()[0]?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        alCerrar()
        return
      }
      if (e.key !== 'Tab') return
      const lista = enfocables()
      if (!lista.length) return
      const primero = lista[0]
      const ultimo = lista[lista.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previo?.focus()
    }
  }, [abierto, panel])
}
