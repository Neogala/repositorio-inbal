'use client'

// Obras de la portada: la misma tarea en una sola vista. A la izquierda se buscan obras:
// un clic las agrega o las quita, y al arrastrarlas a la lista caen en el lugar elegido.
// A la derecha queda la portada en orden, también para arrastrar.
import { DraggableSortable, DraggableSortableItem, FieldError, useField } from '@payloadcms/ui'
import type { UploadFieldClientProps } from 'payload'
import { useEffect, useRef, useState, type DragEvent } from 'react'

type Info = { src: string; titulo: string; autor: string }
type Opcion = Info & { id: string }
type Media = { id: number; url: string; alt: string; sizes?: { miniatura?: { url?: string } } }
type Obra = { titulo: string; autor: string; imagen: Media | number | null }

const POR_PAGINA = 24

const idDe = (v: unknown) => String(typeof v === 'object' && v ? (v as { id: number }).id : v)
const miniatura = (m: Media) => m.sizes?.miniatura?.url ?? m.url

async function pedir<T>(ruta: string, signal: AbortSignal): Promise<{ docs: T[]; hasNextPage: boolean }> {
  const r = await fetch(ruta, { credentials: 'include', signal })
  return r.ok ? r.json() : { docs: [], hasNextPage: false }
}

async function leerElegidas(ids: string[], signal: AbortSignal): Promise<Record<string, Info>> {
  const lista = ids.join(',')
  const [imagenes, obras] = await Promise.all([
    pedir<Media>(`/api/media?where[id][in]=${lista}&limit=${ids.length}&depth=0`, signal),
    pedir<Obra>(
      `/api/obras?where[imagen][in]=${lista}&limit=${ids.length}&depth=0&select[titulo]=true&select[autor]=true&select[imagen]=true`,
      signal,
    ),
  ])
  const porImagen = new Map(obras.docs.map((o) => [idDe(o.imagen), o]))
  return Object.fromEntries(
    imagenes.docs.map((m) => {
      const obra = porImagen.get(String(m.id))
      return [
        String(m.id),
        { src: miniatura(m), titulo: obra?.titulo ?? m.alt, autor: obra?.autor ?? 'Sin obra asociada' },
      ]
    }),
  )
}

async function buscarObras(q: string, pagina: number, signal: AbortSignal) {
  const texto = encodeURIComponent(q)
  const filtro = q
    ? `&where[or][0][titulo][contains]=${texto}&where[or][1][autor][contains]=${texto}&where[or][2][clavePublica][contains]=${texto}`
    : ''
  const { docs, hasNextPage } = await pedir<Obra>(
    `/api/obras?where[publicada][equals]=true&where[imagen][exists]=true${filtro}&sort=autor&limit=${POR_PAGINA}&page=${pagina}&depth=1&select[titulo]=true&select[autor]=true&select[imagen]=true`,
    signal,
  )
  const opciones: Opcion[] = docs.flatMap((o) =>
    o.imagen && typeof o.imagen === 'object'
      ? [{ id: String(o.imagen.id), src: miniatura(o.imagen), titulo: o.titulo, autor: o.autor }]
      : [],
  )
  return { opciones, hayMas: hasNextPage }
}

