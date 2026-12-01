'use client'

import { usePathname, useRouter } from 'next/navigation'
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from 'react'

import {
  escribirFiltros,
  ordenAlBuscar,
  ordenesDisponibles,
  type FiltrosObras,
  type Orden,
} from '@/lib/filtros-obras'
import { usePanelModal } from '@/components/usePanelModal'
import { normalizar } from '@/lib/normalizar'
import type { Facetas, Monumento, Opcion } from '@/lib/obras'
import { RangoAnios } from './RangoAnios'
import styles from './obras.module.css'

type Props = {
  filtros: FiltrosObras
  facetas: Facetas
  monumentos: Monumento[]
  totalResultados: number
  mostrando: number
  children: ReactNode
}

type ListaFiltro = 'periodos' | 'disciplinas' | 'museos' | 'artistas' | 'tecnicas'

// Ancho mínimo de la tarjeta en cada tamaño de la cuadrícula.
const TAMANOS = [
  { px: 300, icono: '▢', etiqueta: 'Obras grandes' },
  { px: 230, icono: '▤', etiqueta: 'Obras medianas' },
  { px: 170, icono: '▦', etiqueta: 'Obras chicas' },
]

const FRASES_BUSCADOR = ['Busca artistas', 'Busca obras', 'Busca técnicas', 'Busca acervos']

