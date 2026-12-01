'use client'

// Vista de galería para la colección Obras (reemplaza la tabla de Payload).
// Filtros en chips con conteos, publicar/ocultar en la tarjeta, selección
// múltiple con acciones en lote y edición en el panel lateral de Payload.
import { SetStepNav, toast, useAuth, useDocumentDrawer, useListDrawerContext } from '@payloadcms/ui'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import {
  cargaObras,
  editaAcervo,
  esSuperadmin,
  exportaObras,
  gestionaContenidos,
} from '@/access/roles'
import {
  ESTADOS_GALERIA,
  ORDENES_GALERIA,
  condicionesGaleria,
  type AutorGaleria,
  type Condicion,
  type EstadoGaleria,
  type OrdenGaleria,
} from '@/lib/filtros-galeria'
import { mensajePorEstado } from '@/lib/mensajes-error'
import { MUSEOS } from '@/lib/museos'
import {
  RUTA_GALERIA,
  alturaGuardada,
  guardarGaleria,
  hayListadoEnUrl,
  leerListado,
  rutaGaleria,
} from '@/lib/volver-galeria'

import { BotonExportar } from '../exportar/ExportarExcel'
import { CabeceraSelector } from './CabeceraSelector'
import { EnlacePapelera } from './EnlacePapelera'
import { FiltroAutor } from './FiltroAutor'
import { NavegacionObras } from './navegacion'

// INBAL-320: el enlace es relativo y abre la ficha en el sitio de este mismo ambiente; el
// título nombra ese dominio. Se lee del navegador (no de una variable fijada al compilar);
// en el servidor queda "el sitio" y se corrige al hidratar.
const sinCambios = () => () => {}
const dominioActual = () => window.location.host
const dominioServidor = () => 'el sitio'

type Media = { url?: string | null; sizes?: { miniatura?: { url?: string | null } } }
type Obra = {
  id: number
  sigropam?: string | null
  // Clave de la ficha pública: No. SIGROPAM o PE-XXXXX (INBAL-330).
  clavePublica?: string | null
  titulo: string
  autor: string
  tecnica?: string | null
  pagoEspecie?: string | null
  fechaTexto?: string | null
  anioInicio?: number | null
  museo: string
  publicada?: boolean | null
  revision?: string | null
  derechos?: string | null
  imagen?: Media | number | null
  editadoPor?: { nombre?: string | null; email: string } | number | null
  updatedAt: string
}

type Estado = EstadoGaleria
type Orden = OrdenGaleria
const ESTADOS = ESTADOS_GALERIA
const ORDENES = ORDENES_GALERIA

// INBAL-351: chips para los acervos con más obras y un select con los demás (18 en total,
// más los que se den de alta en Acervos), cada uno con su conteo.
const ACERVOS = [
  { valor: '', etiqueta: 'Todos los acervos' },
  { valor: 'CENCROPAM', etiqueta: 'CENCROPAM' },
  { valor: 'MUNAE', etiqueta: 'MUNAE' },
  { valor: 'MUNAL', etiqueta: 'MUNAL' },
  { valor: 'MAM', etiqueta: 'MAM' },
]
const EN_CHIP = new Set(ACERVOS.map((a) => a.valor))
const ETIQUETAS_CORTAS: Record<string, string> = { MNSC: 'San Carlos' }
const nombreDeAcervo = (clave: string) => MUSEOS.find((m) => m.value === clave)?.label ?? clave

const DERECHOS: Record<string, string> = {
  libre: 'Libre',
  autorizada: 'Autorizada',
  restringida: 'Restringida',
  'por-confirmar': 'Por confirmar',
}

const POR_PAGINA = 24
const CLAVE_FILTROS = 'inbal:galeria-obras'
// INBAL-327: mosaico o lista, preferencia de este navegador.
const CLAVE_VISTA = 'inbal:galeria-obras:vista'
type Vista = 'mosaico' | 'lista'

// Estado editorial de la ficha, como lo nombra el panel.
const REVISION: Record<string, string> = {
  enviada: 'Por aprobar',
  aprobada: 'Aprobada',
  rechazada: 'Devuelta',
}

// Columnas de la lista que ordenan con el mismo selector de orden.
const ORDEN_COLUMNA: Partial<Record<string, Orden>> = {
  titulo: 'titulo',
  autor: 'autor',
  fecha: 'anioInicio',
}

