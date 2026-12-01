'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import styles from './ficha.module.css'

// Obras relacionadas: se desliza con el dedo o la rueda, y en cualquier pantalla con las
// flechas anterior y siguiente, que se desactivan en cada extremo.
export function CarruselRelacionadas({ children }: { children: React.ReactNode }) {
  const pista = useRef<HTMLDivElement>(null)
  const [extremos, setExtremos] = useState({ inicio: true, fin: true })

  const medir = useCallback(() => {
    const el = pista.current
    if (!el) return
    setExtremos({
      inicio: el.scrollLeft <= 1,
      fin: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    })
  }, [])

  useEffect(() => {
    const el = pista.current
    if (!el) return
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(el)
    return () => observador.disconnect()
  }, [medir])

  function mover(dir: 1 | -1) {
    const el = pista.current
    if (!el) return
    // Casi una pantalla del carrusel, para que la última tarjeta visible quede a la vista.
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' })
  }

  const sinFlechas = extremos.inicio && extremos.fin

  return (
    <div className={styles.carruselMarco}>
      {!sinFlechas && (
        <div className={styles.flechas}>
          <button
            type="button"
            onClick={() => mover(-1)}
            disabled={extremos.inicio}
            aria-label="Ver obras relacionadas anteriores"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => mover(1)}
            disabled={extremos.fin}
            aria-label="Ver obras relacionadas siguientes"
          >
            ›
          </button>
        </div>
      )}
      <div ref={pista} className={styles.carrusel} onScroll={medir}>
        {children}
      </div>
    </div>
  )
}
