'use client'

// INBAL-321: recuerda el listado de /obras y regresa a él desde la ficha.
// Todo ocurre en el navegador: la ficha sigue siendo estática (ISR) y el servidor no
// necesita saber de dónde llega el visitante. Ver lib/volver-obras.ts.
import Link from 'next/link'
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'

import {
  RUTA_OBRAS,
  destinoVolver,
  guardarListado,
  marcarRegreso,
  tomarRegreso,
} from '@/lib/volver-obras'

const almacen = () => window.sessionStorage

// En el listado: guarda su URL y la altura de la página mientras el visitante la recorre.
// Si se llegó con "Volver a Obras", regresa a la altura en que estaba.
export function RecordarListado({ ruta }: { ruta: string }) {
  useEffect(() => {
    const y = tomarRegreso(almacen(), ruta)
    // "instant": el html tiene scroll-behavior: smooth y no se quiere ver el recorrido.
    if (y !== null) window.scrollTo({ top: y, behavior: 'instant' })

    const guardar = () => {
      // Al salir hacia una ficha, Next cambia la URL y sube la página antes de desmontar
      // el listado: ese desplazamiento ya no es del listado y no se guarda.
      if (window.location.pathname !== RUTA_OBRAS) return
      guardarListado(almacen(), ruta, window.scrollY)
    }
    guardar()
    let marco = 0
    const alDesplazar = () => {
      cancelAnimationFrame(marco)
      marco = requestAnimationFrame(guardar)
    }
    window.addEventListener('scroll', alDesplazar, { passive: true })
    return () => {
      cancelAnimationFrame(marco)
      window.removeEventListener('scroll', alDesplazar)
    }
  }, [ruta])
  return null
}

const sinSuscripcion = () => () => {}

// En la ficha: el servidor (y la caché) siempre pintan /obras; en el navegador el enlace
// cambia al último listado de esta pestaña, si lo hay. Lo usan el botón "Volver a Obras" y
// el enlace "Obras" de las migas.
export function VolverAObras({
  className,
  children = '← Volver a Obras',
}: {
  className?: string
  children?: ReactNode
}) {
  const destino = useSyncExternalStore(
    sinSuscripcion,
    () => destinoVolver(almacen()),
    () => RUTA_OBRAS,
  )
  return (
    <Link
      className={className}
      href={destino}
      // El listado restaura su altura (RecordarListado); sin listado guardado sube al inicio.
      scroll={false}
      onClick={() => marcarRegreso(almacen())}
    >
      {children}
    </Link>
  )
}