export function ObrasExplorador({
  filtros,
  facetas,
  monumentos,
  totalResultados,
  mostrando,
  children,
}: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const [pendiente, startTransition] = useTransition()
  const [panelAbierto, setPanelAbierto] = useState(false)
  const [tamano, setTamano] = useState(230)
  const [vista, setVista] = useState<'cuadricula' | 'lista'>('cuadricula')
  // En celular los filtros son un panel modal; en escritorio, una columna fija.
  const panelFiltros = useRef<HTMLElement>(null)
  usePanelModal(panelAbierto, panelFiltros, () => setPanelAbierto(false))
  const [q, setQ] = useState(filtros.q)
  // Lo último que este campo mandó a la URL.
  const [enviada, setEnviada] = useState(filtros.q)

  // Mantener el campo en sincronía si la búsqueda cambia desde fuera (encabezado,
  // chips, atrás/adelante), pero no cuando la URL solo alcanza lo que ya mandamos:
  // si el usuario siguió escribiendo, eso borraría las letras nuevas.
  const [qPrevia, setQPrevia] = useState(filtros.q)
  if (filtros.q !== qPrevia) {
    setQPrevia(filtros.q)
    if (filtros.q !== enviada) {
      setQ(filtros.q)
      setEnviada(filtros.q)
    }
  }

  // INBAL-339: el orden que había antes de buscar, para regresar a él al borrar la búsqueda.
  const ordenPrevio = useRef<Orden | null>(null)

  function aplicar(cambios: Partial<FiltrosObras>) {
    const siguiente = { ...filtros, ...cambios }
    // Cualquier cambio de filtro regresa a la primera página.
    if (!('pagina' in cambios)) siguiente.pagina = 1
    // Al empezar a buscar se ordena por relevancia; al borrar la búsqueda, como antes.
    if ('q' in cambios && !('orden' in cambios)) {
      const t = ordenAlBuscar(filtros, cambios.q ?? '', ordenPrevio.current)
      ordenPrevio.current = t.previo
      siguiente.orden = t.orden
    }
    const qs = escribirFiltros(siguiente).toString()
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    })
  }

  // Búsqueda mientras se escribe, con una pausa corta.
  const buscarTexto = useEffectEvent((texto: string) => {
    if (texto === filtros.q) return
    setEnviada(texto)
    aplicar({ q: texto })
  })
  useEffect(() => {
    const t = setTimeout(() => buscarTexto(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])

  function alternar(campo: ListaFiltro, valor: string) {
    const actual = filtros[campo]
    aplicar({
      [campo]: actual.includes(valor) ? actual.filter((v) => v !== valor) : [...actual, valor],
    })
  }

  // Cada monumento son todos los nombres con los que su autor aparece en el catálogo.
  function alternarMonumento(etiqueta: string) {
    const valores = monumentos.find((m) => m.etiqueta === etiqueta)?.valores ?? []
    const elegido = valores.every((v) => filtros.artistas.includes(v))
    aplicar({
      artistas: elegido
        ? filtros.artistas.filter((v) => !valores.includes(v))
        : [...new Set([...filtros.artistas, ...valores])],
    })
  }

  function limpiar() {
    setQ('')
    setEnviada('')
    aplicar({
      q: '',
      periodos: [],
      disciplinas: [],
      museos: [],
      artistas: [],
      tecnicas: [],
      desde: null,
      hasta: null,
      conImagen: false,
    })
  }

  // Filtros activos para que el buscador de cada faceta cuente con ellos (INBAL-340).
  const contexto = escribirFiltros({ ...filtros, pagina: 1 }).toString()

  return (
    <>
      <div className={`wrap ${styles.barra}`}>
        <div className={styles.buscador}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <label htmlFor="q-obras" className="visually-hidden">
            Buscar en la colección
          </label>
          <input
            id="q-obras"
            type="search"
            placeholder="Busca por título, artista, técnica, acervo o No. SIGROPAM"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
          />
          <TextoBuscador />
        </div>
        <div className={styles.controles}>
          <label htmlFor="orden-obras">Orden</label>
          <select
            id="orden-obras"
            value={filtros.orden}
            onChange={(e) => aplicar({ orden: e.target.value as Orden })}
          >
            {ordenesDisponibles(filtros.q).map(([valor, etiqueta]) => (
              <option key={valor} value={valor}>
                {etiqueta}
              </option>
            ))}
          </select>
          <div
            className={`${styles.selector} ${styles.selectorTamano}`}
            role="group"
            aria-label="Tamaño de las obras"
          >
            {TAMANOS.map((t) => (
              <button
                key={t.px}
                type="button"
                aria-label={t.etiqueta}
                aria-pressed={tamano === t.px}
                onClick={() => setTamano(t.px)}
              >
                {t.icono}
              </button>
            ))}
          </div>
          <div className={styles.selector} role="group" aria-label="Forma de ver las obras">
            <button
              type="button"
              aria-label="Ver en cuadrícula"
              aria-pressed={vista === 'cuadricula'}
              onClick={() => setVista('cuadricula')}
            >
              ◫
            </button>
            <button
              type="button"
              aria-label="Ver en lista"
              aria-pressed={vista === 'lista'}
              onClick={() => setVista('lista')}
            >
              ☰
            </button>
          </div>
        </div>
      </div>

      <div className={`wrap ${styles.cols}`}>
        <aside
          ref={panelFiltros}
          className={styles.filtros}
          data-abierto={panelAbierto}
          aria-label="Filtros"
          role={panelAbierto ? 'dialog' : undefined}
          aria-modal={panelAbierto || undefined}
        >
          <button
            type="button"
            className={styles.cerrarPanel}
            onClick={() => setPanelAbierto(false)}
            aria-label="Cerrar filtros"
          >
            ✕
          </button>
          <div className={styles.filtrosTop}>
            <h2>Filtros</h2>
            <button type="button" className={styles.limpiar} onClick={limpiar}>
              Limpiar todo
            </button>
          </div>

          <Grupo titulo="Artista" contador={filtros.artistas.length}>
            <Combo
              campo="artistas"
              contexto={contexto}
              opciones={facetas.artistas}
              seleccion={filtros.artistas}
              placeholder="Buscar artista…"
              onAlternar={(v) => alternar('artistas', v)}
            />
          </Grupo>

          {monumentos.length > 0 && (
            <Grupo titulo="Monumentos artísticos">
              <Chips
                opciones={monumentos.map((m) => ({
                  valor: m.etiqueta,
                  etiqueta: m.etiqueta,
                  total: m.total,
                }))}
                seleccion={monumentos
                  .filter((m) => m.valores.every((v) => filtros.artistas.includes(v)))
                  .map((m) => m.etiqueta)}
                onAlternar={alternarMonumento}
              />
            </Grupo>
          )}

          <Grupo titulo="Año">
            <RangoAnios
              className={styles.rangoAnios}
              claseMensaje={styles.rangoMensaje}
              desde={filtros.desde}
              hasta={filtros.hasta}
              etiquetaDesde="Año desde"
              etiquetaHasta="Año hasta"
              onAplicar={(desde, hasta) => aplicar({ desde, hasta })}
            />
          </Grupo>

          {/* Del catálogo de Periodos y buscador como Disciplina (INBAL-356). Sin obras
              ligadas a un periodo no hay qué ofrecer. */}
          {facetas.periodos.length > 0 && (
            <Grupo titulo="Período" contador={filtros.periodos.length}>
              <Combo
                campo="periodos"
                contexto={contexto}
                opciones={facetas.periodos}
                seleccion={filtros.periodos}
                placeholder="Buscar período…"
                onAlternar={(v) => alternar('periodos', v)}
              />
            </Grupo>
          )}

          {/* Buscador como Técnica: con el catálogo completo eran 41 botones (INBAL-335). */}
          <Grupo titulo="Disciplina" contador={filtros.disciplinas.length}>
            <Combo
              campo="disciplinas"
              contexto={contexto}
              opciones={facetas.disciplinas}
              seleccion={filtros.disciplinas}
              placeholder="Buscar disciplina…"
              onAlternar={(v) => alternar('disciplinas', v)}
            />
          </Grupo>

          <Grupo titulo="Técnica" contador={filtros.tecnicas.length}>
            <Combo
              campo="tecnicas"
              contexto={contexto}
              opciones={facetas.tecnicas}
              seleccion={filtros.tecnicas}
              placeholder="Buscar técnica…"
              onAlternar={(v) => alternar('tecnicas', v)}
            />
          </Grupo>

          <Grupo titulo="Acervo">
            <Chips
              opciones={facetas.museos}
              seleccion={filtros.museos}
              onAlternar={(v) => alternar('museos', v)}
            />
          </Grupo>

          <div className={styles.grupo}>
            <button
              type="button"
              role="switch"
              aria-checked={filtros.conImagen}
              className={styles.interruptor}
              onClick={() => aplicar({ conImagen: !filtros.conImagen })}
            >
              <span className={styles.caja} /> Solo con imagen
            </button>
          </div>
        </aside>

        <section aria-busy={pendiente}>
          <div className={styles.toolbar}>
            <button
              type="button"
              className={styles.abrirPanel}
              onClick={() => setPanelAbierto(true)}
            >
              Filtros
            </button>
            <span className={styles.conteo} aria-live="polite">
              Mostrando <b>{mostrando}</b> de <b>{totalResultados}</b> obras
            </span>
          </div>

          <FiltrosActivos filtros={filtros} facetas={facetas} aplicar={aplicar} />

          <div
            className={styles.resultados}
            data-pendiente={pendiente}
            data-vista={vista}
            style={{ '--tile': `${tamano}px` } as CSSProperties}
          >
            {children}
          </div>
        </section>
      </div>
    </>
  )
}

// Texto animado sobre el buscador; el placeholder real se ve al enfocar el campo.
function TextoBuscador() {
  const [texto, setTexto] = useState(FRASES_BUSCADOR[0])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frase = 0
    let letras = FRASES_BUSCADOR[0].length
    let borrando = true
    let temporizador: ReturnType<typeof setTimeout>

    function avanzar() {
      const palabra = FRASES_BUSCADOR[frase]
      letras += borrando ? -1 : 1
      setTexto(palabra.slice(0, letras))
      if (borrando && letras === 0) {
        borrando = false
        frase = (frase + 1) % FRASES_BUSCADOR.length
        temporizador = setTimeout(avanzar, 350)
      } else if (!borrando && letras === palabra.length) {
        borrando = true
        temporizador = setTimeout(avanzar, 1300)
      } else {
        temporizador = setTimeout(avanzar, borrando ? 35 : 65)
      }
    }

    temporizador = setTimeout(avanzar, 1300)
    return () => clearTimeout(temporizador)
  }, [])

  return (
    <span className={styles.textoBuscador} aria-hidden="true">
      {texto}
      <span className={styles.cursorBuscador} />
    </span>
  )
}