// Serializa un objeto "where" al formato de query string que entiende la API REST de Payload.
function aQuery(prefijo: string, valor: unknown, partes: string[]) {
  if (valor !== null && typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor)) aQuery(`${prefijo}[${k}]`, v, partes)
  } else {
    partes.push(`${encodeURIComponent(prefijo)}=${encodeURIComponent(String(valor))}`)
  }
}

function urlObras(condiciones: Condicion[], extra: Record<string, string | number>) {
  const partes: string[] = []
  condiciones.forEach((c, i) => aQuery(`where[and][${i}]`, c, partes))
  for (const [k, v] of Object.entries(extra)) partes.push(`${k}=${encodeURIComponent(String(v))}`)
  return `/api/obras?${partes.join('&')}`
}

// Motivo que manda el servidor, para no quedarse en "No se pudo guardar". Con una obra Payload
// responde { errors: [{ message, data: { errors: [{ path, message }] } }] }; con varias,
// { message, errors: [{ id, message }] }.
class Rechazo extends Error {}

function motivo(cuerpo: unknown): string | undefined {
  const primero = (
    cuerpo as { errors?: { message?: string; data?: { errors?: { message?: string }[] } }[] } | null
  )?.errors?.[0]
  return primero?.data?.errors?.[0]?.message ?? primero?.message
}

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { credentials: 'include', ...init })
  if (!r.ok) {
    const texto = motivo(await r.json().catch(() => null))
    throw texto ? new Rechazo(texto) : new Error(mensajePorEstado(r.status))
  }
  return r.json() as Promise<T>
}

function miniatura(o: Obra): string | null {
  const m = o.imagen
  if (!m || typeof m !== 'object') return null
  return m.sizes?.miniatura?.url ?? m.url ?? null
}

