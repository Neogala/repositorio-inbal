'use client'

// Selector visual del acercamiento de un detalle de curaduría (INBAL-269).
// A la izquierda está la obra como la recorta el cuadro del recorrido; el editor arrastra
// un recuadro (lo que se verá) y su esquina para hacerlo más chico o más grande. A la
// derecha, la misma imagen con la transformación que aplica el recorrido público.
// Escribe en los campos X, Y y zoom de siempre, que siguen visibles para ajustarlos a mano.
import { useField, useFormFields } from '@payloadcms/ui'
import type { UIFieldClientProps } from 'payload'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'

import { muestraImagen } from '@/lib/derechos'

import {
  aRecuadro,
  centrarEn,
  conZoom,
  deRecuadro,
  describir,
  mover,
  normalizar,
  redimensionar,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomTexto,
  type Acercamiento,
  type Recuadro,
} from '@/lib/acercamiento'

type Media = { url?: string; sizes?: { ficha?: { url?: string } } }
type Obra = { titulo?: string; imagen?: Media | number | null; derechos?: string }
type Imagen = { estado: 'cargando' } | { estado: 'sin-imagen' } | { estado: 'lista'; src: string; restringida: boolean }
type ImagenDe = { obra: unknown; imagen: Imagen }

const idDe = (v: unknown) => (typeof v === 'object' && v ? (v as { id?: unknown }).id : v)

type Arrastre = { modo: 'mover' | 'tamano'; x0: number; y0: number; recuadro: Recuadro; antes: Acercamiento }

