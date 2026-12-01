'use client'

// INBAL-321: en la página completa de una obra, el enlace "← Obras" de las migas regresa a
// la galería como se dejó en esta pestaña (búsqueda, filtros, orden, páginas y altura).
// Sin listado guardado lleva a la galería sin filtros. Ver lib/volver-galeria.ts.
//
// Las migas son de Payload (un Link de Next con la ruta fija de la colección): aquí se
// cambia su destino en la página y se atiende el clic antes que el Link.
import { useFormModified } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { RUTA_GALERIA, destinoGaleria } from '@/lib/volver-galeria'

// Página completa de una obra o de una nueva; en el panel lateral la dirección es la galería.
const enPaginaDeObra = () => window.location.pathname.startsWith(`${RUTA_GALERIA}/`)

function enlaceAGaleria(objetivo: EventTarget | null): HTMLAnchorElement | null {
  const a = objetivo instanceof Element ? objetivo.closest('a') : null
  if (!a || !a.closest('.step-nav')) return null
  return new URL(a.href, window.location.href).pathname === RUTA_GALERIA ? a : null
}

export function useVolverGaleria() {
  const router = useRouter()
  const modificado = useFormModified()
  const conCambios = useRef(modificado)
  useEffect(() => {
    conCambios.current = modificado
  }, [modificado])

  useEffect(() => {
    if (!enPaginaDeObra()) return
    const destino = () => {
      try {
        return destinoGaleria(window.sessionStorage)
      } catch {
        return `${RUTA_GALERIA}?estado=todas`
      }
    }
    // El destino también en el enlace: abrir en otra pestaña o copiarlo lleva al listado.
    const ajustar = (a: HTMLAnchorElement | null) => {
      if (a && a.getAttribute('href') !== destino()) a.setAttribute('href', destino())
    }
    // Las migas se pintan después que el formulario (y se vuelven a pintar): se ajustan cada
    // vez que aparecen.
    const ajustarTodos = () =>
      document.querySelectorAll('.step-nav a').forEach((a) => ajustar(enlaceAGaleria(a)))
    ajustarTodos()
    const observador = new MutationObserver(ajustarTodos)
    observador.observe(document.body, { childList: true, subtree: true })

    const alApuntar = (e: Event) => ajustar(enlaceAGaleria(e.target))
    const alClic = (e: MouseEvent) => {
      const a = enlaceAGaleria(e.target)
      if (!a) return
      ajustar(a)
      // Con cambios sin guardar decide el aviso de Payload, que ya lee el destino del enlace.
      if (e.defaultPrevented || conCambios.current) return
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      e.stopPropagation()
      // La galería regresa sola a su altura; sin listado guardado empieza arriba.
      router.push(destino(), { scroll: false })
    }
    document.addEventListener('pointerover', alApuntar, true)
    document.addEventListener('focusin', alApuntar, true)
    document.addEventListener('click', alClic, true)
    return () => {
      observador.disconnect()
      document.removeEventListener('pointerover', alApuntar, true)
      document.removeEventListener('focusin', alApuntar, true)
      document.removeEventListener('click', alClic, true)
    }
  }, [router])
}
