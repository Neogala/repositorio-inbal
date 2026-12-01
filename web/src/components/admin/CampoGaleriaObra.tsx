'use client'

// Imágenes de la obra en una sola sección: la principal, que es la que sale en los listados,
// destaca a la izquierda; las demás se ordenan a un lado y cualquiera puede tomar su lugar.
import {
  DraggableSortable,
  DraggableSortableItem,
  FieldError,
  toast,
  useDocumentDrawer,
  useField,
  useListDrawer,
} from '@payloadcms/ui'
import type { UploadFieldClientProps } from 'payload'
import { useEffect, useRef, useState } from 'react'

type Info = { src: string; grande: string; nombre: string; detalle: string }
type Media = {
  id: number
  url: string
  alt?: string
  filename?: string
  width?: number
  height?: number
  sizes?: { miniatura?: { url?: string }; ficha?: { url?: string } }
}

const MAXIMO = 12

const idDe = (v: unknown) => String(typeof v === 'object' && v ? (v as { id: number }).id : v)
const aInfo = (m: Media): Info => ({
  src: m.sizes?.miniatura?.url ?? m.url,
  grande: m.sizes?.ficha?.url ?? m.url,
  nombre: m.alt || m.filename || `Imagen ${m.id}`,
  detalle: [m.filename, m.width && m.height ? `${m.width} × ${m.height} px` : '']
    .filter(Boolean)
    .join(' · '),
})

