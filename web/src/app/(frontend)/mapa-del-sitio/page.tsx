import type { Metadata } from 'next'
import Link from 'next/link'

import styles from '@/components/paginas/paginas.module.css'
import obrasStyles from '@/components/obras/obras.module.css'
import { listarAcervos } from '@/lib/acervos'
import { listarCuradurias } from '@/lib/curadurias'
import { paginasDelSitio } from '@/lib/paginas'

// INBAL-344: mapa del sitio para personas (el de buscadores es /sitemap.xml). Lista las
// secciones, los acervos, las curadurías y las páginas de texto publicadas; las obras son
// demasiadas para una lista y se llega a ellas desde Obras y el índice de artistas. Se
// regenera al guardar en el panel, como el resto del sitio.
export const metadata: Metadata = {
  title: 'Mapa del sitio',
  description: 'Todas las secciones de la Colección Digital INBAL en una sola página.',
  alternates: { canonical: '/mapa-del-sitio' },
}

const SECCIONES = [
  { href: '/', label: 'Inicio' },
  { href: '/obras', label: 'Obras' },
  { href: '/artistas', label: 'Índice de artistas' },
  { href: '/acervos', label: 'Acervos' },
  { href: '/conexiones', label: 'Conexiones' },
  { href: '/curadurias', label: 'Curadurías' },
  { href: '/investigacion', label: 'Investigación' },
]

export default async function MapaDelSitio() {
  const [acervos, curadurias, paginas] = await Promise.all([
    listarAcervos(),
    listarCuradurias(),
    paginasDelSitio(),
  ])
  const publicadas = paginas
    .filter((p) => p.publicada)
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))

  return (
    <>
      <div className={obrasStyles.hero}>
        <div className="wrap">
          <div className={obrasStyles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>Mapa del sitio</b>
          </div>
          <div className={obrasStyles.cabeza}>
            <h1>Mapa del sitio</h1>
            <p>Todas las secciones de la colección en una sola página.</p>
          </div>
        </div>
      </div>
      <div className="wrap">
        <article className={styles.texto}>
          <h2>Secciones</h2>
          <ul>
            {SECCIONES.map((s) => (
              <li key={s.href}>
                <Link href={s.href}>{s.label}</Link>
              </li>
            ))}
          </ul>

          {acervos.length > 0 && (
            <>
              <h2>Acervos</h2>
              <ul>
                {acervos.map((a) => (
                  <li key={a.slug}>
                    <Link href={`/acervos/${a.slug}`}>{a.nombre}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          {curadurias.length > 0 && (
            <>
              <h2>Curadurías</h2>
              <ul>
                {curadurias.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/curadurias/${c.slug}`}>{c.titulo}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          {publicadas.length > 0 && (
            <>
              <h2>Información</h2>
              <ul>
                {publicadas.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/${p.slug}`}>{p.titulo}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </article>
      </div>
    </>
  )
}
