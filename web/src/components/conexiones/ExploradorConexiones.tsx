'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react'

import obrasStyles from '@/components/obras/obras.module.css'
import type { AtributoNodo, Centro, ObraNodo, ResultadosBusqueda } from '@/lib/conexiones'
import {
  escribirPedido,
  EXPLICACIONES,
  plural,
  TIPOS,
  type PedidoCentro,
  type TipoNodo,
} from '@/lib/conexiones-reglas'
import { MapaRelaciones, MAXIMO_EN_MAPA, type NodoMapa } from './MapaRelaciones'
import styles from './conexiones.module.css'

// INBAL-333: Conexiones del acervo, portado de conexiones-v3.html y conexiones/v3/vista.js
// del prototipo. El servidor manda el primer centro ya armado (la página se ve sin JS); al
// elegir otra obra o atributo se pide a /conexiones/datos y se agrega al recorrido.

const pedidoDe = (c: Centro): PedidoCentro =>
  c.tipo === 'obra'
    ? { tipo: 'obra', clave: c.obra.clave }
    : { tipo: 'atributo', relacion: c.atributo.tipo, valor: c.atributo.valor }

const pedidoObra = (o: ObraNodo): PedidoCentro => ({ tipo: 'obra', clave: o.clave })
const pedidoAtributo = (a: AtributoNodo): PedidoCentro => ({
  tipo: 'atributo',
  relacion: a.tipo,
  valor: a.valor,
})

const MOVIMIENTO = '(prefers-reduced-motion: reduce)'
const menosMovimiento = () => matchMedia(MOVIMIENTO).matches
function suscribirMovimiento(avisar: () => void) {
  const m = matchMedia(MOVIMIENTO)
  m.addEventListener('change', avisar)
  return () => m.removeEventListener('change', avisar)
}

const hrefDe = (p: PedidoCentro) => `/conexiones?${escribirPedido(p)}`
const etiquetaDe = (c: Centro) => (c.tipo === 'obra' ? c.obra.titulo : c.atributo.etiqueta)

function Etiqueta({ tipo }: { tipo: TipoNodo }) {
  return (
    <span className={styles.tag} data-tipo={tipo}>
      {TIPOS[tipo].etiqueta}
    </span>
  )
}

function Miniatura({ obra }: { obra: ObraNodo }) {
  return obra.imagen ? (
    <Image
      src={obra.imagen.src}
      alt=""
      width={obra.imagen.width}
      height={obra.imagen.height}
      sizes="(max-width: 720px) 50vw, 220px"
    />
  ) : (
    <span className={styles.sinImagen}>Imagen no disponible</span>
  )
}

// Liga que funciona sin JS (abre /conexiones?obra=...) y con JS cambia el centro sin recargar.
function Liga({
  pedido,
  alElegir,
  className,
  children,
  dataTipo,
}: {
  pedido: PedidoCentro
  alElegir: (p: PedidoCentro) => void
  className?: string
  children: React.ReactNode
  dataTipo?: string
}) {
  const alHacerClic = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    alElegir(pedido)
  }
  return (
    <a href={hrefDe(pedido)} onClick={alHacerClic} className={className} data-tipo={dataTipo}>
      {children}
    </a>
  )
}

function TarjetaObra({ obra, alElegir }: { obra: ObraNodo; alElegir: (p: PedidoCentro) => void }) {
  return (
    <Liga pedido={pedidoObra(obra)} alElegir={alElegir} className={styles.tarjeta} dataTipo="obra">
      <span className={styles.lImg}>
        <Miniatura obra={obra} />
      </span>
      <span className={styles.lBody}>
        <strong>{obra.titulo}</strong>
        <small>{[obra.autor, obra.fecha].filter(Boolean).join(' · ')}</small>
      </span>
    </Liga>
  )
}

