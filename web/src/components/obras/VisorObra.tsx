'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { Difuminado } from '@/components/Difuminado'
import { useTemporizador } from '@/components/useTemporizador'
import { compartirConSistema, copiarTexto, enlacesRedes, MENSAJES_COMPARTIR } from '@/lib/compartir'
import styles from './ficha.module.css'

type Props = {
  src: string
  width: number
  height: number
  alt: string
  // Imagen original para el acercamiento; se descarga solo la primera vez que se hace zoom.
  original?: { src: string; width: number; height: number }
  // Vista previa del panel: la imagen de una obra oculta es privada y el optimizador de
  // Next la pide sin la sesión; se carga directo desde el navegador, que sí la lleva.
  sinOptimizar?: boolean
  vistaPrevia?: string | null
}

const ZOOM = 2.1

// En pantallas táctiles la pista dice "Toca"; en el servidor, "Clic" (lo corrige al hidratar).
const TACTIL = '(hover: none)'
const suscribir = (cb: () => void) => {
  const m = window.matchMedia(TACTIL)
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}

type Punto = { x: number; y: number }

// Tamaño de la obra dentro del marco (object-fit: contain).
function enMarco(r: DOMRect, proporcion: number) {
  return {
    ancho: Math.min(r.width, r.height * proporcion),
    alto: Math.min(r.height, r.width / proporcion),
  }
}

// Acercada, la obra llena todo el marco: al menos ZOOM, o lo que haga falta para que una
// obra muy vertical u horizontal no deje franjas vacías a los lados.
function escalaPara(r: DOMRect, proporcion: number) {
  const { ancho, alto } = enMarco(r, proporcion)
  return Math.max(ZOOM, r.width / ancho, r.height / alto)
}

// Rango del punto de origen (en px dentro del marco) para que, acercada, la orilla de la
// obra nunca entre al marco y asome el fondo.
function limites(r: DOMRect, proporcion: number, escala: number) {
  const { ancho, alto } = enMarco(r, proporcion)
  const eje = (marco: number, obra: number) => {
    const borde = (marco - obra) / 2
    const min = (escala * borde) / (escala - 1)
    const max = (escala * (marco - borde) - marco) / (escala - 1)
    return min > max ? { min: marco / 2, max: marco / 2 } : { min, max }
  }
  return { x: eje(r.width, ancho), y: eje(r.height, alto) }
}

const acotar = (v: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, v))

