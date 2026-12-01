import type { Metadata } from 'next'
import Link from 'next/link'

import { IndiceAcervos } from '@/components/acervos/IndiceAcervos'
import obrasStyles from '@/components/obras/obras.module.css'
import { listarAcervos } from '@/lib/acervos'
import { obtenerSitio } from '@/lib/sitio'

export const metadata: Metadata = {
  title: 'Acervos',
  description:
    'La red de museos del INBAL: conoce cada recinto, explora su colección digitalizada y recorre sus curadurías.',
}

export default async function AcervosPage() {
  const [acervos, { textos }] = await Promise.all([listarAcervos(), obtenerSitio()])
  return (
    <>
      <div className={obrasStyles.hero}>
        <div className="wrap">
          <div className={obrasStyles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>Acervos</b>
          </div>
          <div className={obrasStyles.cabeza}>
            <h1>{textos.entradaAcervosTitulo}</h1>
            <p>{textos.entradaAcervosTexto}</p>
          </div>
        </div>
      </div>
      <section className="wrap">
        <IndiceAcervos acervos={acervos} />
      </section>
    </>
  )
}