function Buscador({ alElegir }: { alElegir: (p: PedidoCentro) => void }) {
  const [q, setQ] = useState('')
  const [respuesta, setR] = useState<ResultadosBusqueda | null>(null)
  const [abierto, setAbierto] = useState(false)
  const formulario = useRef<HTMLFormElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const idLista = useId()

  // Búsqueda en vivo con pausa de 220 ms, como el prototipo.
  useEffect(() => {
    const texto = q.trim()
    if (!texto) return
    const control = new AbortController()
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/conexiones/datos?q=${encodeURIComponent(texto)}`, {
          signal: control.signal,
        })
        if (!res.ok) throw new Error(String(res.status))
        setR((await res.json()) as ResultadosBusqueda)
        setAbierto(true)
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setR({ atributos: [], obras: [], totalObras: 0 })
      }
    }, 220)
    return () => {
      clearTimeout(t)
      control.abort()
    }
  }, [q])

  useEffect(() => {
    const fuera = (e: globalThis.MouseEvent) => {
      if (!formulario.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('click', fuera)
    return () => document.removeEventListener('click', fuera)
  }, [])

  const cerrar = () => {
    setQ('')
    setR(null)
    setAbierto(false)
  }
  const elegir = (p: PedidoCentro) => {
    cerrar()
    alElegir(p)
  }

  // Con el campo vacío no se muestra la respuesta anterior.
  const r = q.trim() ? respuesta : null
  const total = r ? r.atributos.length + r.totalObras : 0
  const hay = Boolean(r && (r.atributos.length || r.obras.length))

  return (
    <form
      ref={formulario}
      className={styles.buscador}
      role="search"
      aria-label="Buscar en Conexiones"
      autoComplete="off"
      // Sin JS el formulario lleva a la búsqueda de Obras.
      action="/obras"
      onSubmit={(e) => {
        e.preventDefault()
        formulario.current
          ?.querySelector<HTMLButtonElement>(`#${CSS.escape(idLista)} button`)
          ?.click()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          cerrar()
          entrada.current?.focus()
        }
      }}
    >
      <label htmlFor="conexiones-buscar" className="visually-hidden">
        Buscar en todo el acervo
      </label>
      <div className={styles.campo}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          ref={entrada}
          id="conexiones-buscar"
          type="search"
          name="q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => hay && setAbierto(true)}
          placeholder="Título, artista, técnica, acervo o año…"
          aria-controls={idLista}
        />
      </div>
      <p className={styles.cuenta} role="status">
        {r
          ? total
            ? plural(total, 'coincidencia', 'coincidencias')
            : 'Sin coincidencias. Prueba con otro nombre o término.'
          : ''}
      </p>
      <ul
        id={idLista}
        className={styles.coincidencias}
        aria-label="Coincidencias"
        hidden={!abierto || !hay}
      >
        {r?.atributos.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => elegir(pedidoAtributo(a))}>
              <span>
                <Etiqueta tipo={a.tipo} />
                <strong>{a.etiqueta}</strong>
                <small>{plural(a.total, 'obra vinculada', 'obras vinculadas')}</small>
              </span>
            </button>
          </li>
        ))}
        {r?.obras.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => elegir(pedidoObra(o))}>
              <span>
                <Etiqueta tipo="obra" />
                <strong>{o.titulo}</strong>
                <small>{[o.autor, o.acervo, o.fecha].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          </li>
        ))}
        {r && r.totalObras > r.obras.length && (
          <li className={styles.todas}>
            <Link href={`/obras?q=${encodeURIComponent(q.trim())}`}>
              Ver las {r.totalObras.toLocaleString('es-MX')} obras en Obras
            </Link>
          </li>
        )}
      </ul>
    </form>
  )
}

