'use client'

import { useSyncExternalStore } from 'react'

// Etiqueta del atajo del buscador: ⌘K en Mac (y iPhone/iPad), Ctrl K en Windows y Linux.
// El servidor no sabe el sistema: pinta ⌘K y el navegador lo corrige al hidratar, sin error.
const sinCambios = () => () => {}

const esMac = () => {
  const n = navigator as Navigator & { userAgentData?: { platform?: string } }
  return /mac|iphone|ipad|ipod/i.test(n.userAgentData?.platform || n.platform || n.userAgent)
}

export function AtajoBuscar() {
  const mac = useSyncExternalStore(sinCambios, esMac, () => true)
  return <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
}
