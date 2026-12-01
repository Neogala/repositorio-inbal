'use client'

// Buscador global del panel (⌘K / Ctrl+K): obras, imágenes y acciones rápidas.
import { useAuth } from '@payloadcms/ui'
import { esSuperadmin } from '@/access/roles'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { normalizar } from '@/lib/normalizar'
import { AtajoBuscar } from './AtajoBuscar'

type Resultado = {
  grupo: string
  titulo: string
  detalle?: string
  imagen?: string | null
  // Una acción fija del menú (ir) o un resultado de búsqueda (href, se navega al elegir).
  ir?: () => void
  href?: string
}

export function BuscadorGlobal() {
  const router = useRouter()
  const { user, permissions } = useAuth<{ rol?: string | null }>()
  // INBAL-323: las acciones de alta solo para quien las puede completar.
  const crea = (coleccion: 'obras' | 'media') =>
    Boolean((permissions?.collections?.[coleccion] as { create?: boolean } | undefined)?.create)
  const [abierto, setAbierto] = useState(false)
  const [q, setQ] = useState('')
  const [encontrados, setEncontrados] = useState<Resultado[]>([])
  const [activo, setActivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)

  const cerrar = () => {
    setAbierto(false)
    setQ('')
    setEncontrados([])
    setActivo(0)
  }
  const navegar = (url: string) => {
    cerrar()
    router.push(url)
  }
  const elegir = (r: Resultado) => (r.href ? navegar(r.href) : r.ir?.())

  const acciones: Resultado[] = [
    ...(crea('obras')
      ? [
          {
            grupo: 'Acciones',
            titulo: 'Nueva obra',
            ir: () => navegar('/admin/collections/obras/create'),
          },
        ]
      : []),
    ...(crea('media')
      ? [
          {
            grupo: 'Acciones',
            titulo: 'Subir imagen',
            ir: () => navegar('/admin/collections/media/create'),
          },
        ]
      : []),
    { grupo: 'Ir a', titulo: 'Inicio', ir: () => navegar('/admin') },
    { grupo: 'Ir a', titulo: 'Obras', ir: () => navegar('/admin/collections/obras') },
    {
      grupo: 'Ir a',
      titulo: 'Obras sin imagen',
      ir: () => navegar('/admin/collections/obras?estado=sin-imagen'),
    },
    { grupo: 'Ir a', titulo: 'Imágenes', ir: () => navegar('/admin/collections/media') },
    ...(esSuperadmin(user)
      ? [{ grupo: 'Ir a', titulo: 'Usuarios', ir: () => navegar('/admin/collections/users') }]
      : []),
    {
      grupo: 'Ir a',
      titulo: 'Ver el sitio',
      ir: () => {
        cerrar()
        window.open('/', '_blank', 'noopener')
      },
    },
  ]

  const accionesFiltradas = q.trim()
    ? acciones.filter((a) => normalizar(a.titulo).includes(normalizar(q)))
    : acciones
  const lista = [...encontrados, ...accionesFiltradas]

  // ⌘K / Ctrl+K abre; Esc cierra.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setAbierto((a) => !a)
      } else if (e.key === 'Escape') cerrar()
    }
    // La lupa de la barra del celular lo abre con este evento.
    const abrir = () => setAbierto(true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('inbal:buscar', abrir)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('inbal:buscar', abrir)
    }
  }, [])

  useEffect(() => {
    if (!abierto) return
    const t = setTimeout(() => entrada.current?.focus(), 30)
    return () => clearTimeout(t)
  }, [abierto])

  // Búsqueda en obras e imágenes con una pausa breve.
  useEffect(() => {
    const termino = q.trim()
    if (!abierto || termino.length < 2) return
    let vigente = true
    const t = setTimeout(async () => {
      const opciones = { credentials: 'include' as const }
      const [obras, imagenes] = await Promise.all([
        fetch(
          // También por No. de Pago en Especie (INBAL-330), que no va en `busqueda`.
          `/api/obras?limit=6&depth=1&where[or][0][busqueda][like]=${encodeURIComponent(normalizar(termino))}&where[or][1][pagoEspecie][like]=${encodeURIComponent(termino)}`,
          opciones,
        ).then((r) => r.json()),
        fetch(
          `/api/media?limit=3&depth=0&where[filename][like]=${encodeURIComponent(termino)}`,
          opciones,
        ).then((r) => r.json()),
      ])
      if (!vigente) return
      setEncontrados([
        ...obras.docs.map(
          (o: {
            id: number
            titulo: string
            autor: string
            imagen?: { sizes?: { miniatura?: { url?: string } } }
          }) => ({
            grupo: 'Obras',
            titulo: o.titulo,
            detalle: o.autor,
            imagen:
              o.imagen && typeof o.imagen === 'object' ? o.imagen.sizes?.miniatura?.url : null,
            href: `/admin/collections/obras/${o.id}`,
          }),
        ),
        ...imagenes.docs.map(
          (m: {
            id: number
            filename: string
            alt: string
            sizes?: { miniatura?: { url?: string } }
          }) => ({
            grupo: 'Imágenes',
            titulo: m.filename,
            detalle: m.alt,
            imagen: m.sizes?.miniatura?.url,
            href: `/admin/collections/media/${m.id}`,
          }),
        ),
      ])
      setActivo(0)
    }, 200)
    return () => {
      vigente = false
      clearTimeout(t)
    }
  }, [q, abierto])

  return (
    <>
      <button
        type="button"
        className="inbal-menu__link inbal-menu__buscar"
        onClick={() => setAbierto(true)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="inbal-menu__icono">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        Buscar
        <AtajoBuscar />
      </button>

      {/* En un portal: el menú de Payload usa transform y atraparía el position: fixed. */}
      {abierto &&
        createPortal(
          <div
            className="inbal-paleta"
            role="dialog"
            aria-modal="true"
            aria-label="Buscar en el panel"
            onClick={cerrar}
          >
            <div className="inbal-paleta__caja" onClick={(e) => e.stopPropagation()}>
              <div className="inbal-paleta__entrada">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  ref={entrada}
                  value={q}
                  placeholder="Busca obras, imágenes o acciones…"
                  aria-label="Buscar"
                  onChange={(e) => {
                    setQ(e.target.value)
                    setActivo(0)
                    if (e.target.value.trim().length < 2) setEncontrados([])
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') cerrar()
                    else if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      setActivo((a) => Math.min(lista.length - 1, a + 1))
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault()
                      setActivo((a) => Math.max(0, a - 1))
                    } else if (e.key === 'Enter' && lista[activo]) elegir(lista[activo])
                  }}
                />
                <kbd>Esc</kbd>
              </div>
              <ul className="inbal-paleta__lista" role="listbox">
                {lista.length === 0 && <li className="inbal-paleta__vacio">Sin resultados</li>}
                {lista.map((r, i) => (
                  <li key={`${r.grupo}-${r.titulo}-${i}`}>
                    {(i === 0 || lista[i - 1].grupo !== r.grupo) && (
                      <p className="inbal-paleta__grupo">{r.grupo}</p>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === activo}
                      className="inbal-paleta__item"
                      onMouseEnter={() => setActivo(i)}
                      onClick={() => elegir(r)}
                    >
                      {r.imagen !== undefined && (
                        <span className="inbal-paleta__mini">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {r.imagen && <img src={r.imagen} alt="" />}
                        </span>
                      )}
                      <span>
                        <b>{r.titulo}</b>
                        {r.detalle && <small>{r.detalle}</small>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="inbal-paleta__pie">↑ ↓ para moverte · Enter para abrir</p>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