export function CampoPortada({ field, path }: UploadFieldClientProps) {
  const { value, setValue, showError, errorMessage } = useField<unknown[]>({ path })
  const ids = (value ?? []).map(idDe)
  const minimo = field.minRows ?? 0
  const maximo = field.maxRows ?? Infinity

  const [info, setInfo] = useState<Record<string, Info>>({})
  const [q, setQ] = useState('')
  const [pagina, setPagina] = useState(1)
  const [catalogo, setCatalogo] = useState<{ clave: string; opciones: Opcion[]; hayMas: boolean }>({
    clave: '',
    opciones: [],
    hayMas: false,
  })
  const clave = q.trim()
  // Obra del catálogo que se está arrastrando y lugar donde caería.
  const [arrastrada, setArrastrada] = useState<Opcion | null>(null)
  const [destino, setDestino] = useState<number | null>(null)
  const panelOrden = useRef<HTMLElement>(null)

  useEffect(() => {
    const control = new AbortController()
    const t = setTimeout(() => {
      buscarObras(clave, pagina, control.signal)
        .then(({ opciones, hayMas }) =>
          setCatalogo((actual) => ({
            clave,
            hayMas,
            opciones: pagina > 1 && actual.clave === clave ? [...actual.opciones, ...opciones] : opciones,
          })),
        )
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(t)
      control.abort()
    }
  }, [clave, pagina])

  const faltantes = ids.filter((id) => !info[id]).join(',')
  useEffect(() => {
    if (!faltantes) return
    const control = new AbortController()
    leerElegidas(faltantes.split(','), control.signal)
      .then((nuevas) => setInfo((actual) => ({ ...actual, ...nuevas })))
      .catch(() => {})
    return () => control.abort()
  }, [faltantes])

  const guardar = (lista: string[]) => setValue(lista.map(Number))
  const quitar = (id: string) => guardar(ids.filter((x) => x !== id))

  function alternar(o: Opcion) {
    if (ids.includes(o.id)) return quitar(o.id)
    if (ids.length >= maximo) return
    setInfo((actual) => ({ ...actual, [o.id]: o }))
    guardar([...ids, o.id])
  }

  function insertar(o: Opcion, lugar: number) {
    if (ids.includes(o.id) || ids.length >= maximo) return
    setInfo((actual) => ({ ...actual, [o.id]: o }))
    guardar([...ids.slice(0, lugar), o.id, ...ids.slice(lugar)])
  }

  // El lugar es la primera fila cuya mitad queda debajo del cursor.
  function sobreLista(e: DragEvent) {
    if (!arrastrada) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    const filas = [...(panelOrden.current?.querySelectorAll('.inbal-portada__fila') ?? [])]
    const lugar = filas.findIndex((f) => {
      const r = f.getBoundingClientRect()
      return e.clientY < r.top + r.height / 2
    })
    setDestino(lugar < 0 ? ids.length : lugar)
  }

  function soltar(e: DragEvent) {
    e.preventDefault()
    if (arrastrada && destino !== null) insertar(arrastrada, destino)
    setArrastrada(null)
    setDestino(null)
  }

  function mover(desde: number, hasta: number) {
    if (hasta < 0 || hasta >= ids.length) return
    const lista = [...ids]
    lista.splice(hasta, 0, lista.splice(desde, 1)[0])
    guardar(lista)
  }

  const llena = ids.length >= maximo

  return (
    <div className="inbal-portada">
      <div className="inbal-portada__paneles">
        <section className="inbal-portada__catalogo" aria-labelledby="portada-catalogo">
          <header>
            <h3 id="portada-catalogo">Elige obras</h3>
            <p>
              {llena
                ? `La portada llegó al máximo de ${maximo}.`
                : 'Da clic para agregarla al final o arrástrala al lugar que quieras.'}
            </p>
          </header>
          <label className="inbal-portada__buscar">
            <span className="inbal-oculto">Buscar obras para la portada</span>
            <input
              type="search"
              placeholder="Título, autor o No. SIGROPAM"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setPagina(1)
              }}
            />
          </label>
          <div className="inbal-portada__resultados">
            {catalogo.opciones.length === 0 && catalogo.clave === clave && (
              <p className="inbal-portada__nada">No hay obras con esa búsqueda.</p>
            )}
            <div className="inbal-portada__rejilla">
              {catalogo.opciones.map((o) => {
                const lugar = ids.indexOf(o.id) + 1
                return (
                  <div
                    key={o.id}
                    role="button"
                    tabIndex={0}
                    className="inbal-portada__opcion"
                    aria-pressed={lugar > 0}
                    aria-disabled={(!lugar && llena) || undefined}
                    title={`${o.titulo} · ${o.autor}`}
                    draggable={!lugar && !llena}
                    onClick={() => alternar(o)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        alternar(o)
                      }
                    }}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'copy'
                      e.dataTransfer.setData('text/plain', o.titulo)
                      setArrastrada(o)
                    }}
                    onDragEnd={() => {
                      setArrastrada(null)
                      setDestino(null)
                    }}
                  >
                    <img src={o.src} alt="" loading="lazy" draggable={false} />
                    {lugar > 0 && <span className="inbal-portada__lugar">{lugar}</span>}
                    <span className="inbal-portada__pie">
                      <b>{o.titulo}</b>
                      <i>{o.autor}</i>
                    </span>
                  </div>
                )
              })}
            </div>
            {catalogo.hayMas && (
              <button type="button" className="inbal-btn" onClick={() => setPagina((p) => p + 1)}>
                Ver más obras
              </button>
            )}
          </div>
        </section>

        <section
          ref={panelOrden}
          className="inbal-portada__orden"
          aria-labelledby="portada-orden"
          data-recibiendo={arrastrada ? true : undefined}
          onDragOver={sobreLista}
          onDrop={soltar}
        >
          <header>
            <h3 id="portada-orden">
              En la portada <span>{ids.length} de {maximo}</span>
            </h3>
            <p>
              {ids.length < minimo
                ? `Faltan ${minimo - ids.length} para el mínimo de ${minimo}.`
                : arrastrada
                  ? 'Suéltala en el lugar que quieras.'
                  : 'Arrastra para cambiar el orden.'}
            </p>
          </header>
          {showError && <FieldError message={errorMessage} path={path} showError />}
          {ids.length === 0 ? (
            <p className="inbal-portada__nada">Elige obras de la izquierda para empezar.</p>
          ) : (
            <DraggableSortable
              className="inbal-portada__lista"
              ids={ids}
              onDragEnd={({ moveFromIndex, moveToIndex }) => mover(moveFromIndex, moveToIndex)}
            >
              {ids.map((id, i) => {
                const obra = info[id]
                const nombre = obra?.titulo ?? 'obra'
                return (
                  <DraggableSortableItem key={id} id={id}>
                    {({ attributes, listeners, setNodeRef, transform, transition, isDragging }) => (
                      <div
                        ref={setNodeRef}
                        className="inbal-portada__fila"
                        data-arrastrando={isDragging || undefined}
                        data-antes={destino === i || undefined}
                        style={{ transform, transition }}
                      >
                        <div className="inbal-portada__asa" {...attributes} {...listeners}>
                          <span aria-hidden="true">⠿</span>
                          <span className="inbal-portada__numero">{i + 1}</span>
                          {obra && <img src={obra.src} alt="" draggable={false} />}
                          <span className="inbal-portada__nombre">
                            <b>{obra?.titulo ?? 'Cargando…'}</b>
                            <i>{obra?.autor}</i>
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Subir ${nombre}`}
                          disabled={i === 0}
                          onClick={() => mover(i, i - 1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={`Bajar ${nombre}`}
                          disabled={i === ids.length - 1}
                          onClick={() => mover(i, i + 1)}
                        >
                          ↓
                        </button>
                        <button type="button" aria-label={`Quitar ${nombre}`} onClick={() => quitar(id)}>
                          ✕
                        </button>
                      </div>
                    )}
                  </DraggableSortableItem>
                )
              })}
              {destino === ids.length && <div className="inbal-portada__final" />}
            </DraggableSortable>
          )}
        </section>
      </div>
    </div>
  )
}