function Grupo({
  titulo,
  contador,
  children,
}: {
  titulo: string
  contador?: number
  children: ReactNode
}) {
  return (
    <div className={styles.grupo}>
      <h3>
        {titulo} {contador ? <span className={styles.n}>{contador}</span> : null}
      </h3>
      {children}
    </div>
  )
}

function Chips({
  opciones,
  seleccion,
  onAlternar,
}: {
  opciones: Opcion[]
  seleccion: string[]
  onAlternar: (valor: string) => void
}) {
  return (
    <div className={styles.chips}>
      {opciones.map((o) => {
        const elegida = seleccion.includes(o.valor)
        return (
          <button
            key={o.valor}
            type="button"
            className={styles.opcion}
            aria-pressed={elegida}
            // Sin obras con los demás filtros no se puede elegir; la elegida sí se quita
            // (INBAL-340).
            disabled={o.total === 0 && !elegida}
            onClick={() => onAlternar(o.valor)}
          >
            {o.etiqueta} <span className={styles.total}>{o.total}</span>
          </button>
        )
      })}
    </div>
  )
}

const MAX_OPCIONES = 50

function Combo({
  campo,
  contexto,
  opciones,
  seleccion,
  placeholder,
  onAlternar,
}: {
  campo: 'artistas' | 'tecnicas' | 'disciplinas' | 'periodos'
  // Filtros activos en la URL, para que las coincidencias del servidor traigan sus conteos.
  contexto: string
  opciones: Opcion[]
  seleccion: string[]
  placeholder: string
  onAlternar: (valor: string) => void
}) {
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  // Coincidencias del servidor para lo escrito; sin texto se usan las más frecuentes.
  const [remotas, setRemotas] = useState<{ termino: string; opciones: Opcion[] } | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const listaId = useId()

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  const termino = normalizar(texto.trim())
  useEffect(() => {
    if (!termino) return
    const control = new AbortController()
    const t = setTimeout(() => {
      const p = new URLSearchParams(contexto)
      p.set('campo', campo)
      p.set('termino', termino)
      fetch(`/obras/opciones?${p}`, { signal: control.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((o: Opcion[]) => setRemotas({ termino: `${contexto}|${termino}`, opciones: o }))
        .catch(() => {})
    }, 150)
    return () => {
      clearTimeout(t)
      control.abort()
    }
  }, [campo, contexto, termino])

  // Mientras llega la respuesta se filtra lo que ya se tiene.
  const visibles = (
    !termino
      ? opciones
      : remotas?.termino === `${contexto}|${termino}`
        ? remotas.opciones
        : opciones.filter((o) => normalizar(o.etiqueta).includes(termino))
  ).slice(0, MAX_OPCIONES)
  const indice = Math.min(activo, Math.max(visibles.length - 1, 0))
  const idOpcion = (i: number) => `${listaId}-op-${i}`
  // Sin obras con los demás filtros: se ve atenuada y no se elige; la ya elegida sí se quita
  // (INBAL-340).
  const inactiva = (o: Opcion) => o.total === 0 && !seleccion.includes(o.valor)

  function elegir(o: Opcion | undefined) {
    if (!o || inactiva(o)) return
    onAlternar(o.valor)
    setTexto('')
    setActivo(0)
  }

  function teclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setAbierto(true)
      const paso = e.key === 'ArrowDown' ? 1 : -1
      setActivo((indice + paso + visibles.length) % Math.max(visibles.length, 1))
    } else if (e.key === 'Home' && abierto) {
      e.preventDefault()
      setActivo(0)
    } else if (e.key === 'End' && abierto) {
      e.preventDefault()
      setActivo(visibles.length - 1)
    } else if (e.key === 'Enter' && abierto && visibles.length) {
      e.preventDefault()
      elegir(visibles[indice])
    } else if (e.key === 'Escape') {
      setAbierto(false)
    } else if (e.key === 'Backspace' && !texto && seleccion.length) {
      onAlternar(seleccion[seleccion.length - 1])
    }
  }

  // La opción activa siempre a la vista al moverse con flechas.
  useEffect(() => {
    if (abierto)
      document.getElementById(`${listaId}-op-${indice}`)?.scrollIntoView({ block: 'nearest' })
  }, [abierto, indice, listaId])

  return (
    <div className={styles.combo} ref={raiz}>
      <div className={styles.comboCampo} onClick={() => setAbierto(true)}>
        {seleccion.map((v) => (
          <span key={v} className={styles.comboChip}>
            {v}
            <button
              type="button"
              aria-label={`Quitar filtro: ${v}`}
              onClick={(e) => {
                // Quitar no abre la lista (el clic llegaba al campo).
                e.stopPropagation()
                onAlternar(v)
              }}
            >
              ✕
            </button>
          </span>
        ))}
        <input
          type="text"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={listaId}
          aria-autocomplete="list"
          aria-activedescendant={abierto && visibles.length ? idOpcion(indice) : undefined}
          aria-label={placeholder}
          placeholder={placeholder}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setActivo(0)
            setAbierto(true)
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={teclado}
        />
      </div>
      {abierto && (
        <ul id={listaId} role="listbox" aria-multiselectable="true" className={styles.comboLista}>
          {visibles.length === 0 && <li className={styles.comboVacio}>Sin resultados</li>}
          {visibles.map((o, i) => {
            const sel = seleccion.includes(o.valor)
            return (
              <li
                key={o.valor}
                id={idOpcion(i)}
                role="option"
                aria-selected={sel}
                aria-disabled={inactiva(o) || undefined}
                data-activo={i === indice}
                className={styles.comboItem}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActivo(i)}
                onClick={() => elegir(o)}
              >
                <span className={styles.check}>{sel ? '✓' : ''}</span>
                <span>{o.etiqueta}</span>
                <span className={styles.total}>{o.total}</span>
              </li>
            )
          })}
          {!termino && opciones.length >= MAX_OPCIONES - 20 && (
            <li className={styles.comboVacio}>Escribe para buscar entre todos</li>
          )}
        </ul>
      )}
    </div>
  )
}

