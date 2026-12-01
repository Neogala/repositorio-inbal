import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import styles from '@/components/acervos/acervos.module.css'
import { ObraTarjeta } from '@/components/obras/ObraTarjeta'
import obrasStyles from '@/components/obras/obras.module.css'
import { acervoPorSlug } from '@/lib/acervos'
import { obrasPorId } from '@/lib/obras'

type Props = { params: Promise<{ slug: string }> }

// "Colección fundacional" de un acervo (INBAL-311): solo la selección del panel, en su
// orden, no toda la colección del museo. Oculta o sin obras publicadas, 404.
async function datos(slug: string) {
  const a = await acervoPorSlug(slug)
  if (!a || !a.fundacional.visible) return null
  const obras = await obrasPorId(a.fundacional.obras)
  return obras.length ? { a, obras } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await datos((await params).slug)
  if (!d) return { title: 'Colección fundacional no disponible' }
  return {
    title: `${d.a.fundacional.titulo} · ${d.a.nombre}`,
    description: d.a.fundacional.intro.slice(0, 160) || undefined,
  }
}

export default async function ColeccionFundacionalPage({ params }: Props) {
  const d = await datos((await params).slug)
  if (!d) notFound()
  const { a, obras } = d

  return (
    <div className="wrap">
      <div className={styles.migas}>
        <Link href="/">Inicio</Link> &nbsp;›&nbsp; <Link href="/acervos">Acervos</Link>{' '}
        &nbsp;›&nbsp; <Link href={`/acervos/${a.slug}`}>{a.nombre}</Link> &nbsp;›&nbsp;{' '}
        <b>{a.fundacional.titulo}</b>
      </div>
      <Link className={styles.volver} href={`/acervos/${a.slug}`}>
        ← {a.nombre}
      </Link>

      <header className={styles.bloqueCabeza}>
        <span className="lbl">{a.nombre}</span>
        <h1>{a.fundacional.titulo}</h1>
        {a.fundacional.intro && <p>{a.fundacional.intro}</p>}
      </header>

      <section aria-label={`Obras de ${a.fundacional.titulo}`} style={{ marginBottom: 56 }}>
        <div className={obrasStyles.grid}>
          {obras.map((o, i) => (
            <ObraTarjeta key={o.id} obra={o} prioridad={i < 4} />
          ))}
        </div>
      </section>
    </div>
  )
}
