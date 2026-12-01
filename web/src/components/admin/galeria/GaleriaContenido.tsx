'use client'

// Galerías del panel para Acervos y Curadurías, con el mismo estilo que Obras.
import { SetStepNav, toast, useAuth, useDocumentDrawer, useListDrawerContext } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'

import { CabeceraSelector } from './CabeceraSelector'
import { claveDeAcervo, type AcervoConClave } from '@/lib/claves-acervo'

type Doc = {
  id: number
  [k: string]: unknown
}

type Config = {
  coleccion: 'acervos' | 'curadurias'
  titulo: string
  singular: string
  campoTitulo: string
  subtitulo: (d: Doc) => string
  imagen: (d: Doc) => string | null
  etiqueta?: (d: Doc) => { texto: string; tono: 'ok' | 'off' | 'aviso' } | null
}

const mini = (m: unknown): string | null => {
  if (!m || typeof m !== 'object') return null
  const x = m as { url?: string; sizes?: { miniatura?: { url?: string } } }
  return x.sizes?.miniatura?.url ?? x.url ?? null
}

function Galeria({ coleccion, titulo, singular, campoTitulo, subtitulo, imagen, etiqueta }: Config) {
  const { isInDrawer, onSelect } = useListDrawerContext()
  const [docs, setDocs] = useState<Doc[]>([])
  const [cargando, setCargando] = useState(true)
  const [editando, setEditando] = useState<number | 'nueva' | null>(null)
  const [version, setVersion] = useState(0)
  // INBAL-323: el alta solo se ofrece a quien la puede completar (Contenidos y
  // Superadministrador); para los demás es una vista de consulta. El servidor lo valida aparte.
  const { permissions } = useAuth()
  const permisos = permissions?.collections?.[coleccion] as
    | { create?: boolean; update?: boolean }
    | undefined
  const puedeCrear = Boolean(permisos?.create)
  const soloConsulta = Boolean(permissions) && !permisos?.update

  useEffect(() => {
    let vigente = true
    fetch(`/api/${coleccion}?limit=200&sort=orden&depth=1`, { credentials: 'include' })
      .then((r) => r.json())
      .then((r) => {
        if (!vigente) return
        setDocs(r.docs)
        setCargando(false)
      })
      .catch(() => vigente && toast.error(`No se pudieron cargar ${titulo.toLowerCase()}.`))
    return () => {
      vigente = false
    }
  }, [coleccion, titulo, version])

  return (
    <div className="inbal-galeria">
      {isInDrawer ? (
        <CabeceraSelector titulo={`Elige ${singular.toLowerCase()}`} ayuda="Haz clic para seleccionar." />
      ) : (
        <SetStepNav nav={[{ label: titulo }]} />
      )}
      <header className="inbal-galeria__cabeza">
        <div>
          {!isInDrawer && <h1>{titulo}</h1>}
          <p>{cargando ? 'Cargando…' : `${docs.length} ${titulo.toLowerCase()}`}</p>
          {soloConsulta && !isInDrawer && (
            <p className="inbal-galeria__consulta" role="note">
              Solo consulta: con tu rol puedes ver {titulo.toLowerCase()}, pero no agregar ni modificar.
              Los administra el Administrador de contenidos.
            </p>
          )}
        </div>
        {puedeCrear && (
          <button type="button" className="inbal-btn inbal-btn--primario" onClick={() => setEditando('nueva')}>
            + Agregar {singular.toLowerCase()}
          </button>
        )}
      </header>

      <div className="inbal-rejilla">
        {cargando
          ? Array.from({ length: 6 }, (_, i) => <div key={i} className="inbal-tarjeta inbal-tarjeta--cargando" />)
          : docs.map((d) => {
              const src = imagen(d)
              const e = etiqueta?.(d)
              return (
                <article key={d.id} className="inbal-tarjeta">
                  <button
                    type="button"
                    className="inbal-tarjeta__abrir"
                    onClick={() =>
                      isInDrawer && onSelect
                        ? onSelect({ collectionSlug: coleccion, doc: d, docID: String(d.id) })
                        : setEditando(d.id)
                    }
                  >
                    <span className="inbal-tarjeta__imagen">
                      {src ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt="" loading="lazy" />
                      ) : (
                        <span className="inbal-tarjeta__sin">Sin imagen</span>
                      )}
                    </span>
                    <span className="inbal-tarjeta__cuerpo">
                      <b>{String(d[campoTitulo] ?? '')}</b>
                      <small>{subtitulo(d)}</small>
                      {e && (
                        <span className="inbal-tarjeta__meta">
                          <span />
                          <span className={`inbal-pill inbal-pill--${e.tono}`}>{e.texto}</span>
                        </span>
                      )}
                    </span>
                  </button>
                </article>
              )
            })}
      </div>

      {editando !== null && (
        <Editor
          key={String(editando)}
          coleccion={coleccion}
          id={editando === 'nueva' ? null : editando}
          alCerrar={() => setEditando(null)}
          alGuardar={() => setVersion((v) => v + 1)}
        />
      )}
    </div>
  )
}

// Abre un registro en el cajón lateral de Payload; también lo usan las listas propias.
export function Editor({
  coleccion,
  id,
  alCerrar,
  alGuardar,
}: {
  coleccion: string
  id: number | null
  alCerrar: () => void
  alGuardar: () => void
}) {
  const [Drawer, , { openDrawer, isDrawerOpen }] = useDocumentDrawer({ collectionSlug: coleccion, id })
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
      onSave={() => {
        alGuardar()
      }}
      onDelete={() => {
        alGuardar()
        alCerrar()
      }}
    />
  )
}

export function GaleriaAcervos() {
  return (
    <Galeria
      coleccion="acervos"
      titulo="Acervos"
      singular="Acervo"
      campoTitulo="nombre"
      subtitulo={(d) => [d.siglas, d.zona].filter(Boolean).join(' · ')}
      imagen={(d) => mini(d.imagen)}
      // La clave une al acervo con sus obras y usuarios (INBAL-325); todo acervo nuevo la tiene.
      etiqueta={(d) => {
        const clave = claveDeAcervo(d as AcervoConClave)
        return clave ? { texto: `Clave ${clave}`, tono: 'ok' } : null
      }}
    />
  )
}

export function GaleriaCuradurias() {
  return (
    <Galeria
      coleccion="curadurias"
      titulo="Curadurías"
      singular="Curaduría"
      campoTitulo="titulo"
      subtitulo={(d) => [d.acervo, d.tema].filter(Boolean).join(' · ')}
      imagen={(d) => mini(d.portada)}
      etiqueta={(d) =>
        !d.publicada
          ? { texto: 'Oculta', tono: 'off' }
          : Array.isArray(d.capitulos) && d.capitulos.length
            ? { texto: 'Con recorrido', tono: 'ok' }
            : { texto: 'En preparación', tono: 'aviso' }
      }
    />
  )
}
