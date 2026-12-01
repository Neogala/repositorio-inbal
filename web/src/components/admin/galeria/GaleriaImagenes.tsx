'use client'

// Vista de galería para la colección de imágenes (reemplaza la tabla de Payload).
import { SetStepNav, toast, useDocumentDrawer, useListDrawerContext } from '@payloadcms/ui'
import { useCallback, useEffect, useRef, useState } from 'react'

import { CabeceraSelector } from './CabeceraSelector'
import { EnlacePapelera } from './EnlacePapelera'
import { SubidaMasiva } from './SubidaMasiva'

type Imagen = {
  id: number
  alt: string
  filename?: string | null
  width?: number | null
  height?: number | null
  filesize?: number | null
  url?: string | null
  sizes?: { miniatura?: { url?: string | null } }
}

const POR_PAGINA = 30

const tamano = (b?: number | null) =>
  !b ? '' : b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} MB` : `${Math.round(b / 1000)} KB`

export function GaleriaImagenes() {
  // Dentro del selector "Elegir existente" de un campo de imagen, el clic elige la imagen.
  const { isInDrawer, onSelect } = useListDrawerContext()
  const [q, setQ] = useState('')
  const [qActiva, setQActiva] = useState('')
  const [imagenes, setImagenes] = useState<Imagen[]>([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [hayMas, setHayMas] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [editando, setEditando] = useState<number | 'nueva' | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const t = setTimeout(() => setQActiva(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const url = useCallback(
    (p: number) => {
      const filtro = qActiva
        ? `&where[or][0][filename][like]=${encodeURIComponent(qActiva)}&where[or][1][alt][like]=${encodeURIComponent(qActiva)}`
        : ''
      return `/api/media?limit=${POR_PAGINA}&page=${p}&sort=-updatedAt&depth=0${filtro}`
    },
    [qActiva],
  )

  useEffect(() => {
    let vigente = true
    fetch(url(1), { credentials: 'include' })
      .then((r) => r.json())
      .then((r) => {
        if (!vigente) return
        setImagenes(r.docs)
        setTotal(r.totalDocs)
        setHayMas(r.hasNextPage)
        setPagina(1)
        setCargando(false)
      })
      .catch(() => vigente && toast.error('No se pudieron cargar las imágenes.'))
    return () => {
      vigente = false
    }
  }, [url, version])

  async function cargarMas() {
    const r = await fetch(url(pagina + 1), { credentials: 'include' }).then((x) => x.json())
    setImagenes((prev) => [...prev, ...r.docs])
    setHayMas(r.hasNextPage)
    setPagina(pagina + 1)
  }

  return (
    <div className="inbal-galeria">
      {!isInDrawer && <SetStepNav nav={[{ label: 'Imágenes' }]} />}
      {isInDrawer && (
        <CabeceraSelector
          titulo="Elige la imagen de la obra"
          ayuda="Haz clic en una imagen para asignarla, o sube una nueva."
        />
      )}
      <header className="inbal-galeria__cabeza">
        <div>
          {!isInDrawer && <h1>Imágenes</h1>}
          <p>{cargando ? 'Cargando…' : `${total.toLocaleString('es-MX')} imágenes`}</p>
        </div>
        <div className="inbal-galeria__herramientas">
          <label className="inbal-buscar">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="inbal-oculto">Buscar imágenes</span>
            <input
              type="search"
              placeholder="Archivo o descripción"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {!isInDrawer && <SubidaMasiva alTerminar={() => setVersion((v) => v + 1)} />}
          <EnlacePapelera coleccion="media" />
          <button type="button" className="inbal-btn inbal-btn--primario" onClick={() => setEditando('nueva')}>
            + Subir imagen
          </button>
        </div>
      </header>

      {cargando ? (
        <div className="inbal-rejilla inbal-rejilla--imagenes">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="inbal-tarjeta inbal-tarjeta--cargando" />
          ))}
        </div>
      ) : imagenes.length === 0 ? (
        <div className="inbal-vacio">
          <b>No hay imágenes con esa búsqueda</b>
        </div>
      ) : (
        <div className="inbal-rejilla inbal-rejilla--imagenes">
          {imagenes.map((m) => (
            <article key={m.id} className="inbal-tarjeta">
              <button
                type="button"
                className="inbal-tarjeta__abrir"
                onClick={() =>
                  isInDrawer && onSelect
                    ? onSelect({ collectionSlug: 'media', doc: m, docID: String(m.id) })
                    : setEditando(m.id)
                }
                aria-label={`${isInDrawer ? 'Elegir' : 'Editar'} ${m.filename ?? 'imagen'}`}
              >
                <span className="inbal-tarjeta__imagen inbal-tarjeta__imagen--cuadrada">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.sizes?.miniatura?.url ?? m.url ?? ''} alt="" loading="lazy" />
                </span>
                <span className="inbal-tarjeta__cuerpo">
                  <b className="inbal-tarjeta__archivo">{m.filename}</b>
                  <small>{m.alt}</small>
                  <span className="inbal-tarjeta__meta">
                    <span>
                      {m.width}×{m.height}
                    </span>
                    <span>{tamano(m.filesize)}</span>
                  </span>
                </span>
              </button>
            </article>
          ))}
        </div>
      )}

      {hayMas && !cargando && (
        <div className="inbal-mas">
          <button type="button" className="inbal-btn" onClick={cargarMas}>
            Cargar más imágenes
          </button>
        </div>
      )}

      {editando !== null && (
        <EditorImagen
          key={String(editando)}
          id={editando === 'nueva' ? null : editando}
          alCerrar={() => setEditando(null)}
          alGuardar={(doc) => {
            setVersion((v) => v + 1)
            // Si se subió desde el selector, queda elegida de una vez.
            if (isInDrawer && onSelect && editando === 'nueva' && doc?.id)
              onSelect({ collectionSlug: 'media', doc, docID: String(doc.id) })
          }}
        />
      )}
    </div>
  )
}

function EditorImagen({
  id,
  alCerrar,
  alGuardar,
}: {
  id: number | null
  alCerrar: () => void
  alGuardar: (doc?: { id?: number | string } & Record<string, unknown>) => void
}) {
  const [Drawer, , { openDrawer, isDrawerOpen }] = useDocumentDrawer({ collectionSlug: 'media', id })
  const abierto = useRef(false)

  useEffect(() => {
    openDrawer()
  }, [openDrawer])

  useEffect(() => {
    if (isDrawerOpen) abierto.current = true
    else if (abierto.current) alCerrar()
  }, [isDrawerOpen, alCerrar])

  return (
    <Drawer
      onSave={({ doc }) => {
        alGuardar(doc)
      }}
      onDelete={() => {
        alGuardar()
        alCerrar()
      }}
    />
  )
}