function FiltrosActivos({
  filtros,
  facetas,
  aplicar,
}: {
  filtros: FiltrosObras
  facetas: Facetas
  aplicar: (c: Partial<FiltrosObras>) => void
}) {
  const chips: { clave: string; texto: string; quitar: () => void }[] = []
  if (filtros.q)
    chips.push({ clave: 'q', texto: `“${filtros.q}”`, quitar: () => aplicar({ q: '' }) })
  const listas: ListaFiltro[] = ['periodos', 'disciplinas', 'museos', 'artistas', 'tecnicas']
  for (const campo of listas) {
    for (const v of filtros[campo]) {
      const etiqueta =
        campo === 'museos' ? (facetas.museos.find((m) => m.valor === v)?.etiqueta ?? v) : v
      chips.push({
        clave: `${campo}-${v}`,
        texto: etiqueta,
        quitar: () => aplicar({ [campo]: filtros[campo].filter((x) => x !== v) }),
      })
    }
  }
  if (filtros.desde != null || filtros.hasta != null) {
    chips.push({
      clave: 'anios',
      texto: `${filtros.desde ?? '…'} – ${filtros.hasta ?? '…'}`,
      quitar: () => aplicar({ desde: null, hasta: null }),
    })
  }
  if (filtros.conImagen) {
    chips.push({ clave: 'img', texto: 'Con imagen', quitar: () => aplicar({ conImagen: false }) })
  }
  if (!chips.length) return null

  return (
    <div className={styles.activos}>
      {/* INBAL-346: todo el chip quita el filtro; la X sola medía 15 px, menos que los 24
          que pide WCAG 2.5.8. */}
      {chips.map((c) => (
        <button
          key={c.clave}
          type="button"
          className={styles.activo}
          aria-label={`Quitar filtro: ${c.texto}`}
          onClick={c.quitar}
        >
          {c.texto}
          <span className={styles.activoX} aria-hidden="true">
            ✕
          </span>
        </button>
      ))}
    </div>
  )
}
