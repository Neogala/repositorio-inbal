'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { usePanelModal } from '@/components/usePanelModal'
import type { NavLink } from '@/lib/navigation'
import styles from './SiteHeader.module.css'

// En el home el encabezado va transparente sobre la portada y se vuelve sólido
// al bajar el 72% de la pantalla, igual que en prototipo/index.html.
// En las demás páginas siempre es sólido.
const SOLID_AFTER = 0.72

// --verde, la base de la portada; también va en el viewport del home (page.tsx).
const COLOR_PORTADA = '#1e5b4f'

export function SiteHeader({ menu }: { menu: NavLink[] }) {
  const pathname = usePathname()
  const router = useRouter()
  // Al regenerar el home tras guardar en el panel, Next puede entregar la raíz como
  // "/index", y el encabezado salía sólido y blanco sobre la portada. Por eso también
  // se acepta "/index" y, ya en el navegador, basta con que la portada esté en la página.
  const [hayPortada, setHayPortada] = useState(false)
  const overHero = pathname === '/' || pathname === '/index' || hayPortada

  const [scrolledPastHero, setScrolledPastHero] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')

  const searchInput = useRef<HTMLInputElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const menuPanel = useRef<HTMLDivElement>(null)

  const solid = !overHero || scrolledPastHero

  useEffect(() => {
    const revisar = () => setHayPortada(document.querySelector('[data-portada]') !== null)
    revisar()
  }, [pathname])

  useEffect(() => {
    if (!overHero) return
    const onScroll = () => setScrolledPastHero(window.scrollY > window.innerHeight * SOLID_AFTER)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [overHero])

  // La barra del navegador (theme-color) toma el tono de la portada mientras está arriba y
  // se pone blanca junto con el encabezado. El fondo al jalar lo cambia styles.css.
  useEffect(() => {
    const color = solid ? '#ffffff' : COLOR_PORTADA
    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    if (metas.length) metas.forEach((m) => (m.content = color))
    else {
      const m = document.createElement('meta')
      m.name = 'theme-color'
      m.content = color
      document.head.appendChild(m)
    }
  }, [solid])

  useEffect(() => {
    document.body.classList.toggle('overflow-hidden', menuOpen)
    return () => document.body.classList.remove('overflow-hidden')
  }, [menuOpen])

  // El menú móvil se comporta como modal: foco adentro, Tab atrapado, Escape cierra.
  usePanelModal(menuOpen, menuPanel, () => setMenuOpen(false))

  useEffect(() => {
    if (!searchOpen || menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeSearch()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen, searchOpen])

  // El campo aparece con una transición; se enfoca al terminar.
  useEffect(() => {
    if (!searchOpen) return
    const t = setTimeout(() => searchInput.current?.focus(), 150)
    return () => clearTimeout(t)
  }, [searchOpen])

  function openSearch() {
    setSearchOpen(true)
  }

  function closeSearch() {
    setSearchOpen(false)
    setQuery('')
    searchButton.current?.focus()
  }

  // Al cerrar, usePanelModal regresa el foco al botón del menú.
  function closeMenu() {
    setMenuOpen(false)
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    router.push(`/obras?q=${encodeURIComponent(q)}`)
    closeSearch()
  }

  return (
    <>
      <header className={styles.header} data-solid={solid} data-over-hero={overHero}>
        <div className={`wrap ${styles.nav}`}>
          <Link className={styles.brand} href="/">
            <span className={styles.logoWrap}>
              <Image
                className={styles.logoWhite}
                src="/img/logo-white.png"
                alt="INBAL"
                fill
                sizes="81px"
                loading="eager"
              />
              <Image
                className={styles.logoDark}
                src="/img/logo-guinda.png"
                alt=""
                fill
                sizes="81px"
                loading="eager"
              />
            </span>
            <span className={styles.sep} />
            <span className={styles.brandText}>Colección digital</span>
          </Link>

          <nav className={styles.menu} aria-label="Principal">
            {menu.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={pathname.startsWith(link.href) ? 'page' : undefined}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className={styles.search} data-open={searchOpen}>
            <button
              ref={searchButton}
              type="button"
              className={styles.searchIcon}
              onClick={openSearch}
              aria-label="Buscar"
              aria-expanded={searchOpen}
            >
              <SearchIcon />
            </button>
            <form className={styles.searchForm} onSubmit={onSubmit} role="search">
              <SearchIcon />
              <label htmlFor="site-search" className="visually-hidden">
                Buscar obras, artistas, museos
              </label>
              <input
                ref={searchInput}
                id="site-search"
                type="search"
                className={styles.searchInput}
                placeholder="Buscar obras, artistas, museos…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                tabIndex={searchOpen ? 0 : -1}
                autoComplete="off"
              />
              <button
                type="button"
                className={styles.searchClose}
                onClick={closeSearch}
                aria-label="Cerrar búsqueda"
                tabIndex={searchOpen ? 0 : -1}
              >
                <CloseIcon />
              </button>
            </form>
          </div>

          <button
            ref={menuButton}
            type="button"
            className={styles.menuToggle}
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </header>

      <div
        id="mobile-menu"
        ref={menuPanel}
        className={styles.mobileMenu}
        data-open={menuOpen}
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        aria-hidden={!menuOpen}
        inert={!menuOpen}
      >
        <div className={styles.backdrop} onClick={closeMenu} />
        <nav className={styles.panel} aria-label="Menú">
          <button
            type="button"
            className={styles.panelClose}
            onClick={closeMenu}
            aria-label="Cerrar menú"
          >
            <CloseIcon />
          </button>
          {menu.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={pathname.startsWith(link.href) ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </>
  )
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}
