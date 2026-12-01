import Link from 'next/link'

import styles from './obras.module.css'

// Números a mostrar: primera, última y dos alrededor de la actual, con huecos.
function paginasVisibles(actual: number, total: number): (number | '…')[] {
  const set = new Set([1, total, actual - 2, actual - 1, actual, actual + 1, actual + 2])
  const nums = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const res: (number | '…')[] = []
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) res.push('…')
    res.push(n)
  })
  return res
}

// Lo usan /obras e Investigación; cada página arma su URL con href(pagina).
export function Paginador({
  actual,
  totalPaginas,
  href,
}: {
  actual: number
  totalPaginas: number
  href: (pagina: number) => string
}) {
  if (totalPaginas <= 1) return null

  return (
    <nav aria-label="Paginación de resultados">
      <ul className={styles.paginador}>
        <li>
          {actual > 1 ? (
            <Link href={href(actual - 1)} aria-label="Página anterior">
              ‹
            </Link>
          ) : (
            <span className={styles.deshabilitado} aria-hidden="true">
              ‹
            </span>
          )}
        </li>
        {paginasVisibles(actual, totalPaginas).map((n, i) => (
          <li key={`${n}-${i}`}>
            {n === '…' ? (
              <span aria-hidden="true">…</span>
            ) : (
              <Link
                href={href(n)}
                aria-current={n === actual ? 'page' : undefined}
                aria-label={`Página ${n}`}
              >
                {n}
              </Link>
            )}
          </li>
        ))}
        <li>
          {actual < totalPaginas ? (
            <Link href={href(actual + 1)} aria-label="Página siguiente">
              ›
            </Link>
          ) : (
            <span className={styles.deshabilitado} aria-hidden="true">
              ›
            </span>
          )}
        </li>
      </ul>
    </nav>
  )
}
