'use client'

// Lista propia para catálogos, Audios, Documentos y Bitácora (INBAL-295 fase 5): la
// misma cabecera, buscador, filtros en píldoras y filas que Usuarios, en lugar de la
// tabla de Payload. Qué columnas lleva cada una y cómo se busca está en
// lib/lista-registros.ts. Busca y pagina en el servidor: los catálogos pueden tener
// miles de registros.
import {
  SetStepNav,
  toast,
  useAuth,
  useBulkUpload,
  useListDrawerContext,
  useModal,
} from '@payloadcms/ui'
import { useCallback, useEffect, useState } from 'react'

import {
  alternarOrden,
  consulta,
  consultaConteo,
  LISTAS,
  POR_PAGINA,
  resumen,
  valorCelda,
  type ConfigLista,
} from '@/lib/lista-registros'

import { CabeceraSelector } from './CabeceraSelector'
import { EnlacePapelera } from './EnlacePapelera'
import { Editor } from './GaleriaContenido'

type Doc = { id: number | string; [k: string]: unknown }
type Respuesta = { docs: Doc[]; totalDocs: number; totalPages: number; page: number }

function Lista({ cfg }: { cfg: ConfigLista }) {
  const { isInDrawer, onSelect } = useListDrawerContext()
  const { permissions } = useAuth()
  const { openModal } = useModal()
  const lotes = useBulkUpload()

  const [q, setQ] = useState('')
  const [buscado, setBuscado] = useState('')
  const [filtro, setFiltro] = useState(cfg.filtros?.[0]?.valor ?? '')
  const [orden, setOrden] = useState(cfg.orden)
  const [pagina, setPagina] = useState(1)
  const [datos, setDatos] = useState<Respuesta | null>(null)
  const [conteos, setConteos] = useState<Record<string, number>>({})
  const [editando, setEditando] = useState<Doc['id'] | 'nuevo' | null>(null)
  const [version, setVersion] = useState(0)
  const recargar = useCallback(() => setVersion((v) => v + 1), [])
  const cerrar = useCallback(() => setEditando(null), [])

  const permisos = permissions?.collections?.[cfg.coleccion as never] as
    { create?: boolean } | undefined
  const puedeCrear = Boolean(cfg.nuevo && permisos?.create)

  // Busca cuando se deja de escribir, y vuelve a la primera página.
  useEffect(() => {
    const t = setTimeout(() => {
      setBuscado(q)
      setPagina(1)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    let vigente = true
    fetch(`/api/${cfg.coleccion}${consulta(cfg, { q: buscado, filtro, orden, pagina })}`, {
      credentials: 'include',
    })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<Respuesta>
      })
      .then((r) => vigente && setDatos(r))
      .catch(() => vigente && toast.error(`No se pudo cargar ${cfg.titulo}.`))
    return () => {
      vigente = false
    }
  }, [cfg, buscado, filtro, orden, pagina, version])

  useEffect(() => {
    if (!cfg.filtros) return
    let vigente = true
    Promise.all(
      cfg.filtros.map((f) =>
        fetch(`/api/${cfg.coleccion}/count${consultaConteo(cfg, f.valor)}`, {
          credentials: 'include',
        })
          .then((r) => r.json() as Promise<{ totalDocs?: number }>)
          .then((r) => [f.valor, r.totalDocs ?? 0] as const)
          .catch(() => [f.valor, 0] as const),
      ),
    ).then((pares) => vigente && setConteos(Object.fromEntries(pares)))
    return () => {
      vigente = false
    }
  }, [cfg, version])

  const abrir = (d: Doc) =>
    isInDrawer && onSelect
      ? onSelect({ collectionSlug: cfg.coleccion as never, doc: d, docID: String(d.id) })
      : setEditando(d.id)

  const subirVarios = () => {
    lotes.setCollectionSlug(cfg.coleccion)
    lotes.setOnSuccess(() => recargar())
    openModal(lotes.drawerSlug)
  }

  const total = cfg.filtros ? conteos[cfg.filtros[0].valor] : datos?.totalDocs
  const columnas = cfg.columnas.map((c) => c.ancho).join(' ') + ' 16px'
  const columnasMovil =
    cfg.columnas
      .filter((c) => c.movil)
      .map((c) => (c.celda.tipo === 'titulo' ? 'minmax(0, 1fr)' : 'auto'))
      .join(' ') + ' 16px'
  const filtrado = Boolean(buscado.trim()) || filtro !== (cfg.filtros?.[0]?.valor ?? '')

  return (
    <div className="inbal-galeria">
      {isInDrawer ? (
        <CabeceraSelector titulo={cfg.elegir} ayuda="Haz clic para seleccionar." />
      ) : (
        <SetStepNav nav={[{ label: cfg.titulo }]} />
      )}
      <header className="inbal-galeria__cabeza">
        <div>
          {!isInDrawer && <h1>{cfg.titulo}</h1>}
          <p>
            {total == null ? 'Cargando…' : resumen(cfg, total)}
            {cfg.ayuda && !isInDrawer && <> · {cfg.ayuda}</>}
          </p>
        </div>
        <div className="inbal-galeria__herramientas">
          <label className="inbal-buscar">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="inbal-oculto">Buscar en {cfg.titulo}</span>
            <input
              type="search"
              placeholder={cfg.buscar.placeholder}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {cfg.lotes && puedeCrear && !isInDrawer && (
            <button type="button" className="inbal-btn" onClick={subirVarios}>
              Subir varios
            </button>
          )}
          {cfg.coleccion === 'audios' && <EnlacePapelera coleccion="audios" />}
          {puedeCrear && (
            <button
              type="button"
              className="inbal-btn inbal-btn--primario"
              onClick={() => setEditando('nuevo')}
            >
              {cfg.nuevo}
            </button>
          )}
        </div>
      </header>

      {cfg.filtros && (
        <div className="inbal-chips" role="group" aria-label={`Filtrar ${cfg.titulo}`}>
          {cfg.filtros
            .filter((f, i) => i === 0 || (conteos[f.valor] ?? 0) > 0 || filtro === f.valor)
            .map((f) => (
              <button
                key={f.valor}
                type="button"
                className="inbal-chip"
                aria-pressed={filtro === f.valor}
                onClick={() => {
                  setFiltro(f.valor)
                  setPagina(1)
                }}
              >
                {f.etiqueta}
                {conteos[f.valor] != null && (
                  <span>{conteos[f.valor].toLocaleString('es-MX')}</span>
                )}
              </button>
            ))}
        </div>
      )}

      <div
        className="inbal-registros"
        style={{ '--registros-columnas': columnas, '--registros-movil': columnasMovil } as never}
      >
        <div className="inbal-registros__titulos">
          {cfg.columnas.map((c) => (
            <span key={c.titulo} className={c.movil ? '' : 'inbal-registros__solo-ancho'}>
              {c.orden ? (
                <button
                  type="button"
                  className="inbal-registros__orden"
                  aria-label={`Ordenar por ${c.titulo.toLowerCase()}`}
                  data-orden={
                    orden === c.orden ? 'asc' : orden === `-${c.orden}` ? 'desc' : undefined
                  }
                  onClick={() => {
                    setOrden(alternarOrden(orden, c.orden!))
                    setPagina(1)
                  }}
                >
                  {c.titulo}
                </button>
              ) : (
                c.titulo
              )}
            </span>
          ))}
          <span />
        </div>
        {datos === null ? (
          Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="inbal-registro inbal-tarjeta--cargando" />
          ))
        ) : datos.docs.length === 0 ? (
          <div className="inbal-vacio inbal-vacio--compacto">
            <b>{filtrado ? 'Nada coincide' : `Todavía no hay ${cfg.unidad[1]}`}</b>
            <p>
              {filtrado
                ? 'Prueba con otra búsqueda o quita el filtro.'
                : puedeCrear
                  ? `Con ${cfg.nuevo} agregas el primero.`
                  : 'Aquí aparecerán en cuanto haya.'}
            </p>
            {filtrado && (
              <button
                type="button"
                className="inbal-btn"
                onClick={() => {
                  setQ('')
                  setFiltro(cfg.filtros?.[0]?.valor ?? '')
                }}
              >
                Quitar filtros
              </button>
            )}
          </div>
        ) : (
          datos.docs.map((d) => (
            <button key={d.id} type="button" className="inbal-registro" onClick={() => abrir(d)}>
              {cfg.columnas.map((c) => {
                const v = valorCelda(d, c.celda)
                const clase = c.movil ? '' : 'inbal-registros__solo-ancho'
                if (c.celda.tipo === 'insignia') {
                  return (
                    <span key={c.titulo} className={clase}>
                      {v.texto && (
                        <span className={`inbal-pill inbal-pill--${v.tono}`}>{v.texto}</span>
                      )}
                    </span>
                  )
                }
                if (c.celda.tipo === 'titulo') {
                  return (
                    <span key={c.titulo} className={`inbal-registro__titulo ${clase}`}>
                      <b>{v.texto}</b>
                      {v.secundario && <small>{v.secundario}</small>}
                    </span>
                  )
                }
                return (
                  <span key={c.titulo} className={`inbal-registro__dato ${clase}`}>
                    {v.texto}
                  </span>
                )
              })}
              <span className="inbal-usuario__ir" aria-hidden="true">
                →
              </span>
            </button>
          ))
        )}
      </div>

      {datos && datos.totalPages > 1 && (
        <nav className="inbal-paginas" aria-label="Páginas">
          <button
            type="button"
            className="inbal-btn"
            disabled={pagina <= 1}
            onClick={() => setPagina((p) => p - 1)}
          >
            ← Anterior
          </button>
          <span>
            {((pagina - 1) * POR_PAGINA + 1).toLocaleString('es-MX')}–
            {Math.min(pagina * POR_PAGINA, datos.totalDocs).toLocaleString('es-MX')} de{' '}
            {datos.totalDocs.toLocaleString('es-MX')}
          </span>
          <button
            type="button"
            className="inbal-btn"
            disabled={pagina >= datos.totalPages}
            onClick={() => setPagina((p) => p + 1)}
          >
            Siguiente →
          </button>
        </nav>
      )}

      {editando !== null && (
        <Editor
          key={String(editando)}
          coleccion={cfg.coleccion}
          id={editando === 'nuevo' ? null : (editando as number)}
          alCerrar={cerrar}
          alGuardar={recargar}
        />
      )}
    </div>
  )
}

export const ListaAutores = () => <Lista cfg={LISTAS.autores} />
export const ListaTecnicas = () => <Lista cfg={LISTAS.tecnicas} />
export const ListaDisciplinas = () => <Lista cfg={LISTAS.disciplinas} />
export const ListaPeriodos = () => <Lista cfg={LISTAS.periodos} />
export const ListaAudios = () => <Lista cfg={LISTAS.audios} />
export const ListaDocumentos = () => <Lista cfg={LISTAS.documentos} />
export const ListaBitacora = () => <Lista cfg={LISTAS.bitacora} />
export const ListaConsultas = () => <Lista cfg={LISTAS.consultas} />
export const ListaPaginas = () => <Lista cfg={LISTAS.paginas} />