export function VisorObra({ src, width, height, alt, original, sinOptimizar, vistaPrevia }: Props) {
  const [zoom, setZoom] = useState(false)
  const [pedirOriginal, setPedirOriginal] = useState(false)
  const [originalLista, setOriginalLista] = useState(false)
  const [origen, setOrigen] = useState('50% 50%')
  const [escala, setEscala] = useState(ZOOM)
  // Arrastre con el dedo: dónde empezó y desde qué origen; "movio" evita que soltar
  // después de arrastrar cuente como clic y aleje la imagen.
  const arrastre = useRef<{ inicio: Punto; origen: Punto; movio: boolean } | null>(null)
  const actual = useRef<Punto>({ x: 0, y: 0 })
  const tactil = useSyncExternalStore(
    suscribir,
    () => window.matchMedia(TACTIL).matches,
    () => false,
  )
  const pista = zoom
    ? tactil
      ? 'Arrastra · toca para alejar'
      : 'Mueve el cursor para recorrer · clic para alejar'
    : `${tactil ? 'Toca' : 'Clic'} para acercar`

  function fijar(r: DOMRect, p: Punto, s = escala) {
    const l = limites(r, width / height, s)
    actual.current = { x: acotar(p.x, l.x), y: acotar(p.y, l.y) }
    setOrigen(`${(actual.current.x / r.width) * 100}% ${(actual.current.y / r.height) * 100}%`)
  }

  // Con el cursor, la posición dentro del marco recorre toda la obra de un lado al otro.
  function seguirCursor(r: DOMRect, clientX: number, clientY: number, s = escala) {
    const l = limites(r, width / height, s)
    const fx = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    const fy = Math.min(1, Math.max(0, (clientY - r.top) / r.height))
    fijar(r, { x: l.x.min + fx * (l.x.max - l.x.min), y: l.y.min + fy * (l.y.max - l.y.min) }, s)
  }

  return (
    <button
      type="button"
      className={styles.visor}
      data-zoom={zoom}
      onClick={(e) => {
        if (arrastre.current?.movio) {
          arrastre.current = null
          return
        }
        arrastre.current = null
        const r = e.currentTarget.getBoundingClientRect()
        const s = escalaPara(r, width / height)
        setEscala(s)
        // Con teclado (detail 0) se acerca al centro; con clic o toque, hacia ese punto.
        if (e.detail === 0) fijar(r, { x: r.width / 2, y: r.height / 2 }, s)
        else seguirCursor(r, e.clientX, e.clientY, s)
        setZoom((z) => !z)
        setPedirOriginal(true)
      }}
      onPointerMove={(e) => {
        if (!zoom) return
        const r = e.currentTarget.getBoundingClientRect()
        if (e.pointerType === 'mouse') return seguirCursor(r, e.clientX, e.clientY)
        const a = arrastre.current
        if (!a) return
        const dx = e.clientX - a.inicio.x
        const dy = e.clientY - a.inicio.y
        if (Math.abs(dx) + Math.abs(dy) > 6) a.movio = true
        // El punto bajo el dedo se queda bajo el dedo: el origen se mueve al revés.
        fijar(r, { x: a.origen.x - dx / (escala - 1), y: a.origen.y - dy / (escala - 1) })
      }}
      onPointerDown={(e) => {
        if (!zoom || e.pointerType === 'mouse') return
        arrastre.current = {
          inicio: { x: e.clientX, y: e.clientY },
          origen: { ...actual.current },
          movio: false,
        }
      }}
      // Mismo texto que la pista visible (WCAG 2.5.3).
      aria-label={`${pista}: ${alt}`}
      aria-pressed={zoom}
    >
      <span className={styles.pista}>{pista}</span>
      <Difuminado src={vistaPrevia} />
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(max-width: 960px) 100vw, 760px"
        unoptimized={sinOptimizar}
        preload
        fetchPriority="high"
        style={{ transformOrigin: origen, transform: zoom ? `scale(${escala})` : undefined }}
      />
      {original && pedirOriginal && (
        <Image
          className={styles.original}
          data-lista={originalLista}
          onLoad={() => setOriginalLista(true)}
          src={original.src}
          alt=""
          aria-hidden="true"
          width={original.width}
          height={original.height}
          quality={85}
          unoptimized={sinOptimizar}
          sizes={`(max-width: 960px) ${Math.round(100 * ZOOM)}vw, ${Math.round(760 * ZOOM)}px`}
          style={{ transformOrigin: origen, transform: zoom ? `scale(${escala})` : undefined }}
        />
      )}
    </button>
  )
}

// INBAL-297: en celular (táctil y con Web Share API) el menú del sistema reúne Instagram,
// WhatsApp, correo…; en computadora Instagram no tiene forma de recibir una liga desde el
// navegador, así que la opción copia el enlace y explica cómo pegarlo. En el servidor no
// se sabe cuál toca: la opción definitiva aparece al hidratar.
const sinSuscripcion = () => () => {}
const puedeCompartir = () =>
  typeof navigator.share === 'function' && window.matchMedia(TACTIL).matches

// Cita lista para pegar en un trabajo: los datos de la obra, la liga estable (sin filtros
// ni parámetros) y la fecha de consulta.
const FECHA_CONSULTA = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' })

type Aviso = { texto: string; tipo: 'ok' | 'error'; mostrarEnlace?: boolean }

const copiar = (texto: string) => copiarTexto(texto, navigator.clipboard, document)

