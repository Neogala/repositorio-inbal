'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useId, useState, useTransition } from 'react'

import { escribirFiltros, type FiltrosObras } from '@/lib/filtros-obras'
import { RangoAnios } from '@/components/obras/RangoAnios'
import type { FacetasAcervo } from '@/lib/obras'
import styles from './acervos.module.css'

// Búsqueda y filtros dentro de la página de un acervo (INBAL-303): texto, artista,
// disciplina y rango de años. Solo cambian las obras de este museo; el acervo no va en la
// URL porque lo fija la página.
export function FiltrosAcervo({
  filtros,
  facetas,
  total,
}: {
  filtros: FiltrosObras
  facetas: FacetasAcervo
  total: number
}) {
  const router = useRouter()
  const pathname = usePathname()
  const id = useId()
  const [pendiente, startTransition] = useTransition()
  const [q, setQ] = useState(filtros.q)
  // Lo último que este campo mandó a la URL.
  const [enviada, setEnviada] = useState(filtros.q)
  const [qPrevia, setQPrevia] = useState(filtros.q)
  // Si la búsqueda cambia desde fuera (atrás/adelante), el campo la sigue; pero no cuando
  // la URL solo alcanza lo que ya mandamos, para no borrar lo que se siguió escribiendo.
  if (filtros.q !== qPrevia) {
    setQPrevia(filtros.q)
    if (filtros.q !== enviada) {
      setQ(filtros.q)
      setEnviada(filtros.q)
    }
  }

  function aplicar(cambios: Partial<FiltrosObras>) {
    const siguiente = { ...filtros, ...cambios, museos: [], pagina: 1 }
    const qs = escribirFiltros(siguiente).toString()
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}#obras-acervo` : `${pathname}#obras-acervo`, {
        scroll: false,
      })
    })
  }

  const buscarTexto = useEffectEvent((texto: string) => {
    if (texto === filtros.q) return
    setEnviada(texto)
    aplicar({ q: texto })
  })
  useEffect(() => {
    const t = setTimeout(() => buscarTexto(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])

  const artista = filtros.artistas[0] ?? ''
  const disciplina = filtros.disciplinas[0] ?? ''
  const hay = Boolean(
    filtros.q ||
    filtros.artistas.length ||
    filtros.disciplinas.length ||
    filtros.desde != null ||
    filtros.hasta != null,
  )

  return (
    <div className={styles.filtrosAcervo} role="search" aria-label="Buscar en este acervo">
      <div className={styles.filtroCampo}>
        <label htmlFor={`${id}-q`}>Buscar en el acervo</label>
        <input
          id={`${id}-q`}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Título, artista o técnica"
        />
      </div>
      <div className={styles.filtroCampo}>
        <label htmlFor={`${id}-artista`}>Artista</label>
        <select
          id={`${id}-artista`}
          value={artista}
          onChange={(e) => aplicar({ artistas: e.target.value ? [e.target.value] : [] })}
        >
          <option value="">Todos</option>
          {facetas.artistas.map((o) => (
            // Sin obras con los demás filtros no se elige (INBAL-340).
            <option key={o.valor} value={o.valor} disabled={o.total === 0 && o.valor !== artista}>
              {o.etiqueta} ({o.total})
            </option>
          ))}
        </select>
      </div>
      <div className={styles.filtroCampo}>
        <label htmlFor={`${id}-disciplina`}>Disciplina</label>
        <select
          id={`${id}-disciplina`}
          value={disciplina}
          onChange={(e) => aplicar({ disciplinas: e.target.value ? [e.target.value] : [] })}
        >
          <option value="">Todas</option>
          {facetas.disciplinas.map((o) => (
            <option
              key={o.valor}
              value={o.valor}
              disabled={o.total === 0 && o.valor !== disciplina}
            >
              {o.etiqueta} ({o.total})
            </option>
          ))}
        </select>
      </div>
      {facetas.anioMin != null && (
        <fieldset className={styles.filtroAnios}>
          <legend>Años</legend>
          {/* Campos numéricos en vez de listas de años (INBAL-341). */}
          <RangoAnios
            className={styles.rangoAcervo}
            claseMensaje={styles.rangoMensaje}
            desde={filtros.desde}
            hasta={filtros.hasta}
            etiquetaDesde="Desde el año"
            etiquetaHasta="Hasta el año"
            onAplicar={(desde, hasta) => aplicar({ desde, hasta })}
          />
        </fieldset>
      )}
      <div className={styles.filtroPie}>
        <p id={`${id}-total`} role="status" aria-live="polite" data-pendiente={pendiente}>
          <b>{total.toLocaleString('es-MX')}</b> {total === 1 ? 'obra' : 'obras'}
        </p>
        {hay && (
          <button
            type="button"
            onClick={() => {
              setQ('')
              setEnviada('')
              aplicar({ q: '', artistas: [], disciplinas: [], desde: null, hasta: null })
            }}
          >
            Limpiar filtros
          </button>
        )}
      </div>
    </div>
  )
}