export function CampoGaleriaObra({ path }: UploadFieldClientProps) {
  const principal = useField<unknown>({ path })
  const galeria = useField<unknown[]>({ path: 'galeria' })
  const idPrincipal = principal.value ? idDe(principal.value) : null
  const ids = (galeria.value ?? []).map(idDe)
  const [info, setInfo] = useState<Record<string, Info>>({})
  const [ListDrawer, , lista] = useListDrawer({ collectionSlugs: ['media'] })
  const [DocumentDrawer, , documento] = useDocumentDrawer({ collectionSlug: 'media' })
  // Qué se está eligiendo en el selector: la principal o una imagen más.
  const destino = useRef<'principal' | 'otra'>('otra')

  const faltantes = [idPrincipal, ...ids].filter((id) => id && !info[id]).join(',')
  useEffect(() => {
    if (!faltantes) return
    const control = new AbortController()
    fetch(`/api/media?where[id][in]=${faltantes}&limit=${MAXIMO + 1}&depth=0`, {
      credentials: 'include',
      signal: control.signal,
    })
      .then((r) => (r.ok ? r.json() : { docs: [] }))
      .then(({ docs }: { docs: Media[] }) =>
        setInfo((actual) => ({
          ...actual,
          ...Object.fromEntries(docs.map((m) => [String(m.id), aInfo(m)])),
        })),
      )
      .catch(() => {})
    return () => control.abort()
  }, [faltantes])

  const guardar = (orden: string[]) => galeria.setValue(orden.map(Number))

  function recibir(doc: Media) {
    const id = String(doc.id)
    setInfo((actual) => ({ ...actual, [id]: aInfo(doc) }))
    if (destino.current === 'principal') {
      if (id !== idPrincipal) principal.setValue(Number(id))
      guardar(ids.filter((x) => x !== id))
      return
    }
    if (id === idPrincipal) return toast.info('Esa ya es la imagen principal.')
    if (ids.includes(id)) return toast.info('Esa imagen ya está en la obra.')
    guardar([...ids, id])
  }

  const elegir = (d: 'principal' | 'otra') => {
    destino.current = d
    lista.openDrawer()
  }
  const subir = (d: 'principal' | 'otra') => {
    destino.current = d
    documento.openDrawer()
  }

  function mover(desde: number, hasta: number) {
    if (hasta < 0 || hasta >= ids.length) return
    const orden = [...ids]
    orden.splice(hasta, 0, orden.splice(desde, 1)[0])
    guardar(orden)
  }

  // La elegida sube a principal y la anterior toma su lugar, sin perder ninguna.
  function hacerPrincipal(id: string) {
    guardar(idPrincipal ? ids.map((x) => (x === id ? idPrincipal : x)) : ids.filter((x) => x !== id))
    principal.setValue(Number(id))
  }

  // Al quitar la principal, la siguiente toma su lugar para no dejar la obra sin imagen.
  function quitarPrincipal() {
    principal.setValue(ids[0] ? Number(ids[0]) : null)
    guardar(ids.slice(1))
  }

  const obra = idPrincipal ? info[idPrincipal] : null
  const llena = ids.length >= MAXIMO

  return (
    <div className="inbal-imagenes">
      <section className="inbal-imagenes__principal" aria-label="Imagen principal">
        <div className="inbal-imagenes__marco">
          <span className="inbal-imagenes__sello">Principal</span>
          {obra ? (
            <img src={obra.grande} alt={obra.nombre} />
          ) : (
            !idPrincipal && <p>Esta imagen se muestra en los listados y al abrir la ficha.</p>
          )}
        </div>
        {obra && <p className="inbal-imagenes__detalle">{obra.detalle}</p>}
        <div className="inbal-imagenes__botones">
          {idPrincipal ? (
            <>
              <button type="button" className="inbal-btn" onClick={() => elegir('principal')}>
                Cambiar
              </button>
              <button type="button" className="inbal-imagenes__quitar" onClick={quitarPrincipal}>
                Quitar
              </button>
            </>
          ) : (
            <>
              <button type="button" className="inbal-btn" onClick={() => subir('principal')}>
                Subir imagen
              </button>
              <button type="button" className="inbal-btn" onClick={() => elegir('principal')}>
                Elegir existente
              </button>
            </>
          )}
        </div>
        {principal.showError && (
          <FieldError message={principal.errorMessage} path={path} showError />
        )}
      </section>

      <section className="inbal-imagenes__otras" aria-label="Otras imágenes">
        <div className="inbal-imagenes__cabeza">
          <div>
            <h4>
              Otras imágenes <span>{ids.length} de {MAXIMO}</span>
            </h4>
            <p>Detalles, reverso u otras vistas, en el orden de la ficha.</p>
          </div>
          <div className="inbal-imagenes__botones">
            <button type="button" className="inbal-btn" disabled={llena} onClick={() => subir('otra')}>
              Subir
            </button>
            <button type="button" className="inbal-btn" disabled={llena} onClick={() => elegir('otra')}>
              Elegir
            </button>
          </div>
        </div>
        {ids.length === 0 ? (
          <p className="inbal-imagenes__vacio">
            Agrega otra imagen para ordenarla o convertirla en principal.
          </p>
        ) : (
          <DraggableSortable
            className="inbal-imagenes__rejilla"
            ids={ids}
            onDragEnd={({ moveFromIndex, moveToIndex }) => mover(moveFromIndex, moveToIndex)}
          >
            {ids.map((id, i) => (
              <DraggableSortableItem key={id} id={id}>
                {({ attributes, listeners, setNodeRef, transform, transition, isDragging }) => (
                  <article
                    ref={setNodeRef}
                    className="inbal-imagenes__tarjeta"
                    data-arrastrando={isDragging || undefined}
                    style={{ transform, transition }}
                  >
                    <div className="inbal-imagenes__miniatura" {...attributes} {...listeners}>
                      <span className="inbal-portada__numero">{i + 1}</span>
                      {info[id] && <img src={info[id].src} alt={info[id].nombre} draggable={false} />}
                    </div>
                    <button
                      type="button"
                      className="inbal-imagenes__hacer"
                      onClick={() => hacerPrincipal(id)}
                    >
                      Hacer principal
                    </button>
                    <div className="inbal-imagenes__acciones">
                      <button
                        type="button"
                        aria-label={`Mover imagen ${i + 1} antes`}
                        disabled={i === 0}
                        onClick={() => mover(i, i - 1)}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label={`Mover imagen ${i + 1} después`}
                        disabled={i === ids.length - 1}
                        onClick={() => mover(i, i + 1)}
                      >
                        →
                      </button>
                      <button
                        type="button"
                        aria-label={`Quitar imagen ${i + 1}`}
                        onClick={() => guardar(ids.filter((x) => x !== id))}
                      >
                        ✕
                      </button>
                    </div>
                  </article>
                )}
              </DraggableSortableItem>
            ))}
          </DraggableSortable>
        )}
      </section>

      <ListDrawer
        onSelect={({ doc }) => {
          lista.closeDrawer()
          recibir(doc as unknown as Media)
        }}
      />
      <DocumentDrawer
        onSave={({ doc }) => {
          documento.closeDrawer()
          recibir(doc as unknown as Media)
        }}
      />
    </div>
  )
}
