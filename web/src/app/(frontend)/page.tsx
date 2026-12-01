import Image from 'next/image'
import type { Viewport } from 'next'
import Link from 'next/link'

import { ActivarReveal, Contador, ProgresoScroll } from '@/components/home/Animaciones'
import { GaleriaAcervos } from '@/components/home/GaleriaAcervos'
import { HeroMorph } from '@/components/home/HeroMorph'
import styles from '@/components/home/home.module.css'
import { JsonLd } from '@/components/JsonLd'
import { sitioPublico } from '@/lib/compartir'
import { jsonLdSitio } from '@/lib/datos-estructurados'
import { obtenerInicio } from '@/lib/inicio'
import { cifrasDelCatalogo, etiquetaCortaMuseo, imagenDe, valorDeCifra } from '@/lib/obras'
import { obtenerSitio } from '@/lib/sitio'

// La barra del navegador empieza en el verde de la portada (--verde); SiteHeader la cambia al bajar.
export const viewport: Viewport = { themeColor: '#1e5b4f' }

// Home portado de prototipo/index.html; el contenido se edita en el global "Página de inicio".
export default async function HomePage() {
  const [
    { portada, inicial, accesos, curaduria, destacadas, acervos, recursos, cifras },
    { textos },
    calculadas,
  ] = await Promise.all([obtenerInicio(), obtenerSitio(), cifrasDelCatalogo()])

  return (
    <>
      {/* INBAL-345: el sitio y su buscador para Google (lleva a /obras?q=). */}
      <JsonLd datos={jsonLdSitio(sitioPublico())} />
      <ProgresoScroll className={styles.progreso} />
      <ActivarReveal />

      {portada.length > 0 && <HeroMorph obras={portada} inicial={inicial} textos={textos} />}

      {/* Acceso rápido */}
      <section className={styles.seccion}>
        <div className="wrap">
          <div className={`${styles.ceja} reveal`}>
            <span className="lbl">{textos.accesosCeja}</span>
          </div>
          <h2 className={`${styles.h2t} reveal`}>{textos.accesosTitulo}</h2>
          <div className={styles.accesos}>
            {accesos.map((a, i) => {
              const contenido = (
                <>
                  {a.imagen && (
                    <Image src={a.imagen} alt={a.alt} fill sizes="(max-width: 900px) 100vw, 25vw" />
                  )}
                  <span className={styles.accesoVelo} />
                  <span className={styles.accesoCuerpo}>
                    <span className={styles.accesoNum}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={styles.accesoTitulo}>{a.titulo}</span>
                    <span className={styles.accesoDesc}>{a.descripcion}</span>
                    <span className={styles.accesoCta}>
                      <span>{a.href ? 'Explorar' : 'Próximamente'}</span>
                      {a.href && <i>→</i>}
                    </span>
                  </span>
                </>
              )
              const estilo = { '--card-rgb': a.rgb } as React.CSSProperties
              return a.href ? (
                <Link
                  key={a.titulo}
                  href={a.href}
                  className={`${styles.acceso} reveal`}
                  style={estilo}
                >
                  {contenido}
                </Link>
              ) : (
                <div key={a.titulo} className={`${styles.acceso} reveal`} style={estilo}>
                  {contenido}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Curaduría inaugural */}
      {curaduria && (
        <section className={styles.seccionSinArriba}>
          <div className="wrap">
            <div className={`${styles.banda} reveal`}>
              <div className={styles.bandaTexto}>
                <span className="lbl">{textos.curaduriaCeja}</span>
                <h3>{curaduria.titulo}</h3>
                <p>{curaduria.intro}</p>
                <Link className={styles.cta} href={curaduria.href}>
                  Ver el recorrido <i>→</i>
                </Link>
              </div>
              <div className={styles.bandaVisual}>
                {curaduria.imagen && (
                  <Image
                    src={curaduria.imagen.src}
                    alt={curaduria.imagen.alt}
                    fill
                    sizes="(max-width: 900px) 100vw, 50vw"
                  />
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Obras destacadas */}
      <section className={styles.seccionSinArriba}>
        <div className="wrap">
          <div className={`${styles.ceja} reveal`}>
            <span className="lbl">{textos.destacadasCeja}</span>
          </div>
          <div className={styles.destacadasCabeza}>
            <h2 className={`${styles.h2t} reveal`}>{textos.destacadasTitulo}</h2>
            <Link className="reveal" href="/obras">
              {textos.destacadasEnlace} →
            </Link>
          </div>
          <div className={styles.gridArte}>
            {destacadas.map(({ obra, columnas, alto }) => {
              const img = imagenDe(obra, 'ficha')
              return (
                <Link
                  key={obra.id}
                  href={`/obras/${obra.clavePublica}`}
                  className={`${styles.obra} ${alto === 'alta' ? styles.alta : styles.media} reveal`}
                  style={{ gridColumn: `span ${columnas}`, alignSelf: 'start' }}
                >
                  <div className={styles.obraArte}>
                    {obra.disciplina && <span className={styles.etiqueta}>{obra.disciplina}</span>}
                    {img && (
                      <Image
                        src={img.src}
                        alt={img.alt}
                        width={img.width}
                        height={img.height}
                        sizes="(max-width: 900px) 50vw, 40vw"
                      />
                    )}
                  </div>
                  <div className={styles.obraMeta}>
                    <b>{obra.titulo}</b>
                    <span>
                      {[obra.autor, obra.fechaTexto].filter(Boolean).join(' · ')}
                      {obra.museo && (
                        <span className={styles.obraMuseo}>{etiquetaCortaMuseo(obra.museo)}</span>
                      )}
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* Acervos */}
      <section className={styles.seccionSinArriba}>
        <div className="wrap">
          <div className={`${styles.ceja} reveal`}>
            <span className="lbl">{textos.acervosCeja}</span>
          </div>
          <h2 className={`${styles.h2t} reveal`} style={{ marginBottom: 30 }}>
            {textos.acervosTitulo}
          </h2>
          <div className="reveal">
            <GaleriaAcervos acervos={acervos} />
          </div>
          <div className={styles.centro}>
            <Link className={`${styles.cta} ${styles.ctaVerde}`} href="/acervos">
              Ver todos los acervos <i>→</i>
            </Link>
          </div>
        </div>
      </section>

      {/* Recursos */}
      <section className={styles.seccionSinArriba}>
        <div className="wrap">
          <div className={`${styles.ceja} reveal`}>
            <span className="lbl">{textos.recursosCeja}</span>
          </div>
          <h2 className={`${styles.h2t} reveal`} style={{ marginBottom: 34 }}>
            {textos.recursosTitulo}
          </h2>
          <div className={styles.recursos}>
            {recursos.map((r) => (
              <Link key={r.titulo} className={`${styles.recurso} reveal`} href={r.href}>
                <div className={styles.icono} aria-hidden="true">
                  {r.icono}
                </div>
                <h3>{r.titulo}</h3>
                <p>{r.texto}</p>
              </Link>
            ))}
          </div>
          <div className={styles.cifras}>
            {cifras.map((c) => (
              <div key={c.texto} className="reveal">
                <Contador hasta={valorDeCifra(c, calculadas)} className={styles.cifra} />
                <div className={styles.cifraTexto}>{c.texto}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
