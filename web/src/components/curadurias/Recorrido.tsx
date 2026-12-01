'use client'

// Recorrido curatorial portado de prototipo/curaduria_mujer.html y curaduria_atl.html:
// la imagen queda fija mientras avanza el texto; cada "detalle" acerca una zona de la obra.
import Image from 'next/image'
import Link from 'next/link'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { usePanelModal } from '@/components/usePanelModal'
import { useTemporizador } from '@/components/useTemporizador'
import type { Detalle, ImagenRecorrido, Parada, Recorrido as RecorridoTipo } from '@/lib/curadurias'
import styles from './recorrido.module.css'
import { SIN_IMAGEN } from './sin-imagen'

// "MAM_13157" -> "13157"
const sigropamDeArchivo = (file: string) => file.split('_')[1] ?? file

type Paso = {
  i: number
  g: number
  capitulo: number
  parada: Parada
  detalle: Detalle
  esDetalle: boolean
}

const dos = (n: number) => String(n).padStart(2, '0')

export function Recorrido({
  recorrido,
  obrasEnCatalogo,
  imagenes,
}: {
  recorrido: RecorridoTipo
  obrasEnCatalogo: string[]
  imagenes: Record<string, ImagenRecorrido>
}) {
  // Sin imagen publicable (no está en el catálogo o sus derechos no están validados)
  // se muestra un marcador; nunca una copia estática de la obra.
  const img = (file: string) => imagenes[file]?.src ?? SIN_IMAGEN

  const paradas = useMemo(() => recorrido.chapters.flatMap((c) => c.stops), [recorrido])
  // La portada usa la primera obra con imagen publicable; sin ninguna, va solo el velo
  // (el marcador "Imagen no disponible" a pantalla completa se encimaba con el título).
  const fondoPortada = paradas.map((p) => imagenes[p.file]?.src).find(Boolean)
  const pasos = useMemo(() => {
    const lista: Paso[] = []
    let g = 0
    recorrido.chapters.forEach((ch, capitulo) => {
      ch.stops.forEach((parada) => {
        parada.beats.forEach((detalle, bi) => {
          lista.push({ i: lista.length, g, capitulo, parada, detalle, esDetalle: bi > 0 })
        })
        g++
      })
    })
    return lista
  }, [recorrido])

  const [activo, setActivo] = useState(0)
  // Último paso visto en cada capítulo, para que su imagen se quede donde la dejamos.
  const [porCapitulo, setPorCapitulo] = useState<Record<number, number>>({})
  const [indiceAbierto, setIndiceAbierto] = useState(false)
  const [musicaOn, setMusicaOn] = useState(false)
  const [guiaOn, setGuiaOn] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  const refsPasos = useRef<(HTMLDivElement | null)[]>([])
  const flujo = useRef<HTMLDivElement>(null)
  const progreso = useRef<HTMLDivElement>(null)
  const musica = useRef<HTMLAudioElement>(null)
  const guia = useRef<HTMLAudioElement>(null)

  const programar = useTemporizador()
  const programarGuia = useTemporizador()
  const avisar = useCallback(
    (m: string) => {
      setAviso(m)
      programar(() => setAviso(null), 2200)
    },
    [programar],
  )

  // Paso activo: el que cruza la franja central de la pantalla.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entradas) => {
        entradas.forEach((e) => {
          if (!e.isIntersecting) return
          const i = Number((e.target as HTMLElement).dataset.paso)
          setActivo(i)
          setPorCapitulo((p) => ({ ...p, [pasos[i].capitulo]: i }))
        })
      },
      { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
    )
    refsPasos.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [pasos])

  useEffect(() => {
    const onScroll = () => {
      const h = document.body.scrollHeight - window.innerHeight
      if (progreso.current)
        progreso.current.style.width = `${h > 0 ? (window.scrollY / h) * 100 : 0}%`
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const panelIndice = useRef<HTMLDivElement>(null)
  usePanelModal(indiceAbierto, panelIndice, () => setIndiceAbierto(false))

  const irA = (i: number) =>
    refsPasos.current[Math.max(0, Math.min(pasos.length - 1, i))]?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })

  // ---------- Audio ----------
  const volumenMusica = (bajo: boolean) => {
    if (musica.current) musica.current.volume = bajo ? 0.12 : 0.35
  }

  async function alternarMusica(encender = !musicaOn) {
    const el = musica.current
    if (!el) return
    setMusicaOn(encender)
    if (encender) {
      el.volume = guia.current && !guia.current.paused ? 0.12 : 0.35
      await el.play().catch(() => avisar('No se pudo reproducir la música.'))
    } else el.pause()
  }

  async function alternarGuia(encender = !guiaOn) {
    const el = guia.current
    if (!el) return
    setGuiaOn(encender)
    if (encender) await el.play().catch(() => avisar('No se pudo reproducir la audioguía.'))
    else el.pause()
  }

  function comenzar(conAudio: boolean) {
    flujo.current?.scrollIntoView({ behavior: 'smooth' })
    if (!conAudio) return
    if (recorrido.audio.musica) alternarMusica(true)
    if (recorrido.audio.audioguia) programarGuia(() => alternarGuia(true), 700)
  }

  const pasoActivo = pasos[activo]
  const conAudio = Boolean(recorrido.audio.musica || recorrido.audio.audioguia)

  return (
    <>
      <div ref={progreso} className={styles.progreso} aria-hidden="true" />

      <div className={`wrap ${styles.volverBarra}`}>
        <Link className={styles.volver} href="/curadurias">
          ← Volver a Curadurías
        </Link>
      </div>

      {/* Portada */}
      <section className={styles.portada}>
        {fondoPortada && (
          <Image
            src={fondoPortada}
            alt={recorrido.titulo}
            fill
            sizes="100vw"
            preload
            fetchPriority="high"
          />
        )}
        <div className={styles.portadaVelo} />
        <div className={`wrap ${styles.portadaTexto}`}>
          <span className="lbl">Recorrido curatorial</span>
          <h1>{recorrido.titulo}</h1>
          <p className={styles.sub}>{recorrido.subtitulo}</p>
          <div className={styles.datos}>
            {recorrido.curador} · {paradas.length} paradas · {recorrido.fecha}
          </div>
          <div className={styles.acciones}>
            <button type="button" className={styles.comenzar} onClick={() => comenzar(false)}>
              Comenzar el recorrido →
            </button>
            {conAudio && (
              <button
                type="button"
                className={`${styles.comenzar} ${styles.fantasma}`}
                onClick={() => comenzar(true)}
              >
                ▶ Comenzar con música{recorrido.audio.audioguia ? ' y audioguía' : ''}
              </button>
            )}
          </div>
        </div>
        <div className={styles.desliza} aria-hidden="true">
          Desliza
        </div>
      </section>

      <div ref={flujo}>
        <section className={styles.notaSala}>
          <div className={`wrap ${styles.angosto}`}>
            <span className="lbl">Nota de sala</span>
            <h2>{recorrido.intro.titulo}</h2>
            <p>{recorrido.intro.texto}</p>
            {recorrido.audio.transcripcion && (
              <details className={styles.transcripcion}>
                <summary>Leer la transcripción de la audioguía</summary>
                <p>{recorrido.audio.transcripcion}</p>
              </details>
            )}
          </div>
        </section>

        {recorrido.chapters.map((ch, ci) => {
          const pasosCap = pasos.filter((p) => p.capitulo === ci)
          // Un capítulo puede ser solo texto: sin obras no hay escena que dibujar.
          const visto = pasosCap.length ? pasos[porCapitulo[ci] ?? pasosCap[0].i] : null
          // Se pide la imagen al tamaño del mayor acercamiento del capítulo para que
          // el zoom se vea nítido sin volver a descargarla en cada detalle.
          const zoomMax = Math.max(1, ...pasosCap.map((p) => p.detalle.zoom))
          return (
            <Fragment key={ch.num}>
              <div className={`wrap ${styles.divisor}`}>
                <span className={styles.numCap}>{ch.num}</span>
                <h2>{ch.titulo}</h2>
              </div>
              {ch.texto && (
                <section className={styles.textoCapitulo}>
                  <div className={`wrap ${styles.angosto}`}>
                    <p>{ch.texto}</p>
                  </div>
                </section>
              )}
              {visto && (
                <section className={styles.tour}>
                  <div className={styles.media}>
                    <div className={styles.marco}>
                      <Image
                        key={visto.parada.file}
                        className={styles.imagen}
                        src={img(visto.parada.file)}
                        unoptimized={img(visto.parada.file) === SIN_IMAGEN}
                        alt={`${visto.parada.titulo}, ${visto.parada.autor}`}
                        fill
                        quality={80}
                        sizes={`(max-width: 860px) ${Math.round(100 * zoomMax)}vw, ${Math.round(56 * zoomMax)}vw`}
                        style={{
                          transformOrigin: `${visto.detalle.x}% ${visto.detalle.y}%`,
                          transform: `scale(${visto.detalle.zoom})`,
                        }}
                      />
                      <span className={styles.medLabel}>{visto.parada.titulo}</span>
                      <span className={styles.caption}>{visto.detalle.caption}</span>
                    </div>
                  </div>
                  <div className={styles.pasos}>
                    {pasosCap.map((p) => (
                      <div
                        key={p.i}
                        ref={(el) => {
                          refsPasos.current[p.i] = el
                        }}
                        data-paso={p.i}
                        className={styles.paso}
                        data-detalle={p.esDetalle}
                      >
                        {p.esDetalle ? (
                          <>
                            <span className={styles.insignia}>Detalle</span>
                            <h3 className={styles.tituloDetalle}>{p.detalle.caption}</h3>
                            <p>{p.detalle.nota}</p>
                          </>
                        ) : (
                          <>
                            <span className={styles.num}>
                              {dos(p.g + 1)} / {dos(paradas.length)}
                            </span>
                            <h3>{p.parada.titulo}</h3>
                            <div className={styles.autor}>
                              {p.parada.autor}
                              {p.parada.anio ? `, ${p.parada.anio}` : ''}
                            </div>
                            <p>{p.parada.texto}</p>
                            {obrasEnCatalogo.includes(sigropamDeArchivo(p.parada.file)) && (
                              <Link
                                className={styles.fichaLink}
                                href={`/obras/${sigropamDeArchivo(p.parada.file)}`}
                              >
                                Ver ficha completa →
                              </Link>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {ch.outro?.type === 'quote' && (
                <section className={styles.cita}>
                  <div className="wrap">
                    <p>“{ch.outro.text}”</p>
                    <span>{ch.outro.by}</span>
                  </div>
                </section>
              )}
              {ch.outro?.type === 'context' && (
                <section className={styles.contexto}>
                  <div className="wrap">
                    <div className={styles.ctx}>
                      <span className="lbl">Contexto</span>
                      <h3>{ch.outro.titulo}</h3>
                      <p>{ch.outro.texto}</p>
                    </div>
                  </div>
                </section>
              )}
            </Fragment>
          )
        })}

        <section className={styles.cierre}>
          <div className={`wrap ${styles.angosto}`}>
            <span className="lbl">{recorrido.closing.titulo}</span>
            <h3>{recorrido.closing.titulo}</h3>
            <p>{recorrido.closing.texto}</p>
            <p className={styles.firma}>{recorrido.closing.sig}</p>
            <Link className={styles.cierreCta} href="/obras">
              Ver estas obras en la colección →
            </Link>
          </div>
        </section>
        <section className={styles.creditos}>
          <div className="wrap">
            <div className={styles.creditosGrid}>
              <div>
                <h3>Textos</h3>
                <p>{recorrido.credits.textos}</p>
              </div>
              <div>
                <h3>Sonido</h3>
                <p>{recorrido.credits.musica}</p>
              </div>
              <div>
                <h3>Imágenes</h3>
                <p>{recorrido.credits.imagenes}</p>
              </div>
            </div>
          </div>
        </section>

        {recorrido.relacionadas.length > 0 && (
          <section className={styles.relacionadas}>
            <div className="wrap">
              <h2>Otras curadurías</h2>
              <div className={styles.relGrid}>
                {recorrido.relacionadas.map((r) => (
                  <Link
                    key={r.titulo}
                    className={styles.relTarjeta}
                    href={r.slug ? `/curadurias/${r.slug}` : '/curadurias'}
                  >
                    <span className={styles.relImagen}>
                      <Image
                        src={img(r.file)}
                        unoptimized={img(r.file) === SIN_IMAGEN}
                        alt={r.titulo}
                        fill
                        sizes="320px"
                      />
                    </span>
                    <span className={styles.relCuerpo}>
                      <b>{r.titulo}</b>
                      <span>Ver en Curadurías →</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Barra de control */}
      <div className={styles.hud}>
        <div className={styles.hudIn}>
          <span className={styles.cnt}>
            <b>{dos((pasoActivo?.g ?? 0) + 1)}</b> / {dos(paradas.length)}
          </span>
          <button type="button" className={styles.idxBtn} onClick={() => setIndiceAbierto(true)}>
            Índice
          </button>
          {conAudio && <span className={styles.sep} />}
          {recorrido.audio.musica && (
            <button
              type="button"
              className={styles.ic}
              aria-pressed={musicaOn}
              aria-label="Música"
              onClick={() => alternarMusica()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
              <span>Música</span>
            </button>
          )}
          {recorrido.audio.audioguia && (
            <button
              type="button"
              className={styles.ic}
              aria-pressed={guiaOn}
              aria-label="Audioguía"
              onClick={() => alternarGuia()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 10v4h4l5 4V6L7 10H3z" />
                <path d="M16 8a5 5 0 0 1 0 8" />
              </svg>
              <span>Audioguía</span>
            </button>
          )}
          <span className={styles.sep} />
          <button
            type="button"
            className={styles.navB}
            aria-label="Anterior"
            onClick={() => irA(activo - 1)}
          >
            ↑
          </button>
          <button
            type="button"
            className={styles.navB}
            aria-label="Siguiente"
            onClick={() => irA(activo + 1)}
          >
            ↓
          </button>
        </div>
      </div>

      {/* Índice */}
      <div
        className={styles.indice}
        data-abierto={indiceAbierto}
        aria-hidden={!indiceAbierto}
        inert={!indiceAbierto}
      >
        <div className={styles.indiceFondo} onClick={() => setIndiceAbierto(false)} />
        <div
          ref={panelIndice}
          className={styles.panel}
          role="dialog"
          aria-modal="true"
          aria-label="Índice del recorrido"
        >
          <button
            type="button"
            className={styles.cerrar}
            aria-label="Cerrar índice"
            onClick={() => setIndiceAbierto(false)}
          >
            ✕
          </button>
          <span className="lbl">Recorrido</span>
          <h3>{recorrido.titulo}</h3>
          {recorrido.chapters.map((ch) => (
            <div key={ch.num}>
              <div className={styles.chH}>
                {ch.num} · {ch.titulo}
              </div>
              {ch.stops.map((s) => {
                const p = pasos.find((x) => x.parada === s && !x.esDetalle)!
                return (
                  <button
                    key={s.file}
                    type="button"
                    className={styles.indiceItem}
                    onClick={() => {
                      setIndiceAbierto(false)
                      irA(p.i)
                    }}
                  >
                    <span className={styles.indiceImg}>
                      <Image
                        src={img(s.file)}
                        unoptimized={img(s.file) === SIN_IMAGEN}
                        alt=""
                        fill
                        sizes="56px"
                      />
                    </span>
                    <span>
                      <span className={styles.t}>{s.titulo}</span>
                      <span className={styles.m}>{s.autor}</span>
                    </span>
                    <span className={styles.n}>{dos(p.g + 1)}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      <div className={styles.aviso} data-visible={Boolean(aviso)} role="status">
        {aviso}
      </div>

      {recorrido.audio.musica && (
        <audio ref={musica} src={recorrido.audio.musica} loop preload="none" />
      )}
      {recorrido.audio.audioguia && (
        <audio
          ref={guia}
          src={recorrido.audio.audioguia}
          preload="none"
          onPlay={() => volumenMusica(true)}
          onPause={() => volumenMusica(false)}
          onEnded={() => {
            volumenMusica(false)
            setGuiaOn(false)
          }}
        />
      )}
    </>
  )
}
