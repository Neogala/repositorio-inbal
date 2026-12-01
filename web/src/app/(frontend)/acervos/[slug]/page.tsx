import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { FiltrosAcervo } from '@/components/acervos/FiltrosAcervo'
import styles from '@/components/acervos/acervos.module.css'
import { ObraTarjeta } from '@/components/obras/ObraTarjeta'
import { Paginador } from '@/components/obras/Paginador'
import obrasStyles from '@/components/obras/obras.module.css'
import { JsonLd } from '@/components/JsonLd'
import { acervoPorSlug, listarAcervos } from '@/lib/acervos'
import { metadatosListado } from '@/lib/buscadores'
import { sitioPublico } from '@/lib/compartir'
import { jsonLdAcervo } from '@/lib/datos-estructurados'
import { escribirFiltros, leerFiltros, paginaCorregida } from '@/lib/filtros-obras'
import { buscar, facetasAcervoPara, imagenDe, obrasPorId } from '@/lib/obras'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const parrafos = (texto: string) =>
  texto
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)

export async function generateStaticParams() {
  return (await listarAcervos()).map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params
  const a = await acervoPorSlug(slug)
  if (!a) return { title: 'Acervo no encontrado' }
  // INBAL-345: los filtros de sus obras no hacen otra página del acervo.
  const filtros = leerFiltros(await searchParams)
  return {
    title: a.nombre,
    description: parrafos(a.semblanza)[0] ?? '',
    openGraph: a.imagen ? { images: [{ url: a.imagen, alt: a.nombre }] } : undefined,
    ...metadatosListado(`/acervos/${a.slug}`, filtros),
  }
}

