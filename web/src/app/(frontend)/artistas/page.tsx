import type { Metadata } from 'next'
import Link from 'next/link'

import estilos from '@/components/obras/artistas.module.css'
import styles from '@/components/obras/obras.module.css'
import { normalizar } from '@/lib/normalizar'
import { facetas } from '@/lib/obras'

export const metadata: Metadata = {
  title: 'Artistas',
  description:
    'Índice alfabético de los artistas con obra publicada en la Colección Digital INBAL.',
}

const ABECEDARIO = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('')

// Letra del índice: sin acentos ("Á" va en la A) y "#" para lo que no empieza con letra.
function letraDe(nombre: string) {
  const primera = nombre.trim().charAt(0)
  if (primera.toUpperCase() === 'Ñ') return 'Ñ'
  const letra = normalizar(primera).toUpperCase()
  return ABECEDARIO.includes(letra) ? letra : '#'
}

export default async function ArtistasPage() {
  const { artistas } = await facetas()
  const grupos = new Map<string, typeof artistas>()
  for (const a of artistas) {
    const letra = letraDe(a.valor)
    grupos.set(letra, [...(grupos.get(letra) ?? []), a])
  }
  const letras = [...ABECEDARIO, '#'].filter((l) => grupos.has(l))

  return (
    <>
      <div className={styles.hero}>
        <div className="wrap">
          <div className={styles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <Link href="/obras">Obras</Link>{' '}
            &nbsp;›&nbsp; <b>Artistas</b>
          </div>
          <div className={styles.cabeza}>
            <h1>Artistas</h1>
            <p>
              {artistas.length.toLocaleString('es-MX')} artistas con obra publicada en la colección,
              en orden alfabético. Elige uno para ver sus obras.
            </p>
          </div>
        </div>
      </div>

      <div className="wrap">
        <nav className={estilos.letras} aria-label="Ir a la letra">
          {[...ABECEDARIO, '#'].map((l) =>
            grupos.has(l) ? (
              <a key={l} href={`#letra-${l === '#' ? 'otros' : l}`}>
                {l}
              </a>
            ) : (
              <span key={l} aria-hidden="true">
                {l}
              </span>
            ),
          )}
        </nav>

        {letras.map((l) => (
          <section
            key={l}
            id={`letra-${l === '#' ? 'otros' : l}`}
            className={estilos.grupo}
            aria-labelledby={`titulo-${l === '#' ? 'otros' : l}`}
          >
            <h2 id={`titulo-${l === '#' ? 'otros' : l}`}>{l}</h2>
            <ul>
              {grupos.get(l)!.map((a) => (
                <li key={a.valor}>
                  <Link href={`/obras?artista=${encodeURIComponent(a.valor)}`}>
                    {a.etiqueta}
                    <span>{a.total}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