function Foco({ centro }: { centro: Centro }) {
  if (centro.tipo === 'obra') {
    const o = centro.obra
    const img = o.imagenGrande
    return (
      <>
        <div className={styles.fImg}>
          {img ? (
            <Image
              src={img.src}
              alt={img.alt}
              width={img.width}
              height={img.height}
              sizes="380px"
              preload
            />
          ) : (
            <span className={styles.sinImagen}>Imagen no disponible para esta obra</span>
          )}
        </div>
        <div className={styles.fBody}>
          <Etiqueta tipo="obra" />
          <h2>{o.titulo}</h2>
          <p className={styles.fMeta}>
            <b>{o.autor || 'Autor desconocido'}</b> · {o.fecha || 'Sin fecha'} · {o.acervoNombre}
          </p>
          <Link className={styles.btn} href={`/obras/${encodeURIComponent(o.clave)}`}>
            Ver ficha completa →
          </Link>
        </div>
      </>
    )
  }
  const a = centro.atributo
  return (
    <>
      <div className={styles.fIcon} data-tipo={a.tipo}>
        <span aria-hidden="true">{a.etiqueta.charAt(0)}</span>
      </div>
      <div className={styles.fBody}>
        <Etiqueta tipo={a.tipo} />
        <h2>{a.etiqueta}</h2>
        <p className={styles.fCount}>
          {a.total === 1
            ? '1 obra tiene este atributo en el acervo.'
            : `${a.total.toLocaleString('es-MX')} obras comparten este atributo en el acervo.`}
        </p>
        <p className={styles.fCount}>{EXPLICACIONES[a.tipo]}</p>
        {a.enlace && (
          <Link className={styles.btn} href={a.enlace}>
            Ver en Obras →
          </Link>
        )}
      </div>
    </>
  )
}

