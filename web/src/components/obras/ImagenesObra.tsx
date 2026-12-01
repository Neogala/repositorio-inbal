'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'

import type { ImagenFicha } from '@/lib/obras'
import { VisorObra } from './VisorObra'
import styles from './ficha.module.css'

// Visor de la ficha; con varias imágenes agrega miniaturas para cambiar entre ellas.
// "Pantalla completa" usa la del navegador cuando existe y, donde no (iPhone), cubre la
// ventana; en ambos casos se conserva el acercamiento y se sale con el botón o con Esc.
export function ImagenesObra({
  imagenes,
  sinOptimizar,
}: {
  imagenes: ImagenFicha[]
  sinOptimizar?: boolean
}) {
  const [actual, setActual] = useState(0)
  const [completa, setCompleta] = useState(false)
  const marco = useRef<HTMLDivElement>(null)
  const imagen = imagenes[actual]

  function salir() {
    setCompleta(false)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }

  function entrar() {
    setCompleta(true)
    // Sin pantalla completa del navegador basta la capa que cubre la ventana.
    marco.current?.requestFullscreen?.().catch(() => {})
  }

  useEffect(() => {
    if (!completa) return
    // Salir con Esc del navegador o con el gesto del sistema también cierra la capa.
    const alCambiar = () => {
      if (!document.fullscreenElement) setCompleta(false)
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setCompleta(false)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
    const desplazamiento = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('fullscreenchange', alCambiar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.body.style.overflow = desplazamiento
      document.removeEventListener('fullscreenchange', alCambiar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [completa])

  return (
    <>
      <div
        ref={marco}
        className={styles.marco}
        data-completa={completa}
        role={completa ? 'dialog' : undefined}
        aria-modal={completa || undefined}
        aria-label={completa ? `Imagen en pantalla completa: ${imagen.alt}` : undefined}
      >
        <VisorObra key={imagen.src} {...imagen} sinOptimizar={sinOptimizar} />
        <button
          type="button"
          className={styles.pantallaCompleta}
          onClick={completa ? salir : entrar}
          aria-pressed={completa}
        >
          {completa ? 'Salir de pantalla completa' : 'Pantalla completa'}
        </button>
      </div>
      {imagenes.length > 1 && (
        <div className={styles.miniaturas} role="group" aria-label="Imágenes de la obra">
          {imagenes.map((m, i) => (
            <button
              key={m.src}
              type="button"
              aria-label={`Ver imagen ${i + 1} de ${imagenes.length}`}
              aria-pressed={i === actual}
              onClick={() => setActual(i)}
            >
              <Image src={m.miniatura} alt="" width={72} height={72} unoptimized={sinOptimizar} />
            </button>
          ))}
        </div>
      )}
    </>
  )
}
