'use client'

// INBAL-327: filtro desplegable de Autor en la galería de Obras. Son miles de autores: el
// desplegable busca en el catálogo mientras se escribe (20 a la vez) en lugar de cargarlos
// todos. Combobox con lista de opciones (patrón ARIA): flechas, Enter y Escape.
import { useEffect, useId, useRef, useState } from 'react'

import type { AutorGaleria } from '@/lib/filtros-galeria'
import { normalizar } from '@/lib/normalizar'

type Termino = { id: number; nombre: string; activo?: boolean | null }

const LIMITE = 20

// Mismo criterio que el buscador de catálogos: nombre tal cual, sin acentos o en variantes.
export function urlAutores(texto: string): string {
  const p = new URLSearchParams({ limit: String(LIMITE), sort: 'nombre', depth: '0' })
  p.set('select[nombre]', 'true')
  p.set('select[activo]', 'true')
  const q = texto.trim()
  if (q) {
    p.set('where[or][0][nombre][like]', q)
    p.set('where[or][1][nombreNormal][like]', normalizar(q))
    p.set('where[or][2][busqueda][like]', normalizar(q))
  }
  return `/api/autores?${p}`
}

export function FiltroAutor({
  autor,
  alElegir,
}: {
  autor: AutorGaleria | null
  alElegir: (a: AutorGaleria | null) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [opciones, setOpciones] = useState<Termino[]>([])
  const [hayMas, setHayMas] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [activa, setActiva] = useState(0)
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const id = useId()
  const lista = `${id}-lista`

  // Búsqueda remota con una pausa breve entre teclas.
  useEffect(() => {
    if (!abierto) return
    const control = new AbortController()
    const t = setTimeout(() => {
      setCargando(true)
      fetch(urlAutores(texto), { credentials: 'include', signal: control.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((r: { docs: Termino[]; hasNextPage: boolean }) => {
          setOpciones(r.docs)
          setHayMas(r.hasNextPage)
          setActiva(0)
          setCargando(false)
        })
        .catch(() => !control.signal.aborted && setCargando(false))
    }, 200)
    return () => {
      clearTimeout(t)
      control.abort()
    }
  }, [abierto, texto])

  useEffect(() => {
    if (!abierto) return
    entrada.current?.focus()
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('pointerdown', fuera)
    return () => document.removeEventListener('pointerdown', fuera)
  }, [abierto])

  // "Todos los autores" va primero, como en los chips.
  const elementos: (Termino | null)[] = [null, ...opciones]

  function cerrar() {
    setAbierto(false)
    setTexto('')
    boton.current?.focus()
  }
  function elegir(t: Termino | null) {
    alElegir(t ? { id: t.id, nombre: t.nombre } : null)
    cerrar()
  }

  function alTeclear(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiva((i) => Math.min(i + 1, elementos.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiva((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (activa < elementos.length) elegir(elementos[activa])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cerrar()
    }
  }

  return (
    <div className="inbal-autor" ref={caja}>
      <button
        ref={boton}
        type="button"
        className="inbal-select inbal-autor__boton"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        data-activo={autor ? true : undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        <span className="inbal-oculto">Filtrar por autor: </span>
        {autor ? autor.nombre || 'Autor elegido' : 'Todos los autores'}
      </button>
      {autor && !abierto && (
        <button
          type="button"
          className="inbal-autor__quitar"
          aria-label={`Quitar el filtro de autor ${autor.nombre}`}
          onClick={() => alElegir(null)}
        >
          ×
        </button>
      )}
      {abierto && (
        <div className="inbal-autor__panel">
          <input
            ref={entrada}
            type="search"
            role="combobox"
            aria-label="Buscar autor"
            aria-expanded="true"
            aria-controls={lista}
            aria-autocomplete="list"
            aria-activedescendant={`${id}-op-${activa}`}
            placeholder="Escribe un apellido o nombre"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alTeclear}
          />
          <ul id={lista} role="listbox" aria-label="Autores" aria-busy={cargando}>
            {elementos.map((t, i) => (
              <li
                key={t?.id ?? 'todos'}
                id={`${id}-op-${i}`}
                role="option"
                aria-selected={(t?.id ?? null) === (autor?.id ?? null)}
                data-activa={i === activa ? true : undefined}
                onPointerEnter={() => setActiva(i)}
                onClick={() => elegir(t)}
              >
                {t ? t.nombre : 'Todos los autores'}
                {t?.activo === false && <small> (inactivo)</small>}
              </li>
            ))}
          </ul>
          <p className="inbal-autor__nota" aria-live="polite">
            {cargando
              ? 'Buscando…'
              : opciones.length === 0
                ? texto.trim()
                  ? 'Ningún autor coincide.'
                  : 'No hay autores en el catálogo.'
                : hayMas
                  ? `Primeros ${LIMITE}: escribe para acotar.`
                  : ''}
          </p>
        </div>
      )}
    </div>
  )
}