export function CampoAcercamiento({ path }: UIFieldClientProps) {
  // path = ...paradas.N.detalles.M.selector: los números son hermanos y la obra es de la parada.
  const base = path.slice(0, path.lastIndexOf('.'))
  const parada = base.replace(/\.detalles\.\d+$/, '')
  const esPrimero = /\.detalles\.0$/.test(base)
  const campoX = useField<number>({ path: `${base}.x` })
  const campoY = useField<number>({ path: `${base}.y` })
  const campoZoom = useField<number>({ path: `${base}.zoom` })
  const idObra = useFormFields(([campos]) => idDe(campos[`${parada}.obra`]?.value))

  const guardado = normalizar({ x: campoX.value, y: campoY.value, zoom: campoZoom.value })
  // Mientras se arrastra se trabaja en un borrador para no reescribir el formulario en cada píxel.
  const [borrador, setBorrador] = useState<Acercamiento | null>(null)
  const actual = borrador ?? guardado
  const recuadro = aRecuadro(actual)

  const cuadro = useRef<HTMLDivElement>(null)
  const arrastre = useRef<Arrastre | null>(null)
  const ultimo = useRef<Acercamiento | null>(null)
  const ids = useId()

  // La imagen se guarda junto con la obra a la que pertenece: si cambia la obra, vuelve a cargar.
  const [leida, setLeida] = useState<ImagenDe | null>(null)
  const imagen: Imagen = leida && leida.obra === idObra ? leida.imagen : { estado: 'cargando' }
  useEffect(() => {
    if (idObra === undefined || idObra === null || idObra === '') return
    const control = new AbortController()
    fetch(`/api/obras/${idObra}?depth=1&select[titulo]=true&select[imagen]=true&select[derechos]=true`, {
      credentials: 'include',
      signal: control.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<Obra>) : null))
      .then((obra) => {
        const m = obra?.imagen && typeof obra.imagen === 'object' ? obra.imagen : null
        const src = m?.sizes?.ficha?.url || m?.url
        setLeida({
          obra: idObra,
          imagen: src
            ? { estado: 'lista', src, restringida: !muestraImagen(obra?.derechos) }
            : { estado: 'sin-imagen' },
        })
      })
      .catch(() => {})
    return () => control.abort()
  }, [idObra])

  function guardar(a: Acercamiento) {
    if (campoX.value !== a.x) campoX.setValue(a.x)
    if (campoY.value !== a.y) campoY.setValue(a.y)
    if (campoZoom.value !== a.zoom) campoZoom.setValue(a.zoom)
  }

  function cambiarBorrador(a: Acercamiento | null) {
    ultimo.current = a
    setBorrador(a)
  }

  // Punto del puntero en fracciones del cuadro.
  function punto(e: { clientX: number; clientY: number }) {
    const r = cuadro.current!.getBoundingClientRect()
    return { px: (e.clientX - r.left) / r.width, py: (e.clientY - r.top) / r.height }
  }

  function empezar(e: PointerEvent<HTMLElement>, modo: Arrastre['modo']) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const { px, py } = punto(e)
    arrastre.current = { modo, x0: px, y0: py, recuadro, antes: actual }
    cambiarBorrador(actual)
  }

  function seguir(e: PointerEvent) {
    const a = arrastre.current
    if (!a) return
    const { px, py } = punto(e)
    const nuevo =
      a.modo === 'mover' ? mover(a.recuadro, px - a.x0, py - a.y0) : redimensionar(a.recuadro, px, py)
    cambiarBorrador(deRecuadro(nuevo, a.antes))
  }

  function terminar() {
    if (!arrastre.current) return
    arrastre.current = null
    if (ultimo.current) guardar(ultimo.current)
    cambiarBorrador(null)
  }

  // Un toque o clic fuera del recuadro lo lleva ahí (si no hay acercamiento, empieza con 2×).
  // Va en el clic (no al apoyar el dedo) para que deslizar sobre la imagen siga desplazando la página.
  function centrar(e: MouseEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('.inbal-acerca__recuadro')) return
    const { px, py } = punto(e)
    const desde = actual.zoom > 1 ? actual : { ...actual, zoom: 2 }
    guardar(deRecuadro(centrarEn(aRecuadro(desde), px, py), desde))
  }

  function teclado(e: KeyboardEvent) {
    const paso = e.shiftKey ? 10 : 1
    const flechas: Record<string, [number, number]> = {
      ArrowLeft: [-paso, 0],
      ArrowRight: [paso, 0],
      ArrowUp: [0, -paso],
      ArrowDown: [0, paso],
    }
    let nuevo: Acercamiento | null = null
    if (flechas[e.key]) {
      const [dx, dy] = flechas[e.key]
      nuevo = normalizar({ ...actual, x: actual.x + dx, y: actual.y + dy })
    } else if (e.key === '+' || e.key === '=') nuevo = conZoom(actual, actual.zoom + (e.shiftKey ? 0.5 : 0.1))
    else if (e.key === '-' || e.key === '_') nuevo = conZoom(actual, actual.zoom - (e.shiftKey ? 0.5 : 0.1))
    else if (e.key === '0' || e.key === 'Home') nuevo = normalizar({ x: 50, y: 50, zoom: 1 })
    if (!nuevo) return
    e.preventDefault()
    guardar(nuevo)
  }

  if (idObra === undefined || idObra === null || idObra === '') {
    return (
      <div className="inbal-acerca inbal-acerca--vacio">
        <p>Elige primero la obra de esta parada para escoger la zona del acercamiento.</p>
      </div>
    )
  }

  const descripcion = describir(actual)
  const posicion = {
    left: `${recuadro.izquierda * 100}%`,
    top: `${recuadro.arriba * 100}%`,
    width: `${recuadro.lado * 100}%`,
    height: `${recuadro.lado * 100}%`,
  }

  return (
    <div className="inbal-acerca" role="group" aria-labelledby={`${ids}-titulo`}>
      <header className="inbal-acerca__encabezado">
        <h4 id={`${ids}-titulo`}>Zona del acercamiento</h4>
        <p>
          Arrastra el recuadro hasta la zona y usa su esquina o la barra para acercar. Con el teclado: flechas
          para moverlo y + o − para acercar.
          {esPrimero && ' El primer detalle suele ser la obra completa (zoom 1).'}
        </p>
      </header>

      {imagen.estado === 'sin-imagen' ? (
        <p className="inbal-acerca__aviso">Esta obra no tiene imagen; el acercamiento no se verá en el recorrido.</p>
      ) : (
        <div className="inbal-acerca__paneles">
          <figure className="inbal-acerca__panel">
            <figcaption>Elige la zona</figcaption>
            <div
              ref={cuadro}
              className="inbal-acerca__cuadro inbal-acerca__cuadro--elegir"
              data-cargando={imagen.estado === 'cargando' || undefined}
              onClick={centrar}
            >
              {/* La imagen y el oscurecido van recortados; el recuadro no, para que su esquina
                  se pueda tomar aunque esté en la orilla. */}
              <div className="inbal-acerca__capa">
                {imagen.estado === 'lista' && (
                  <img className="inbal-acerca__foto" src={imagen.src} alt="" draggable={false} />
                )}
                <div className="inbal-acerca__sombra" data-completa={actual.zoom <= 1 || undefined} style={posicion} />
              </div>
              <div
                className="inbal-acerca__recuadro"
                style={posicion}
                tabIndex={0}
                role="application"
                aria-roledescription="selector de zona"
                aria-label="Zona del acercamiento"
                aria-describedby={`${ids}-estado`}
                onKeyDown={teclado}
                onPointerDown={(e) => empezar(e, 'mover')}
                onPointerMove={seguir}
                onPointerUp={terminar}
                onPointerCancel={terminar}
              >
                <span
                  className="inbal-acerca__esquina"
                  aria-hidden="true"
                  onPointerDown={(e) => empezar(e, 'tamano')}
                  onPointerMove={seguir}
                  onPointerUp={terminar}
                  onPointerCancel={terminar}
                />
              </div>
            </div>
          </figure>

          {/* Así se verá: la misma transformación que Recorrido.tsx aplica a la imagen. El marco
              del recorrido es casi cuadrado en computadora y más ancho que alto en celular. */}
          <div className="inbal-acerca__vistas">
            <span className="inbal-acerca__rotulo">Así se verá en el recorrido</span>
            {(
              [
                ['computadora', 'En computadora'],
                ['celular', 'En celular (aprox.)'],
              ] as const
            ).map(([tipo, nombre]) => (
              <figure key={tipo} className="inbal-acerca__panel">
                <div
                  className={`inbal-acerca__cuadro inbal-acerca__cuadro--vista inbal-acerca__cuadro--${tipo}`}
                  data-testid={`vista-acercamiento-${tipo}`}
                >
                  {imagen.estado === 'lista' && (
                    <img
                      className="inbal-acerca__foto"
                      src={imagen.src}
                      alt=""
                      draggable={false}
                      style={{ transformOrigin: `${actual.x}% ${actual.y}%`, transform: `scale(${actual.zoom})` }}
                    />
                  )}
                </div>
                <figcaption>{nombre}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      <div className="inbal-acerca__controles">
        <label htmlFor={`${ids}-zoom`}>Acercamiento</label>
        <input
          id={`${ids}-zoom`}
          type="range"
          min={ZOOM_MIN}
          max={ZOOM_MAX}
          step={0.1}
          value={actual.zoom}
          aria-valuetext={zoomTexto(actual.zoom)}
          onChange={(e) => guardar(conZoom(actual, Number(e.target.value)))}
        />
        <output htmlFor={`${ids}-zoom`}>{zoomTexto(actual.zoom)}</output>
        <button
          type="button"
          className="inbal-btn inbal-acerca__completa"
          disabled={actual.zoom <= 1 && actual.x === 50 && actual.y === 50}
          onClick={() => guardar(normalizar({ x: 50, y: 50, zoom: 1 }))}
        >
          Obra completa
        </button>
      </div>
      <p id={`${ids}-estado`} className="inbal-acerca__estado" aria-live="polite">
        {descripcion}
        {imagen.estado === 'lista' && imagen.restringida && ' La obra no tiene derechos validados: en el sitio sale sin imagen.'}
      </p>
    </div>
  )
}