export function GaleriaObras() {
  const sitioDelPanel = useSyncExternalStore(sinCambios, dominioActual, dominioServidor)
  const { isInDrawer, onSelect } = useListDrawerContext()
  const [q, setQ] = useState('')
  const [qActiva, setQActiva] = useState('')
  const { user, permissions } = useAuth()
  // INBAL-323: "Nueva obra" solo para quien puede crear fichas (Contenidos no las crea).
  const puedeCrear = Boolean(
    (permissions?.collections?.obras as { create?: boolean } | undefined)?.create,
  )
  // Publicar u ocultar es del administrador de contenidos; el superadministrador puede
  // publicar sin aprobación (interviene) y queda en la bitácora.
  const publica = gestionaContenidos(user)
  const puedePublicar = (o: Obra) =>
    publica && (esSuperadmin(user) || o.revision === 'aprobada' || Boolean(o.publicada))
  const [estado, setEstado] = useState<Estado>('todas')
  const [acervo, setAcervo] = useState('')
  const [autor, setAutor] = useState<AutorGaleria | null>(null)
  const [vista, setVista] = useState<Vista>('mosaico')
  const [orden, setOrden] = useState<Orden>('autor')
  const [menuDerechos, setMenuDerechos] = useState(false)
  const [obras, setObras] = useState<Obra[]>([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [hayMas, setHayMas] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [conteosEstado, setConteosEstado] = useState<Record<string, number>>({})
  const [conteosAcervo, setConteosAcervo] = useState<Record<string, number>>({})
  const [seleccion, setSeleccion] = useState<Set<number>>(new Set())
  const [editando, setEditando] = useState<number | 'nueva' | null>(null)
  const [version, setVersion] = useState(0)
  const busqueda = useRef<HTMLInputElement>(null)

  // Pausa breve para no consultar en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => setQActiva(q), 250)
    return () => clearTimeout(t)
  }, [q])

  // Atajo "/" para ir al buscador.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault()
        busqueda.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Filtros recordados entre visitas (solo en este navegador). Se leen al montar
  // para no desajustar el render del servidor; hasta entonces no se consulta nada.
  const [listo, setListo] = useState(false)
  // INBAL-321: páginas que había cargadas y altura a la que estaba la galería al salir.
  const paginasPorRestaurar = useRef(1)
  const alturaPorRestaurar = useRef<number | null>(null)
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(CLAVE_VISTA) === 'lista') setVista('lista')
    } catch {}
    const url = new URLSearchParams(window.location.search)
    if (!isInDrawer && hayListadoEnUrl(url)) {
      // Un listado en la dirección (Atrás, "← Obras", las cifras del inicio) manda sobre el
      // recordado: búsqueda, filtros, orden y páginas cargadas.
      const l = leerListado(url)
      setQ(l.q)
      setQActiva(l.q)
      setEstado(l.estado)
      setAcervo(l.acervo)
      setOrden(l.orden)
      paginasPorRestaurar.current = l.paginas
      alturaPorRestaurar.current = alturaGuardada(
        window.sessionStorage,
        window.location.pathname + window.location.search,
      )
      // El autor llega como id: su nombre se lee del catálogo antes de consultar.
      if (l.autor) {
        const id = l.autor
        let vigente = true
        pedir<{ nombre?: string }>(`/api/autores/${id}?depth=0&select[nombre]=true`)
          .catch(() => ({ nombre: '' }))
          .then((t) => {
            if (!vigente) return
            setAutor({ id, nombre: t.nombre ?? '' })
            setListo(true)
          })
        return () => {
          vigente = false
        }
      }
    } else {
      try {
        const r = JSON.parse(localStorage.getItem(CLAVE_FILTROS) ?? '{}')
        if (r.estado) setEstado(r.estado)
        if (r.acervo) setAcervo(r.acervo)
        if (r.orden) setOrden(r.orden)
      } catch {}
    }
    setListo(true)
  }, [isInDrawer])
  function elegirVista(v: Vista) {
    setVista(v)
    try {
      localStorage.setItem(CLAVE_VISTA, v)
    } catch {}
  }
  useEffect(() => {
    if (!listo) return
    try {
      // "Por aprobar" y "Por publicar" tienen su entrada en el menú: no se recuerdan.
      const recordado = estado === 'en-revision' || estado === 'por-publicar' ? 'todas' : estado
      localStorage.setItem(CLAVE_FILTROS, JSON.stringify({ estado: recordado, acervo, orden }))
    } catch {}
  }, [listo, estado, acervo, orden])

  // El menú marca "Por aprobar" según la dirección: entrar o salir de ese filtro la mantiene
  // al día en ambos sentidos.
  const parametros = useSearchParams()
  const estadoUrl = parametros.get('estado')
  useEffect(() => {
    if (isInDrawer) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (estadoUrl === 'en-revision' || estadoUrl === 'por-publicar') setEstado(estadoUrl)
    else setEstado((e) => (e === 'en-revision' || e === 'por-publicar' ? 'todas' : e))
  }, [estadoUrl, isInDrawer])
  const elegirEstado = (valor: Estado) => setEstado(valor)

  const hayFiltros = Boolean(q || estado !== 'todas' || acervo || autor)
  function limpiarFiltros() {
    setQ('')
    setEstado('todas')
    setAcervo('')
    setAutor(null)
  }

  const filtro = useMemo(
    () => condicionesGaleria({ q: qActiva, acervo, estado, autor }),
    [qActiva, acervo, estado, autor],
  )

  // Primera página cada vez que cambian filtros u orden. Al regresar a un listado se piden de
  // una vez todas las páginas que había cargadas (con el mismo orden, son las mismas obras).
  useEffect(() => {
    if (!listo) return
    let vigente = true
    const paginas = paginasPorRestaurar.current
    pedir<{ docs: Obra[]; totalDocs: number; hasNextPage: boolean }>(
      urlObras(filtro, { limit: POR_PAGINA * paginas, page: 1, sort: orden, depth: 1 }),
    )
      .then((r) => {
        if (!vigente) return
        paginasPorRestaurar.current = 1
        setObras(r.docs)
        setTotal(r.totalDocs)
        setHayMas(r.hasNextPage)
        setPagina(paginas)
        setCargando(false)
      })
      .catch(() => vigente && toast.error('No se pudieron cargar las obras.'))
    return () => {
      vigente = false
    }
  }, [listo, filtro, orden, version])

  // INBAL-321: el listado vive en la dirección (Atrás y recargar lo conservan) y se recuerda
  // en esta pestaña para el enlace "← Obras" de la página completa de una obra.
  const ruta = useMemo(
    () =>
      rutaGaleria({ q: qActiva, acervo, estado, orden, autor: autor?.id ?? null, paginas: pagina }),
    [qActiva, acervo, estado, orden, autor, pagina],
  )
  useEffect(() => {
    if (!listo || isInDrawer || window.location.pathname !== RUTA_GALERIA) return
    if (window.location.pathname + window.location.search !== ruta) {
      window.history.replaceState(null, '', ruta)
    }
    guardarGaleria(window.sessionStorage, ruta, alturaPorRestaurar.current ?? window.scrollY)
    // También cuando otra cosa cambia la dirección (el menú, la lista de Payload).
  }, [listo, isInDrawer, ruta, parametros])
  useEffect(() => {
    if (isInDrawer) return
    const guardar = () => {
      // Al salir hacia una obra, la dirección cambia y la página sube antes de desmontar la
      // galería: esa altura ya no es del listado.
      if (window.location.pathname !== RUTA_GALERIA || alturaPorRestaurar.current !== null) return
      guardarGaleria(
        window.sessionStorage,
        window.location.pathname + window.location.search,
        window.scrollY,
      )
    }
    let marco = 0
    const alDesplazar = () => {
      cancelAnimationFrame(marco)
      marco = requestAnimationFrame(guardar)
    }
    window.addEventListener('scroll', alDesplazar, { passive: true })
    return () => {
      cancelAnimationFrame(marco)
      window.removeEventListener('scroll', alDesplazar)
    }
  }, [isInDrawer])
  // Ya con las obras en pantalla, regresa a la altura en que estaba.
  useEffect(() => {
    const y = alturaPorRestaurar.current
    if (cargando || y === null) return
    alturaPorRestaurar.current = null
    window.scrollTo({ top: y, behavior: 'instant' })
  }, [cargando])

  // Conteos de cada chip con los demás filtros aplicados (un solo viaje al servidor).
  useEffect(() => {
    if (!listo) return
    let vigente = true
    const p = new URLSearchParams({ q: qActiva, acervo, estado })
    if (autor) p.set('autor', String(autor.id))
    pedir<{ estados: Record<Estado, number>; acervos: Record<string, number> }>(
      `/api/obras-panel/conteos?${p}`,
    )
      .then((r) => {
        if (!vigente) return
        setConteosEstado(r.estados)
        setConteosAcervo(r.acervos)
      })
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [listo, qActiva, acervo, estado, autor, version])

  async function cargarMas() {
    const siguiente = pagina + 1
    const r = await pedir<{ docs: Obra[]; hasNextPage: boolean }>(
      urlObras(filtro, { limit: POR_PAGINA, page: siguiente, sort: orden, depth: 1 }),
    )
    setObras((prev) => [...prev, ...r.docs])
    setHayMas(r.hasNextPage)
    setPagina(siguiente)
  }

  const refrescar = useCallback(() => setVersion((v) => v + 1), [])

  async function guardar(ids: number[], datos: Partial<Obra>) {
    const partes: string[] = []
    aQuery('where[id][in]', ids.join(','), partes)
    // Una sola obra por su id: así el error trae el motivo del campo y no solo su nombre.
    const url = ids.length === 1 ? `/api/obras/${ids[0]}` : `/api/obras?${partes.join('&')}`
    await pedir(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    })
    // Actualización inmediata en pantalla; los conteos se recalculan.
    setObras((prev) => prev.map((o) => (ids.includes(o.id) ? { ...o, ...datos } : o)))
    setVersion((v) => v + 1)
  }

  // Cambia varias obras y ofrece "Deshacer" con los valores que tenían antes.
  async function actualizar(ids: number[], datos: Partial<Obra>, mensaje: string) {
    const campos = Object.keys(datos) as (keyof Obra)[]
    const antes = obras
      .filter((o) => ids.includes(o.id))
      .map((o) => ({
        id: o.id,
        datos: Object.fromEntries(campos.map((c) => [c, o[c]])) as Partial<Obra>,
      }))
    try {
      await guardar(ids, datos)
      toast.success(mensaje, {
        action: {
          label: 'Deshacer',
          onClick: async () => {
            try {
              for (const a of antes) await guardar([a.id], a.datos)
              toast.success('Cambio deshecho')
            } catch {
              toast.error('No se pudo deshacer.')
            }
          },
        },
      })
    } catch (e) {
      toast.error(e instanceof Rechazo ? e.message : 'No se pudo guardar el cambio.')
    }
  }

  function alternarSeleccion(id: number) {
    setSeleccion((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  const ids = useMemo(() => [...seleccion], [seleccion])
  const filtrosExportar = useMemo(
    () => ({ q: qActiva, acervo, estado, orden, autor }),
    [qActiva, acervo, estado, orden, autor],
  )
  const abrir = (o: Obra) =>
    isInDrawer && onSelect
      ? onSelect({ collectionSlug: 'obras', doc: o, docID: String(o.id) })
      : setEditando(o.id)
  const seleccionable = (o: Obra) => editaAcervo(user, o.museo) || publica

  // Mismos controles en el mosaico y en la lista (INBAL-327).
  const casilla = (o: Obra) => (
    <input
      type="checkbox"
      checked={seleccion.has(o.id)}
      disabled={!seleccionable(o)}
      onChange={() => alternarSeleccion(o.id)}
      aria-label={`Seleccionar ${o.titulo}`}
    />
  )
  // INBAL-353: quien no publica (editor de acervo) ve el estado, no un interruptor que no
  // puede usar. Publicar u ocultar queda en la bitácora y el aviso ofrece "Deshacer".
  const interruptor = (o: Obra) =>
    !publica ? (
      <span className="inbal-switch inbal-switch--estado">
        {o.publicada ? 'Publicada' : 'Oculta'}
      </span>
    ) : (
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(o.publicada)}
        className="inbal-switch"
        disabled={!puedePublicar(o)}
        title={puedePublicar(o) ? undefined : 'Falta que el responsable de su acervo la apruebe'}
        onClick={() =>
          actualizar(
            [o.id],
            { publicada: !o.publicada },
            o.publicada ? `"${o.titulo}" ya no se ve en el sitio` : `"${o.titulo}" publicada`,
          )
        }
      >
        <span className="inbal-switch__pista" aria-hidden="true" />
        {o.publicada ? 'Publicada' : 'Oculta'}
      </button>
    )
  const etiquetaAcervo = (museo: string) => ETIQUETAS_CORTAS[museo] ?? museo
  // Los de la lista y los que trae el conteo (acervos dados de alta en el panel), sin los
  // que ya tienen chip; el elegido se conserva aunque hoy no tenga obras.
  const otrosAcervos = [
    ...new Set([
      ...MUSEOS.map((m) => m.value as string),
      ...Object.keys(conteosAcervo),
      ...(acervo ? [acervo] : []),
    ]),
  ].filter((c) => c && !EN_CHIP.has(c))
  // Selección de todas las cargadas desde la cabecera de la lista.
  const marcables = obras.filter(seleccionable)
  const todasMarcadas = marcables.length > 0 && marcables.every((o) => seleccion.has(o.id))
  function alternarTodas() {
    setSeleccion((prev) => {
      const n = new Set(prev)
      for (const o of marcables) {
        if (todasMarcadas) n.delete(o.id)
        else n.add(o.id)
      }
      return n
    })
  }
  const columnaOrdenable = (clave: string, etiqueta: string) => {
    const valor = ORDEN_COLUMNA[clave]
    const activa = valor === orden
    return (
      <th scope="col" aria-sort={activa ? 'ascending' : undefined}>
        {valor ? (
          <button
            type="button"
            className="inbal-registros__orden"
            data-orden={activa ? 'asc' : undefined}
            onClick={() => setOrden(valor)}
          >
            {etiqueta}
          </button>
        ) : (
          etiqueta
        )}
      </th>
    )
  }

  const plural = (n: number) => (n === 1 ? '1 obra' : `${n} obras`)
  const seleccionadas =
    seleccion.size === 1 ? '1 obra seleccionada' : `${seleccion.size} obras seleccionadas`

  return (
    <div className="inbal-galeria">
      {!isInDrawer && <SetStepNav nav={[{ label: 'Obras' }]} />}

      {isInDrawer && (
        <CabeceraSelector
          titulo="Elige una obra"
          ayuda="Haz clic en una obra para seleccionarla."
        />
      )}
      <header className="inbal-galeria__cabeza">
        <div>
          {!isInDrawer && (
            <h1>
              {estado === 'en-revision'
                ? 'Por aprobar'
                : estado === 'por-publicar'
                  ? 'Por publicar'
                  : 'Obras'}
            </h1>
          )}
          <p>
            {cargando
              ? 'Cargando…'
              : `${total.toLocaleString('es-MX')} ${total === 1 ? 'obra' : 'obras'}`}
            {estado === 'en-revision' &&
              (esSuperadmin(user) || user?.rol === 'responsable'
                ? ' · Ábrelas para aprobar o devolver.'
                : ' · El responsable de su acervo las revisa antes de que salgan al sitio.')}
            {estado === 'por-publicar' && ' · Aprobadas por su acervo; falta publicarlas.'}
          </p>
          {/* INBAL-321: la galería recuerda búsqueda y filtros; aquí se quitan de una vez. */}
          {hayFiltros && (
            <button
              type="button"
              className="inbal-enlace inbal-galeria__limpiar"
              onClick={limpiarFiltros}
            >
              Limpiar filtros
            </button>
          )}
        </div>
        <div className="inbal-galeria__herramientas">
          <label className="inbal-buscar">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="inbal-oculto">Buscar obras</span>
            <input
              ref={busqueda}
              type="search"
              placeholder="Título, autor, No. SIGROPAM o de Pago en Especie"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <kbd>/</kbd>
          </label>
          <select
            className="inbal-select"
            value={orden}
            onChange={(e) => setOrden(e.target.value as Orden)}
            aria-label="Ordenar"
          >
            {ORDENES.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </select>
          {/* INBAL-332: las acciones van juntas; si no caben junto al buscador bajan en bloque. */}
          <div className="inbal-galeria__acciones">
            {!isInDrawer && cargaObras(user) && (
              <Link className="inbal-btn" href="/admin/importar-obras">
                Importar Excel
              </Link>
            )}
            {!isInDrawer && exportaObras(user) && (
              <BotonExportar seleccion={ids} filtros={filtrosExportar} hayFiltros={hayFiltros} />
            )}
            <EnlacePapelera coleccion="obras" />
            {puedeCrear && (
              <button
                type="button"
                className="inbal-btn inbal-btn--primario"
                onClick={() => setEditando('nueva')}
              >
                + Nueva obra
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="inbal-chips" role="group" aria-label="Filtrar por estado">
        {ESTADOS.map((e) => (
          <button
            key={e.valor}
            type="button"
            className="inbal-chip"
            aria-pressed={estado === e.valor}
            onClick={() => elegirEstado(e.valor)}
          >
            {e.etiqueta}
            <span>{conteosEstado[e.valor] ?? '·'}</span>
          </button>
        ))}
      </div>
      <div
        className="inbal-chips inbal-chips--secundarios"
        role="group"
        aria-label="Filtrar por acervo"
      >
        {ACERVOS.map((a) => (
          <button
            key={a.valor || 'todos'}
            type="button"
            className="inbal-chip"
            aria-pressed={acervo === a.valor}
            onClick={() => setAcervo(a.valor)}
          >
            {a.etiqueta}
            <span>{conteosAcervo[a.valor] ?? '·'}</span>
          </button>
        ))}
        <select
          className="inbal-select inbal-chips__mas"
          aria-label="Más acervos"
          value={EN_CHIP.has(acervo) ? '' : acervo}
          onChange={(e) => setAcervo(e.target.value)}
        >
          <option value="">Más acervos…</option>
          {otrosAcervos.map((clave) => (
            <option key={clave} value={clave}>
              {nombreDeAcervo(clave)} ({conteosAcervo[clave] ?? 0})
            </option>
          ))}
        </select>
      </div>
      <div className="inbal-galeria__vista">
        <FiltroAutor autor={autor} alElegir={setAutor} />
        <div className="inbal-conmutador" role="group" aria-label="Vista">
          {(['mosaico', 'lista'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={vista === v} onClick={() => elegirVista(v)}>
              {v === 'mosaico' ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="4" width="7" height="7" rx="1" />
                  <rect x="13" y="4" width="7" height="7" rx="1" />
                  <rect x="4" y="13" width="7" height="7" rx="1" />
                  <rect x="13" y="13" width="7" height="7" rx="1" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
              {v === 'mosaico' ? 'Mosaico' : 'Lista'}
            </button>
          ))}
        </div>
      </div>

      {cargando && vista === 'lista' ? (
        <div className="inbal-tabla-obras inbal-tabla-obras--cargando" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="inbal-tarjeta--cargando" />
          ))}
        </div>
      ) : cargando ? (
        <div className="inbal-rejilla">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="inbal-tarjeta inbal-tarjeta--cargando" />
          ))}
        </div>
      ) : obras.length === 0 ? (
        <div className="inbal-vacio">
          <b>{hayFiltros ? 'No hay obras con estos filtros' : 'Todavía no hay obras'}</b>
          <p>
            {hayFiltros
              ? 'Prueba con otra búsqueda o quita los filtros.'
              : 'Agrega la primera o impórtalas desde el Excel.'}
          </p>
          {hayFiltros ? (
            <button type="button" className="inbal-btn" onClick={limpiarFiltros}>
              Quitar filtros
            </button>
          ) : (
            puedeCrear && (
              <button
                type="button"
                className="inbal-btn inbal-btn--primario"
                onClick={() => setEditando('nueva')}
              >
                + Nueva obra
              </button>
            )
          )}
        </div>
      ) : vista === 'lista' ? (
        <div className="inbal-tabla-obras">
          <table>
            <caption className="inbal-oculto">
              Obras en lista; la cabecera de Título, Autor y Fecha ordena.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="inbal-tabla-obras__check">
                  <input
                    type="checkbox"
                    checked={todasMarcadas}
                    disabled={marcables.length === 0}
                    onChange={alternarTodas}
                    aria-label="Seleccionar todas las obras cargadas"
                  />
                </th>
                <th scope="col">
                  <span className="inbal-oculto">Imagen</span>
                </th>
                {columnaOrdenable('titulo', 'Título')}
                {columnaOrdenable('autor', 'Autor')}
                {columnaOrdenable('fecha', 'Fecha')}
                <th scope="col">Técnica</th>
                <th scope="col">Acervo</th>
                <th scope="col">No. SIGROPAM</th>
                <th scope="col">No. de Pago en Especie</th>
                <th scope="col">Estado editorial</th>
                <th scope="col">Publicada</th>
              </tr>
            </thead>
            <tbody>
              {obras.map((o) => {
                const src = miniatura(o)
                return (
                  <tr key={o.id} data-seleccionada={seleccion.has(o.id)}>
                    <td className="inbal-tabla-obras__check">{casilla(o)}</td>
                    <td className="inbal-tabla-obras__imagen">
                      {src ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt="" loading="lazy" />
                      ) : (
                        <span className="inbal-tarjeta__sin">Sin imagen</span>
                      )}
                    </td>
                    <td className="inbal-tabla-obras__titulo">
                      <button
                        type="button"
                        onClick={() => abrir(o)}
                        aria-label={`${isInDrawer ? 'Elegir' : 'Editar'} ${o.titulo}`}
                      >
                        {o.titulo}
                      </button>
                    </td>
                    <td data-columna="Autor">{o.autor}</td>
                    <td data-columna="Fecha">{o.fechaTexto ?? o.anioInicio ?? ''}</td>
                    <td data-columna="Técnica">{o.tecnica ?? ''}</td>
                    <td data-columna="Acervo">{etiquetaAcervo(o.museo)}</td>
                    <td data-columna="No. SIGROPAM">{o.sigropam}</td>
                    <td data-columna="No. de Pago en Especie">{o.pagoEspecie ?? ''}</td>
                    <td data-columna="Estado editorial">
                      {o.revision ? (REVISION[o.revision] ?? o.revision) : 'Sin enviar'}
                    </td>
                    <td className="inbal-tabla-obras__publicada">{interruptor(o)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="inbal-rejilla">
          {obras.map((o) => {
            const src = miniatura(o)
            const sel = seleccion.has(o.id)
            return (
              <article key={o.id} className="inbal-tarjeta" data-seleccionada={sel}>
                <button
                  type="button"
                  className="inbal-tarjeta__abrir"
                  onClick={() => abrir(o)}
                  aria-label={`${isInDrawer ? 'Elegir' : 'Editar'} ${o.titulo}`}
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
                    <b>{o.titulo}</b>
                    <small>
                      {o.autor}
                      {o.fechaTexto ? ` · ${o.fechaTexto}` : ''}
                    </small>
                    {(() => {
                      const faltan = [
                        !src && 'Sin imagen',
                        o.anioInicio == null &&
                          !o.fechaTexto?.match(/siglo|s\/f|sin fecha/i) &&
                          'Falta año',
                      ].filter(Boolean) as string[]
                      return faltan.length ? (
                        <span className="inbal-avisos" title="Datos por completar">
                          {faltan.map((f) => (
                            <span key={f}>{f}</span>
                          ))}
                        </span>
                      ) : null
                    })()}
                    {o.revision === 'enviada' && (
                      <span className="inbal-tarjeta__revision">Por aprobar</span>
                    )}
                    <span className="inbal-tarjeta__meta">
                      <span>{etiquetaAcervo(o.museo)}</span>
                      <span
                        className={`inbal-derechos inbal-derechos--${o.derechos ?? 'por-confirmar'}`}
                      >
                        {DERECHOS[o.derechos ?? 'por-confirmar']}
                      </span>
                    </span>
                    {o.editadoPor && typeof o.editadoPor === 'object' && (
                      <span className="inbal-tarjeta__editor">
                        Último cambio: {o.editadoPor.nombre || o.editadoPor.email.split('@')[0]}
                      </span>
                    )}
                  </span>
                </button>

                <label className="inbal-tarjeta__check" title="Seleccionar">
                  {casilla(o)}
                </label>

                <div className="inbal-tarjeta__pie">
                  {interruptor(o)}
                  <a
                    className="inbal-tarjeta__ver"
                    href={`/obras/${o.clavePublica ?? o.sigropam}`}
                    target="_blank"
                    rel="noopener"
                    title={`Ver en ${sitioDelPanel}`}
                    aria-label={`Ver ${o.titulo} en ${sitioDelPanel}`}
                  >
                    ↗
                  </a>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {hayMas && !cargando && (
        <div className="inbal-mas">
          <button type="button" className="inbal-btn" onClick={cargarMas}>
            Cargar más obras
          </button>
        </div>
      )}

      {seleccion.size > 0 && (
        <div className="inbal-lote" role="region" aria-label="Acciones en lote">
          <span className="inbal-lote__conteo">{seleccionadas}</span>
          {publica && (
            <button
              type="button"
              onClick={() =>
                actualizar(ids, { publicada: true }, `${plural(ids.length)} publicadas`)
              }
            >
              Publicar
            </button>
          )}
          {publica && (
            <button
              type="button"
              onClick={() => actualizar(ids, { publicada: false }, `${plural(ids.length)} ocultas`)}
            >
              Ocultar
            </button>
          )}
          <div className="inbal-lote__menu">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuDerechos}
              onClick={() => setMenuDerechos((m) => !m)}
            >
              Derechos
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 15 6-6 6 6" />
              </svg>
            </button>
            {menuDerechos && (
              <div className="inbal-lote__opciones" role="menu">
                {Object.entries(DERECHOS).map(([v, t]) => (
                  <button
                    key={v}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuDerechos(false)
                      actualizar(ids, { derechos: v }, `Derechos: ${t} en ${plural(ids.length)}`)
                    }}
                  >
                    <span className={`inbal-derechos inbal-derechos--${v}`}>{t}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="inbal-lote__sep" />
          <button
            type="button"
            className="inbal-lote__limpiar"
            onClick={() => {
              setSeleccion(new Set())
              setMenuDerechos(false)
            }}
          >
            Quitar selección
          </button>
        </div>
      )}

      {editando !== null && (
        <NavegacionObras.Provider
          value={(() => {
            const i = typeof editando === 'number' ? obras.findIndex((o) => o.id === editando) : -1
            if (i < 0) return null
            return {
              posicion: i + 1,
              total,
              anterior: i > 0 ? () => setEditando(obras[i - 1].id) : null,
              siguiente:
                i < obras.length - 1
                  ? () => setEditando(obras[i + 1].id)
                  : hayMas
                    ? () => cargarMas().then(() => setEditando(obras[i + 1]?.id ?? editando))
                    : null,
            }
          })()}
        >
          <Editor
            key={String(editando)}
            id={editando === 'nueva' ? null : editando}
            alCerrar={() => setEditando(null)}
            alGuardar={refrescar}
          />
        </NavegacionObras.Provider>
      )}
    </div>
  )
}

// Abre el formulario de Payload en el panel lateral sin salir de la galería.
function Editor({
  id,
  alCerrar,
  alGuardar,
}: {
  id: number | null
  alCerrar: () => void
  alGuardar: () => void
}) {
  const [Drawer, , { openDrawer, isDrawerOpen }] = useDocumentDrawer({
    collectionSlug: 'obras',
    id,
  })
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
