'use client'

// Barra superior del panel en celular y tableta, con el mismo diseño que la del
// sitio público: marca a la izquierda, buscador y menú a la derecha. Reemplaza la
// de Payload (logo suelto, "/" y un avatar sin función). En las pantallas de alta
// o edición la marca cede su lugar a "‹ Nueva obra", que regresa a la lista.
import { useNav } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

const SECCIONES: Record<string, string> = {
  obras: 'Obras',
  media: 'Imágenes',
  users: 'Usuarios',
  acervos: 'Acervos',
  curadurias: 'Curadurías',
  audios: 'Audios',
  documentos: 'Documentos',
  autores: 'Autores',
  tecnicas: 'Técnicas',
  disciplinas: 'Disciplinas',
  periodos: 'Periodos',
  bitacora: 'Bitácora',
  consultas: 'Consultas',
  paginas: 'Páginas',
}

const DETALLE: Record<string, [nuevo: string, editar: string]> = {
  obras: ['Nueva obra', 'Editar obra'],
  media: ['Subir imagen', 'Editar imagen'],
  users: ['Nuevo usuario', 'Editar usuario'],
  acervos: ['Nuevo acervo', 'Editar acervo'],
  curadurias: ['Nueva curaduría', 'Editar curaduría'],
  audios: ['Nuevo audio', 'Editar audio'],
  documentos: ['Nuevo documento', 'Editar documento'],
  autores: ['Nuevo autor', 'Editar autor'],
  tecnicas: ['Nueva técnica', 'Editar técnica'],
  disciplinas: ['Nueva disciplina', 'Editar disciplina'],
  periodos: ['Nuevo periodo', 'Editar periodo'],
  bitacora: ['Bitácora', 'Movimiento'],
  consultas: ['Consultas', 'Consulta'],
  paginas: ['Nueva página', 'Editar página'],
}

// Título de la pantalla y, si es una pantalla dentro de una lista, a dónde regresar.
export function ubicacion(pathname: string): { titulo: string; regresar?: string } {
  const partes = pathname.replace(/\/$/, '').split('/').slice(2)
  if (partes.length === 0) return { titulo: 'Inicio' }
  if (partes[0] === 'account') return { titulo: 'Tu cuenta' }
  if (partes[0] === 'globals') return { titulo: partes[1] === 'sitio' ? 'Textos del sitio' : 'Página de inicio' }
  if (partes[0] === 'collections' && partes[1]) {
    const lista = `/admin/collections/${partes[1]}`
    if (!partes[2]) return { titulo: SECCIONES[partes[1]] ?? 'Panel' }
    const [nuevo, editar] = DETALLE[partes[1]] ?? ['Nuevo', 'Editar']
    return { titulo: partes[2] === 'create' ? nuevo : editar, regresar: lista }
  }
  return { titulo: 'Panel' }
}

const sinCambios = () => () => {}

export function BarraMovil() {
  const pathname = usePathname()
  const { navOpen, setNavOpen } = useNav()
  // El portal necesita document: en el servidor no se dibuja.
  const enNavegador = useSyncExternalStore(
    sinCambios,
    () => true,
    () => false,
  )
  const { titulo, regresar } = ubicacion(pathname)

  // Con el menú abierto la página de atrás no se desplaza; Esc lo cierra.
  useEffect(() => {
    if (!navOpen || !window.matchMedia('(max-width: 1024px)').matches) return
    const previo = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && setNavOpen(false)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.body.style.overflow = previo
      document.removeEventListener('keydown', alTeclear)
    }
  }, [navOpen, setNavOpen])

  if (!enNavegador) return null

  return createPortal(
    <>
      <header className="inbal-barra">
        {regresar ? (
          <Link
            href={regresar}
            className="inbal-barra__regresar"
            aria-label={`${titulo}: regresar a la lista`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            <span>{titulo}</span>
          </Link>
        ) : (
          <Link
            href="/admin"
            className="inbal-barra__marca"
            aria-label={`Administración de la Colección digital INBAL · ${titulo}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/logo-guinda.png" alt="" width={81} height={29} />
            <span className="inbal-barra__sep" aria-hidden="true" />
            <span className="inbal-barra__texto">Administración</span>
          </Link>
        )}
        <button
          type="button"
          className="inbal-barra__lupa"
          aria-label="Abrir el buscador"
          onClick={() => window.dispatchEvent(new Event('inbal:buscar'))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
        <button
          type="button"
          className="inbal-barra__menu"
          aria-label="Abrir el menú"
          aria-expanded={navOpen}
          onClick={() => setNavOpen(true)}
        >
          <span />
          <span />
          <span />
        </button>
      </header>
      <div
        className={`inbal-barra__fondo ${navOpen ? 'inbal-barra__fondo--visible' : ''}`}
        aria-hidden="true"
        onClick={() => setNavOpen(false)}
      />
    </>,
    document.body,
  )
}
