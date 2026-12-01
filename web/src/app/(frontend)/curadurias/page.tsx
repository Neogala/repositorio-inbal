import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'

import { ListaCuradurias } from '@/components/curadurias/ListaCuradurias'
import styles from '@/components/curadurias/curadurias.module.css'
import { SIN_IMAGEN } from '@/components/curadurias/sin-imagen'
import obrasStyles from '@/components/obras/obras.module.css'
import { listarCuradurias } from '@/lib/curadurias'
import { obtenerSitio } from '@/lib/sitio'

export const metadata: Metadata = {
  title: 'Curadurías',
  description:
    'Recorridos temáticos comentados por el equipo curatorial del INBAL. Salas sin muros que cruzan épocas y acervos.',
}

export default async function CuraduriasPage() {
  const [curadurias, { textos }] = await Promise.all([listarCuradurias(), obtenerSitio()])
  // Sin curadurías publicadas no hay destacada; la lista muestra su aviso de vacío.
  const d = curadurias.find((c) => c.destacada) ?? curadurias[0]
  const d2 = d && (curadurias.find((c) => c.id !== d.id) ?? d)

  return (
    <>
      <div className={obrasStyles.hero}>
        <div className="wrap">
          <div className={obrasStyles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>Curadurías</b>
          </div>
          <div className={obrasStyles.cabeza}>
            <h1>{textos.entradaCuraduriasTitulo}</h1>
            <p>{textos.entradaCuraduriasTexto}</p>
          </div>
        </div>
      </div>

      <div className="wrap">
        {d && d2 && (
          <section className={styles.destacada} aria-labelledby="cur-destacada">
            {d.portada !== SIN_IMAGEN && (
              <div className={styles.lavado}>
                <Image src={d.portada} alt="" fill sizes="60vw" />
              </div>
            )}
            <div className={styles.destacadaGrid}>
              <div className={styles.destacadaTexto}>
                <span className="lbl">
                  Curaduría destacada · {d.acervo === 'Cruzada' ? 'Acervos cruzados' : d.acervo}
                </span>
                <h2 id="cur-destacada">{d.titulo}</h2>
                <p>{d.intro}</p>
                <span className={styles.destacadaMeta}>
                  {d.numObras ? `${d.numObras} obras` : 'Recorrido en preparación'} · {d.curador} ·
                  Tema: {d.tema}
                </span>
                <Link className={styles.cta} href={`/curadurias/${d.slug}`}>
                  Entrar a la curaduría
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </Link>
              </div>
              <div className={styles.collage}>
                <div className={styles.c1}>
                  <Image
                    src={d.portada}
                    alt={d.titulo}
                    fill
                    sizes="(max-width: 900px) 70vw, 30vw"
                    preload
                    unoptimized={d.portada === SIN_IMAGEN}
                  />
                </div>
                <div className={styles.c2}>
                  <Image
                    src={d2.portadaHero ?? d2.portada}
                    alt={d2.titulo}
                    fill
                    sizes="(max-width: 900px) 50vw, 25vw"
                    unoptimized={(d2.portadaHero ?? d2.portada) === SIN_IMAGEN}
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        <ListaCuradurias curadurias={curadurias} />
      </div>
    </>
  )
}
