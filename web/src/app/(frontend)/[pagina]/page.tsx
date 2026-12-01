import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { TextoPagina } from '@/components/paginas/TextoPagina'
import styles from '@/components/paginas/paginas.module.css'
import obrasStyles from '@/components/obras/obras.module.css'
import { paginaPublica } from '@/lib/paginas'

type Props = { params: Promise<{ pagina: string }> }

// INBAL-37: páginas de texto editables desde el panel (Contenido > Páginas). Se generan en la
// primera visita y quedan en caché; guardar en el panel las regenera. Una dirección que no es
// una página publicada responde 404, igual que antes.
export async function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await paginaPublica((await params).pagina)
  if (!p) return { title: 'Página no encontrada' }
  return { title: p.titulo, description: p.resumen ?? undefined }
}

const FECHA = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Mexico_City',
})

export default async function PaginaTexto({ params }: Props) {
  const p = await paginaPublica((await params).pagina)
  if (!p) notFound()

  return (
    <>
      <div className={obrasStyles.hero}>
        <div className="wrap">
          <div className={obrasStyles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>{p.titulo}</b>
          </div>
          <div className={obrasStyles.cabeza}>
            <h1>{p.titulo}</h1>
            {p.resumen && <p>{p.resumen}</p>}
          </div>
        </div>
      </div>
      <div className="wrap">
        <article className={styles.texto}>
          {p.contenido && <TextoPagina contenido={p.contenido} />}
          <p className={styles.actualizada}>
            Última actualización: {FECHA.format(new Date(p.updatedAt))}
          </p>
        </article>
      </div>
    </>
  )
}