export function AccionesFicha({
  cita,
  titulo,
  url,
  pdf,
}: {
  cita: string
  titulo: string
  // URL pública de la ficha en este ambiente (NEXT_PUBLIC_SITE_URL), sin filtros.
  url: string
  // Ruta del PDF de la ficha; sin ella no se ofrece la descarga.
  pdf?: string
}) {
  const [menu, setMenu] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const programar = useTemporizador()
  const compartirNativo = useSyncExternalStore(sinSuscripcion, puedeCompartir, () => false)
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const campoEnlace = useRef<HTMLInputElement>(null)
  const redes = enlacesRedes(url, titulo)

  // Los avisos de éxito se van solos; los de error se quedan, con el enlace a la vista,
  // hasta la siguiente acción.
  function avisar(a: Aviso) {
    setAviso(a)
    programar(() => {
      if (a.tipo === 'ok') setAviso(null)
    }, 8000)
  }

  // Al elegir una opción el menú se cierra y el foco regresa a Compartir en lugar de perderse.
  function cerrarMenu() {
    setMenu(false)
    boton.current?.focus()
  }

  useEffect(() => {
    if (aviso?.mostrarEnlace) campoEnlace.current?.select()
  }, [aviso])

  async function copiarEnlace() {
    cerrarMenu()
    avisar(
      (await copiar(url))
        ? { texto: MENSAJES_COMPARTIR.copiado, tipo: 'ok' }
        : { texto: MENSAJES_COMPARTIR.sinCopia, tipo: 'error', mostrarEnlace: true },
    )
  }

  async function instagram() {
    cerrarMenu()
    avisar(
      (await copiar(url))
        ? { texto: MENSAJES_COMPARTIR.instagram, tipo: 'ok' }
        : { texto: MENSAJES_COMPARTIR.instagramSinCopia, tipo: 'error', mostrarEnlace: true },
    )
  }

  async function otrasApps() {
    cerrarMenu()
    const r = await compartirConSistema({ title: titulo, url }, navigator.share?.bind(navigator))
    if (r === 'abierto') avisar({ texto: MENSAJES_COMPARTIR.sistema, tipo: 'ok' })
    else if (r === 'cancelado') avisar({ texto: MENSAJES_COMPARTIR.cancelado, tipo: 'ok' })
    else avisar({ texto: MENSAJES_COMPARTIR.errorSistema, tipo: 'error', mostrarEnlace: true })
  }

  async function copiarCita() {
    const ok = await copiar(`${cita} ${url} (consultado el ${FECHA_CONSULTA.format(new Date())}).`)
    avisar(
      ok
        ? { texto: MENSAJES_COMPARTIR.citaCopiada, tipo: 'ok' }
        : { texto: MENSAJES_COMPARTIR.citaSinCopia, tipo: 'error' },
    )
  }

  function abrirRed(red: string) {
    cerrarMenu()
    avisar({ texto: MENSAJES_COMPARTIR.red(red), tipo: 'ok' })
  }

  return (
    <div className={styles.acciones}>
      <div
        ref={caja}
        className={styles.compartir}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && menu) cerrarMenu()
        }}
        onBlur={(e) => {
          if (!caja.current?.contains(e.relatedTarget as Node | null)) setMenu(false)
        }}
      >
        <button
          ref={boton}
          type="button"
          className={styles.primario}
          aria-expanded={menu}
          aria-controls="menu-compartir"
          onClick={() => setMenu((m) => !m)}
        >
          Compartir
        </button>
        {menu && (
          <ul id="menu-compartir" className={styles.menuCompartir} aria-label="Compartir la obra">
            <li>
              <button type="button" onClick={copiarEnlace}>
                Copiar enlace
              </button>
            </li>
            <li>
              <a
                href={redes.facebook}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook (se abre en una ventana nueva)"
                onClick={() => abrirRed('Facebook')}
              >
                Facebook
              </a>
            </li>
            <li>
              <a
                href={redes.x}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X (se abre en una ventana nueva)"
                onClick={() => abrirRed('X')}
              >
                X
              </a>
            </li>
            <li>
              {compartirNativo ? (
                <button type="button" onClick={otrasApps}>
                  Compartir en otras apps (Instagram, WhatsApp…)
                </button>
              ) : (
                <button type="button" onClick={instagram}>
                  Instagram (copiar enlace)
                </button>
              )}
            </li>
          </ul>
        )}
      </div>
      <button type="button" onClick={copiarCita}>
        Copiar cita
      </button>
      {pdf && (
        <a className={styles.boton} href={pdf} download>
          Descargar ficha (PDF)
        </a>
      )}
      <button type="button" onClick={() => window.print()}>
        Imprimir ficha
      </button>
      {/* Región siempre presente: los lectores de pantalla anuncian cada aviso. */}
      <div
        className={styles.avisoCompartir}
        role="status"
        aria-live="polite"
        data-tipo={aviso?.tipo}
      >
        {aviso && <p>{aviso.texto}</p>}
        {aviso?.mostrarEnlace && (
          <label>
            <span>Enlace de la obra</span>
            <input
              ref={campoEnlace}
              type="text"
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
        )}
      </div>
    </div>
  )
}
