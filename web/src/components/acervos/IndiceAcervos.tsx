'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'

import type { Acervo } from '@/lib/acervos'
import styles from './acervos.module.css'

function normalizar(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

export function IndiceAcervos({ acervos }: { acervos: Acervo[] }) {
  const [q, setQ] = useState('')
  const t = normalizar(q.trim())
  const lista = acervos.filter(
    (a) => !t || normalizar(`${a.nombre} ${a.siglas} ${a.zona}`).includes(t),
  )

  return (
    <>
      <div className={styles.barra}>
        <div className={styles.buscar}>
          <span aria-hidden="true">⌕</span>
          <label htmlFor="q-acervos" className="visually-hidden">
            Buscar museo
          </label>
          <input
            id="q-acervos"
            type="search"
            placeholder="Buscar museo por nombre o zona…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <span className={styles.conteo} aria-live="polite">
          <b>{lista.length}</b> museos en la red
        </span>
      </div>

      {lista.length === 0 ? (
        <p className={styles.vacio}>Sin coincidencias.</p>
      ) : (
        <div className={styles.museos}>
          {lista.map((a, i) => (
            <Link
              key={a.slug}
              href={`/acervos/${a.slug}`}
              className={styles.tarjeta}
              style={{ '--card-rgb': a.rgb } as React.CSSProperties}
            >
              {a.imagen && (
                <Image src={a.imagen} alt={a.nombre} fill sizes="(max-width: 640px) 100vw, 300px" />
              )}
              <span className={styles.velo} />
              <span className={styles.cuerpo}>
                <span className={styles.num}>{String(i + 1).padStart(2, '0')}</span>
                <span className={styles.titulo}>{a.nombre}</span>
                <span className={styles.desc}>
                  {a.zona} · {a.digitalizadas.toLocaleString('es-MX')} obras digitalizadas
                </span>
                <span className={styles.cta}>
                  <span>Explorar</span>
                  <i>→</i>
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