function Lista({ centro, alElegir }: { centro: Centro; alElegir: (p: PedidoCentro) => void }) {
  if (centro.tipo === 'atributo') {
    const a = centro.atributo
    return (
      <>
        <div className={styles.links}>
          {centro.obras.map((o) => (
            <TarjetaObra key={o.id} obra={o} alElegir={alElegir} />
          ))}
        </div>
        {a.enlace && a.total > centro.obras.length && (
          <p className={styles.mas}>
            <Link href={a.enlace}>Ver las {a.total.toLocaleString('es-MX')} obras en Obras</Link>
          </p>
        )}
      </>
    )
  }
  return (
    <div className={styles.grupos}>
      {centro.grupos.map(({ atributo: a, obras }, i) => {
        const otras = a.total - 1
        return (
          <section
            key={a.id}
            className={styles.grupo}
            data-tipo={a.tipo}
            aria-labelledby={`conexion-${i}`}
          >
            <div className={styles.grupoHead}>
              <div>
                <Etiqueta tipo={a.tipo} />
                <h4 id={`conexion-${i}`}>{a.etiqueta}</h4>
                <p>{EXPLICACIONES[a.tipo]}</p>
              </div>
              <div className={styles.grupoAcciones}>
                <Liga pedido={pedidoAtributo(a)} alElegir={alElegir} className={styles.explorar}>
                  Explorar {TIPOS[a.tipo].etiqueta.toLowerCase()}
                </Liga>
                {a.enlace && otras > obras.length && (
                  <Link href={a.enlace}>Ver las {a.total.toLocaleString('es-MX')} en Obras</Link>
                )}
              </div>
            </div>
            {obras.length ? (
              <>
                <p className={styles.grupoCuenta}>
                  {otras === obras.length
                    ? plural(otras, 'obra más', 'obras más')
                    : `${obras.length} de ${plural(otras, 'obra más', 'obras más')}`}
                </p>
                <div className={styles.links}>
                  {obras.map((o) => (
                    <TarjetaObra key={o.id} obra={o} alElegir={alElegir} />
                  ))}
                </div>
              </>
            ) : (
              <p className={styles.grupoCuenta}>Ninguna otra obra publicada comparte este dato.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}

function IconoPausa({ pausado }: { pausado: boolean }) {
  return pausado ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5v14l11-7z" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" fill="currentColor" />
    </svg>
  )
}

export function ExploradorConexiones({
  inicial,
  aviso,
}: {
  inicial: Centro | null
  aviso: string | null
}) {
  const [camino, setCamino] = useState<Centro[]>(inicial ? [inicial] : [])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(aviso)
  // Con "reducir movimiento" el mapa empieza quieto; el botón manda después.
  const reducido = useSyncExternalStore(suscribirMovimiento, menosMovimiento, () => false)
  const [pausaManual, setPausado] = useState<boolean | null>(null)
  const pausado = pausaManual ?? reducido
  const foco = useRef<HTMLElement>(null)
  const recorrido = useRef<HTMLElement>(null)
  const moverFoco = useRef(false)
  const actual = camino.at(-1) ?? null

  // Tras cambiar de centro: la URL apunta a él (se puede compartir) y el foco pasa a su
  // tarjeta, subiendo hasta el recorrido si la página ya bajó de ahí.
  useEffect(() => {
    if (!moverFoco.current || !actual) return
    moverFoco.current = false
    window.history.replaceState(null, '', hrefDe(pedidoDe(actual)))
    const r = recorrido.current
    if (r) {
      const arriba = r.getBoundingClientRect().top + window.scrollY - 90
      const quieto = menosMovimiento()
      if (window.scrollY > arriba)
        window.scrollTo({ top: arriba, behavior: quieto ? 'auto' : 'smooth' })
    }
    foco.current?.focus({ preventScroll: true })
  }, [actual])

  const visitar = useCallback(
    async (p: PedidoCentro, reiniciar = false) => {
      if (actual && !reiniciar && hrefDe(pedidoDe(actual)) === hrefDe(p)) return
      setCargando(true)
      setError(null)
      try {
        const res = await fetch(`/conexiones/datos?${escribirPedido(p)}`)
        if (!res.ok) throw new Error(String(res.status))
        const c = (await res.json()) as Centro
        moverFoco.current = true
        setCamino((antes) => (reiniciar ? [c] : [...antes, c]))
      } catch {
        setError('No pudimos cargar esa conexión. Intenta de nuevo.')
      } finally {
        setCargando(false)
      }
    },
    [actual],
  )

  const regresarA = (i: number) => {
    moverFoco.current = true
    setCamino((antes) => antes.slice(0, i + 1))
  }

  const satelites: NodoMapa[] = !actual
    ? []
    : actual.tipo === 'obra'
      ? actual.grupos.map((g) => ({
          id: g.atributo.id,
          etiqueta: g.atributo.etiqueta,
          color: TIPOS[g.atributo.tipo].color,
        }))
      : actual.obras.map((o) => ({ id: o.id, etiqueta: o.titulo, color: TIPOS.obra.color }))

  const elegirEnMapa = (id: string) => {
    if (!actual) return
    if (actual.tipo === 'obra') {
      const g = actual.grupos.find((x) => x.atributo.id === id)
      if (g) void visitar(pedidoAtributo(g.atributo))
    } else {
      const o = actual.obras.find((x) => x.id === id)
      if (o) void visitar(pedidoObra(o))
    }
  }

  const tiposEnMapa = [
    ...new Set(
      !actual
        ? []
        : actual.tipo === 'obra'
          ? actual.grupos.slice(0, MAXIMO_EN_MAPA).map((g) => g.atributo.tipo)
          : actual.obras.length
            ? (['obra'] as const)
            : [],
    ),
  ]

  const estado = cargando
    ? 'Cargando…'
    : !actual
      ? 'Aún no hay obras publicadas para explorar.'
      : actual.tipo === 'obra'
        ? actual.grupos.length
          ? plural(actual.grupos.length, 'conexión', 'conexiones')
          : 'Aún sin conexiones registradas.'
        : [
            plural(actual.atributo.total, 'obra', 'obras'),
            actual.atributo.total > actual.obras.length ? `se muestran ${actual.obras.length}` : '',
            actual.obras.length > MAXIMO_EN_MAPA ? 'el mapa muestra ocho' : '',
          ]
            .filter(Boolean)
            .join(' · ')

  return (
    <div className={styles.raiz}>
      <div className={`${obrasStyles.hero} ${styles.hero}`}>
        <div className="wrap">
          <div className={obrasStyles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>Conexiones</b>
          </div>
          <span className="lbl">Explorar el acervo</span>
          <h1>
            Conexiones <em>del acervo</em>
          </h1>
          <p className={styles.intro}>
            Cada obra se enlaza con su artista, su técnica, su disciplina, su década y el museo que
            la resguarda.
          </p>
          <Buscador alElegir={(p) => void visitar(p, true)} />
        </div>
      </div>

      <section className={styles.cuerpo}>
        <div className="wrap">
          <nav ref={recorrido} className={styles.recorrido} aria-label="Camino de exploración">
            <span className={styles.recorridoLbl}>Recorrido:</span>
            {camino.map((c, i) => (
              <span key={`${c.id}-${i}`} className={styles.paso}>
                {i > 0 && (
                  <span className={styles.sep} aria-hidden="true">
                    ›
                  </span>
                )}
                {i === camino.length - 1 ? (
                  <strong aria-current="location">{etiquetaDe(c)}</strong>
                ) : (
                  <button type="button" onClick={() => regresarA(i)}>
                    {etiquetaDe(c)}
                  </button>
                )}
              </span>
            ))}
          </nav>

          {error && (
            <p className={styles.aviso} role="alert">
              {error}
            </p>
          )}

          <div className={styles.layout} aria-busy={cargando}>
            {actual ? (
              <article
                ref={foco}
                className={styles.foco}
                data-tipo={actual.tipo === 'obra' ? 'obra' : actual.atributo.tipo}
                tabIndex={-1}
                aria-label={`Centro: ${etiquetaDe(actual)}`}
              >
                <Foco centro={actual} />
              </article>
            ) : (
              <div />
            )}
            <section className={styles.panel} aria-labelledby="conexiones-relacionadas">
              <div className={styles.panelHead}>
                <div>
                  <span className="lbl">Mapa de relaciones</span>
                  <h2 id="conexiones-relacionadas">
                    {actual?.tipo === 'atributo' ? 'Obras vinculadas' : 'Explora sus atributos'}
                  </h2>
                </div>
                {satelites.length > 0 && (
                  <button
                    type="button"
                    className={styles.giro}
                    aria-pressed={pausado}
                    onClick={() => setPausado(!pausado)}
                  >
                    <IconoPausa pausado={pausado} />
                    {pausado ? 'Reanudar giro' : 'Pausar giro'}
                  </button>
                )}
              </div>
              {actual && (
                <MapaRelaciones
                  centro={{
                    id: actual.id,
                    etiqueta: etiquetaDe(actual),
                    color: TIPOS[actual.tipo === 'obra' ? 'obra' : actual.atributo.tipo].color,
                  }}
                  satelites={satelites}
                  pausado={pausado}
                  onElegir={elegirEnMapa}
                />
              )}
              {tiposEnMapa.length > 0 && (
                <div className={styles.leyenda} aria-hidden="true">
                  {tiposEnMapa.map((t) => (
                    <Etiqueta key={t} tipo={t} />
                  ))}
                </div>
              )}
              <div className={styles.linksHead}>
                <h3>{actual?.tipo === 'atributo' ? 'Todas las obras' : 'Todas las conexiones'}</h3>
                <p role="status">{estado}</p>
              </div>
              {actual && <Lista centro={actual} alElegir={(p) => void visitar(p)} />}
              <p className={styles.nota}>
                Las conexiones salen de los datos registrados de cada obra. La cercanía en el mapa
                no representa semejanza ni influencia artística.
              </p>
            </section>
          </div>
        </div>
      </section>
    </div>
  )
}