export default async function AcervoPage({ params, searchParams }: Props) {
  const { slug } = await params
  const a = await acervoPorSlug(slug)
  if (!a) notFound()

  // Obras del acervo con los filtros de su propia página (INBAL-303); el museo lo fija la
  // página, no la URL.
  const crudos = await searchParams
  const filtros = { ...leerFiltros(crudos), museos: [] as string[] }
  // Bellas Artes reúne MPBA y GPBA (INBAL-357): la página consulta todas sus claves.
  const [obras, facetas] = a.clavesObras.length
    ? await Promise.all([
        buscar({ ...filtros, museos: a.clavesObras }),
        // Conteos con los filtros de la página (INBAL-340).
        facetasAcervoPara(a.clavesObras, filtros),
      ])
    : [null, null]
  // INBAL-342: como en /obras, una página que no existe lleva a la última válida.
  const pagina = obras ? paginaCorregida(crudos.pagina, obras.totalPages) : null
  if (pagina != null) {
    const qs = escribirFiltros({ ...filtros, pagina }).toString()
    redirect(`/acervos/${a.slug}${qs ? `?${qs}` : ''}#obras-acervo`)
  }
  const verTodas = a.clavesObras.length
    ? `/obras?${escribirFiltros({ ...filtros, pagina: 1, museos: a.clavesObras }).toString()}`
    : '/obras'
  // Bloques curatoriales (INBAL-311): cada uno se muestra solo si está visible y tiene
  // a dónde llevar; una obra oculta no aparece.
  const [[obraMes], fundacionales] = await Promise.all([
    a.obraMes.visible && a.obraMes.obra ? obrasPorId([a.obraMes.obra]) : Promise.resolve([]),
    a.fundacional.visible ? obrasPorId(a.fundacional.obras) : Promise.resolve([]),
  ])
  const imagenBloque = (
    propia: { src: string; alt: string } | null,
    obra: (typeof fundacionales)[number] | undefined,
    respaldo: number,
  ) => {
    const deObra = obra ? imagenDe(obra, 'ficha') : null
    return (
      propia ??
      (deObra ? { src: deObra.src, alt: deObra.alt } : null) ??
      a.curaduria.extras[respaldo] ??
      (a.imagen ? { src: a.imagen, alt: a.nombre } : null)
    )
  }
  const bloques = [
    obraMes && {
      titulo: a.obraMes.titulo,
      texto: [obraMes.titulo, obraMes.autor].filter(Boolean).join(' · '),
      href: `/acervos/${a.slug}/obra-del-mes`,
      imagen: imagenBloque(a.obraMes.imagen, obraMes, 0),
    },
    fundacionales.length > 0 && {
      titulo: a.fundacional.titulo,
      texto: `${fundacionales.length} ${fundacionales.length === 1 ? 'obra' : 'obras'} de origen del museo`,
      href: `/acervos/${a.slug}/coleccion-fundacional`,
      imagen: imagenBloque(a.fundacional.imagen, fundacionales[0], 1),
    },
  ].filter((x): x is Exclude<typeof x, false | undefined | null> => Boolean(x))
  const conCuraduria = a.curaduria.visible && Boolean(a.curaduria.titulo)

  const paginaDe = (pagina: number) => {
    const qs = escribirFiltros({ ...filtros, pagina }).toString()
    return `/acervos/${a.slug}${qs ? `?${qs}` : ''}#obras-acervo`
  }
  const rgb = { '--card-rgb': a.rgb } as React.CSSProperties

  const sitio = sitioPublico()

  return (
    <div className="wrap">
      {/* INBAL-345: el museo para buscadores. */}
      <JsonLd
        datos={jsonLdAcervo(
          {
            url: `${sitio}/acervos/${a.slug}`,
            nombre: a.nombre,
            semblanza: parrafos(a.semblanza)[0],
            direccion: a.direccion,
            sitioWeb: a.sitioWeb,
            imagen: a.imagen,
          },
          sitio,
        )}
      />
      <div className={styles.migas}>
        <Link href="/">Inicio</Link> &nbsp;›&nbsp; <Link href="/acervos">Acervos</Link>{' '}
        &nbsp;›&nbsp; <b>{a.nombre}</b>
      </div>
      <Link className={styles.volver} href="/acervos">
        ← Todos los acervos
      </Link>

      <div className={styles.mhero}>
        <div className={styles.mheroVisual} style={rgb}>
          {a.imagen && (
            <Image
              src={a.imagen}
              alt={a.nombre}
              fill
              sizes="(max-width: 860px) 100vw, 60vw"
              preload
              fetchPriority="high"
            />
          )}
          <span className={styles.siglas}>{a.siglas} · Recinto</span>
        </div>
        <div className={styles.info}>
          <span className="lbl">{a.zona}</span>
          <h1>{a.nombre}</h1>
          {/* Párrafos separados por renglones en el panel (INBAL-304). */}
          <div className={styles.semblanza}>
            {parrafos(a.semblanza).map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </div>
          <div className={styles.cifras}>
            <div>
              <b>{a.totalObras.toLocaleString('es-MX')}</b>
              <span>Obras del acervo</span>
            </div>
            <div>
              <b>{a.digitalizadas.toLocaleString('es-MX')}</b>
              <span>Digitalizadas</span>
            </div>
            <div>
              <b>{a.fundacion}</b>
              <span>Fundación</span>
            </div>
          </div>
          {(a.direccion || a.horario || a.sitioWeb) && (
            <div className={styles.visita}>
              {a.direccion && (
                <div>
                  <span className={styles.k}>Dirección:</span>
                  {a.direccion}
                </div>
              )}
              {a.horario && (
                <div>
                  <span className={styles.k}>Horario:</span>
                  {a.horario}
                </div>
              )}
              {a.sitioWeb && (
                <div>
                  <span className={styles.k}>Sitio web:</span>
                  <a href={a.sitioWeb} target="_blank" rel="noopener noreferrer">
                    {a.sitioWeb.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <section className={styles.seccion} aria-labelledby="obras-acervo">
        <div className={styles.secH}>
          <h2 id="obras-acervo">Las obras</h2>
          {facetas && facetas.total > 0 && (
            <Link href={verTodas}>Abrir en la galería general →</Link>
          )}
        </div>
        {obras && facetas && facetas.total > 0 ? (
          <>
            <FiltrosAcervo filtros={filtros} facetas={facetas} total={obras.totalDocs} />
            {obras.docs.length > 0 ? (
              <div className={obrasStyles.grid}>
                {obras.docs.map((o) => (
                  <ObraTarjeta key={o.id} obra={o} />
                ))}
              </div>
            ) : (
              <p className={styles.sinObras}>
                No hay obras de este acervo con esos filtros. Prueba quitando alguno.
              </p>
            )}
            <Paginador actual={filtros.pagina} totalPaginas={obras.totalPages} href={paginaDe} />
          </>
        ) : (
          <p className={styles.sinObras}>
            La colección digitalizada de este museo se integrará próximamente.
          </p>
        )}
      </section>

      {(conCuraduria || bloques.length > 0) && (
        <section className={styles.seccion} style={{ paddingTop: 0 }} aria-labelledby="cur-acervo">
          <div className={styles.secH}>
            <h2 id="cur-acervo">Curaduría del museo</h2>
          </div>
          {conCuraduria && (
            <div className={styles.banda}>
              <div className={styles.bandaTexto}>
                <span className="lbl">Recorrido curatorial</span>
                <h3>{a.curaduria.titulo}</h3>
                {a.curaduria.intro && <p>{a.curaduria.intro}</p>}
                {a.curaduria.recorrido ? (
                  <Link
                    className={styles.bandaCta}
                    href={`/curadurias/${a.curaduria.recorrido.slug}`}
                  >
                    Ver el recorrido →
                  </Link>
                ) : (
                  <span className={styles.bandaEstado}>Recorrido en preparación</span>
                )}
              </div>
              <div className={styles.bandaVisual} style={rgb}>
                {(a.curaduria.imagen ?? (a.imagen ? { src: a.imagen, alt: a.nombre } : null)) && (
                  <Image
                    src={(a.curaduria.imagen ?? { src: a.imagen! }).src}
                    alt={a.curaduria.imagen?.alt ?? a.nombre}
                    fill
                    sizes="(max-width: 860px) 100vw, 50vw"
                  />
                )}
                {(a.curaduria.numObras > 0 || a.curaduria.autoria) && (
                  <span className={styles.bandaMeta}>
                    {[
                      a.curaduria.numObras > 0 && `${a.curaduria.numObras} obras`,
                      a.curaduria.autoria,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
              </div>
            </div>
          )}
          {bloques.length > 0 && (
            <div className={styles.extras}>
              {bloques.map((e) => (
                <Link key={e.href} href={e.href} className={styles.extra} style={rgb}>
                  {e.imagen && (
                    <Image src={e.imagen.src} alt="" fill sizes="(max-width: 860px) 100vw, 50vw" />
                  )}
                  <span className={styles.extraCuerpo}>
                    <b>{e.titulo}</b>
                    <span>{e.texto}</span>
                    <span className={styles.extraCta}>Ver más →</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
