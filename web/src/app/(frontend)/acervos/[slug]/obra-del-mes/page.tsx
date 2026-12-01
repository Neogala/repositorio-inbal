import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import styles from '@/components/acervos/acervos.module.css'
import { acervoPorSlug } from '@/lib/acervos'
import { imagenDe, obrasPorId } from '@/lib/obras'

type Props = { params: Promise<{ slug: string }> }

// "Obra comentada del mes" de un acervo (INBAL-311): la obra elegida en el panel con su
// comentario curatorial completo. Si el bloque está oculto o la obra no está publicada, 404.
async function datos(slug: string) {
  const a = await acervoPorSlug(slug)
  if (!a || !a.obraMes.visible || !a.obraMes.obra) return null
  const [obra] = await obrasPorId([a.obraMes.obra])
  return obra ? { a, obra } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await datos((await params).slug)
  if (!d) return { title: 'Obra comentada no disponible' }
  return {
    title: `${d.a.obraMes.titulo}: ${d.obra.titulo}`,
    description: d.a.obraMes.comentario.slice(0, 160) || `${d.obra.titulo}, ${d.a.nombre}`,
  }
}

export default async function ObraDelMesPage({ params }: Props) {
  const d = await datos((await params).slug)
  if (!d) notFound()
  const { a, obra } = d
  const img = imagenDe(obra, 'ficha')

  return (
    <div className="wrap">
      <div className={styles.migas}>
        <Link href="/">Inicio</Link> &nbsp;›&nbsp; <Link href="/acervos">Acervos</Link>{' '}
        &nbsp;›&nbsp; <Link href={`/acervos/${a.slug}`}>{a.nombre}</Link> &nbsp;›&nbsp;{' '}
        <b>{a.obraMes.titulo}</b>
      </div>
      <Link className={styles.volver} href={`/acervos/${a.slug}`}>
        ← {a.nombre}
      </Link>

      <header className={styles.bloqueCabeza}>
        <span className="lbl">{a.nombre}</span>
        <h1>{a.obraMes.titulo}</h1>
      </header>

      <article className={styles.obraMes}>
        <div className={styles.obraMesImagen}>
          {img ? (
            <Image
              src={img.src}
              alt={img.alt}
              fill
              sizes="(max-width: 860px) 100vw, 55vw"
              preload
            />
          ) : null}
        </div>
        <div>
          <h2>{obra.titulo}</h2>
          {obra.autor && (
            <p className={styles.obraMesAutor}>
              {obra.autor}
              {obra.fechaTexto ? `, ${obra.fechaTexto}` : ''}
            </p>
          )}
          {a.obraMes.comentario && (
            <p className={styles.obraMesComentario}>{a.obraMes.comentario}</p>
          )}
          <Link className={styles.obraMesLiga} href={`/obras/${obra.clavePublica}`}>
            Ver la ficha completa →
          </Link>
        </div>
      </article>
    </div>
  )
}
