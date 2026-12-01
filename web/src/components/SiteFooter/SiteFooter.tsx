import Image from 'next/image'
import Link from 'next/link'

import { ligaDelPie, type PaginaBreve } from '@/lib/paginas-pie'
import type { DatosSitio } from '@/lib/textos-sitio'
import { ColorBarraPie } from './ColorBarraPie'
import styles from './SiteFooter.module.css'

export function SiteFooter({ sitio, paginas = [] }: { sitio: DatosSitio; paginas?: PaginaBreve[] }) {
  const year = new Date().getFullYear()

  return (
    <footer className={styles.footer}>
      <ColorBarraPie />
      <div className="wrap">
        <div className={styles.grid}>
          <div>
            <Link className={styles.brand} href="/">
              <span className={styles.logoWrap}>
                <Image src="/img/logo-white.png" alt="INBAL" fill sizes="81px" />
              </span>
              <span className={styles.sep} />
              <span className={styles.brandText}>Colección digital</span>
            </Link>
            <p className={styles.tag}>{sitio.textos.pieFrase}</p>
          </div>
          {sitio.pie.map((col) => (
            <nav key={col.title} className={styles.col} aria-label={col.title}>
              <h2>{col.title}</h2>
              {col.links.map((l) => ligaDelPie(l, paginas)).map((link) =>
                link.href ? (
                  <Link key={link.label} href={link.href}>
                    {link.label}
                  </Link>
                ) : (
                  <span key={link.label} className={styles.pendiente} title="Próximamente">
                    {link.label}
                    <small>Próximamente</small>
                  </span>
                ),
              )}
            </nav>
          ))}
        </div>
        <div className={styles.bottom}>
          <span>
            © {year} {sitio.textos.pieLegal}
          </span>
          <span>Colección Digital INBAL</span>
          {/* El href "#" lleva al inicio de la página (con scroll suave, por styles.css). */}
          <a className={styles.arriba} href="#">
            Volver arriba <i aria-hidden="true">↑</i>
          </a>
        </div>
      </div>
    </footer>
  )
}
