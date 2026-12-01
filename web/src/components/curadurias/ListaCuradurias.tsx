'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'

import type { CuraduriaResumen } from '@/lib/curadurias'
import styles from './curadurias.module.css'
import { SIN_IMAGEN } from './sin-imagen'

const ACERVOS = ['Todas', 'MUNAL', 'MAM', 'MUNAE', 'San Carlos', 'Cruzadas'] as const

export function ListaCuradurias({ curadurias }: { curadurias: CuraduriaResumen[] }) {
  const [acervo, setAcervo] = useState<(typeof ACERVOS)[number]>('Todas')
  const lista = curadurias.filter((c) =>
    acervo === 'Todas'
      ? true
      : acervo === 'Cruzadas'
        ? c.acervo === 'Cruzada'
        : c.acervo === acervo,
  )

  return (
    <>
      <div className={styles.filtros}>
        <span className={styles.etiquetaFiltro}>Por acervo</span>
        <div className={styles.chips}>
          {ACERVOS.map((a) => (
            <button
              key={a}
              type="button"
              className={styles.chip}
              aria-pressed={acervo === a}
              onClick={() => setAcervo(a)}
            >
              {a}
            </button>
          ))}
        </div>
        <span className={styles.conteo} aria-live="polite">
          <b>{lista.length}</b> curadurías
        </span>
      </div>

      <div className={styles.grid}>
        {lista.length === 0 && (
          <div className={styles.vacio}>
            <b>Sin curadurías</b>
            No hay curadurías con esos filtros todavía.
          </div>
        )}
        {lista.map((c) => (
          <Link key={c.id} href={`/curadurias/${c.slug}`} className={styles.tarjeta}>
            <div className={styles.portada}>
              <span className={styles.acervo}>{c.acervo}</span>
              <Image
                src={c.portada}
                alt={c.titulo}
                fill
                sizes="(max-width: 700px) 100vw, 400px"
                unoptimized={c.portada === SIN_IMAGEN}
              />
            </div>
            <div className={styles.tema}>{c.tema}</div>
            <h3>{c.titulo}</h3>
            <p>{c.intro}</p>
            <div className={styles.meta}>
              <span className={styles.curador}>{c.curador}</span> ·{' '}
              <span className={styles.n}>
                {c.numObras ? `${c.numObras} obras` : 'En preparación'}
              </span>
            </div>
            <span className={styles.flecha}>Ver recorrido →</span>
          </Link>
        ))}
      </div>
    </>
  )
}
