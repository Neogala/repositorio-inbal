'use client'

// Menú lateral del panel: reemplaza al de Payload (admin.components.Nav).
import { useAuth, useNav } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'

import {
  acervoDe,
  esSuperadmin,
  gestionaContenidos,
  nombreDeRol,
  trabajaEnAcervo,
} from '@/access/roles'
import { marcarSalida } from '@/lib/copia-obra'
import { RUTA_GALERIA, destinoMenuObras } from '@/lib/volver-galeria'

import { BarraMovil } from './BarraMovil'
import { BuscadorGlobal } from './BuscadorGlobal'

type Item = {
  href: string
  label: string
  icono: keyof typeof ICONOS
  exacto?: boolean
  // Otras pantallas que cuentan como esta sección (Importar Excel es parte de Obras).
  tambien?: string[]
  // Quién lo ve: el administrador de contenidos (y el superadministrador), solo este, o
  // quien tiene obras a la vista (una cuenta de acervo sin acervo asignado no ve ninguna).
  permiso?: 'contenidos' | 'superadmin' | 'obras'
}

const SECCIONES: { titulo: string | null; items: Item[] }[] = [
  { titulo: null, items: [{ href: '/admin', label: 'Inicio', icono: 'inicio', exacto: true }] },
  {
    titulo: 'Colección',
    items: [
      {
        href: '/admin/collections/obras',
        label: 'Obras',
        icono: 'obras',
        permiso: 'obras',
        tambien: ['/admin/importar-obras'],
      },
      { href: '/admin/collections/media', label: 'Imágenes', icono: 'imagenes' },
      { href: '/admin/collections/documentos', label: 'Documentos', icono: 'documentos' },
    ],
  },
  {
    titulo: 'Contenido',
    items: [
      {
        href: '/admin/globals/inicio',
        label: 'Página de inicio',
        icono: 'pagina',
        permiso: 'contenidos',
      },
      {
        href: '/admin/globals/sitio',
        label: 'Textos del sitio',
        icono: 'textos',
        permiso: 'contenidos',
      },
      {
        href: '/admin/collections/acervos',
        label: 'Acervos',
        icono: 'acervos',
        permiso: 'contenidos',
      },
      {
        href: '/admin/collections/curadurias',
        label: 'Curadurías',
        icono: 'curadurias',
        permiso: 'contenidos',
      },
      {
        href: '/admin/collections/audios',
        label: 'Audios',
        icono: 'audios',
        permiso: 'contenidos',
      },
      {
        href: '/admin/collections/paginas',
        label: 'Páginas',
        icono: 'textos',
        permiso: 'contenidos',
      },
    ],
  },
  {
    titulo: 'Catálogos',
    items: [
      {
        href: '/admin/collections/autores',
        label: 'Autores',
        icono: 'catalogo',
        permiso: 'superadmin',
      },
      {
        href: '/admin/collections/tecnicas',
        label: 'Técnicas',
        icono: 'catalogo',
        permiso: 'superadmin',
      },
      {
        href: '/admin/collections/disciplinas',
        label: 'Disciplinas',
        icono: 'catalogo',
        permiso: 'superadmin',
      },
      {
        href: '/admin/collections/periodos',
        label: 'Periodos',
        icono: 'catalogo',
        permiso: 'superadmin',
      },
    ],
  },
  {
    titulo: 'Administración',
    items: [
      {
        href: '/admin/collections/users',
        label: 'Usuarios',
        icono: 'usuarios',
        permiso: 'superadmin',
      },
      {
        href: '/admin/collections/consultas',
        label: 'Consultas',
        icono: 'consultas',
        permiso: 'contenidos',
      },
      {
        href: '/admin/collections/bitacora',
        label: 'Bitácora',
        icono: 'bitacora',
        permiso: 'superadmin',
      },
    ],
  },
]

const ICONOS = {
  inicio: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  obras: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  imagenes: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5-9 9" />
    </>
  ),
  pagina: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M9 9v11" />
    </>
  ),
  textos: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  catalogo: (
    <>
      <path d="M4 5h16M4 10h16M4 15h10M4 20h7" />
    </>
  ),
  acervos: (
    <>
      <path d="M3 9.5 12 4l9 5.5" />
      <path d="M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18" />
    </>
  ),
  curadurias: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H20v-3" />
    </>
  ),
  documentos: (
    <>
      <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" />
      <path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" />
    </>
  ),
  audios: (
    <>
      <path d="M9 18V6l11-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  usuarios: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </>
  ),
  consultas: (
    <>
      <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" />
      <path d="M8 9h8M8 13h5" />
    </>
  ),
  bitacora: (
    <>
      <path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  revision: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  salir: (
    <>
      <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" />
      <path d="M10 16l4-4-4-4M14 12H4" />
    </>
  ),
}

function Icono({ nombre }: { nombre: keyof typeof ICONOS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="inbal-menu__icono">
      {ICONOS[nombre]}
    </svg>
  )
}

// Obras esperando decisión (o, para contenidos, aprobadas sin publicar). Se revisa al
// navegar, al guardar una obra, al volver a la pestaña y cada minuto.
const FILTRO_PENDIENTES = {
  'en-revision': 'where[revision][equals]=enviada',
  'por-publicar': 'where[revision][equals]=aprobada&where[publicada][not_equals]=true',
}
function usePorAprobar(activo: boolean, pathname: string, cola: keyof typeof FILTRO_PENDIENTES) {
  const [total, setTotal] = useState(0)

  useEffect(() => {
    if (!activo) return
    const consultar = () =>
      fetch(`/api/obras?limit=1&depth=0&select[id]=true&${FILTRO_PENDIENTES[cola]}`, {
        credentials: 'include',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setTotal(d.totalDocs))
        .catch(() => {})
    consultar()
    const intervalo = setInterval(consultar, 60_000)
    window.addEventListener('focus', consultar)
    window.addEventListener('inbal:revision', consultar)
    return () => {
      clearInterval(intervalo)
      window.removeEventListener('focus', consultar)
      window.removeEventListener('inbal:revision', consultar)
    }
  }, [activo, pathname, cola])

  return activo ? total : 0
}

const sinSuscripcion = () => () => {}

// INBAL-321: "Obras" lleva a la última galería vista en esta pestaña, con su búsqueda y
// filtros (lib/volver-galeria.ts). El servidor pinta la ruta fija; en el navegador cambia al
// listado guardado. Se vuelve a leer en cada render del menú, que ocurre al cambiar de página.
function useDestinoObras(enPorAprobar: boolean): string {
  const fijo = enPorAprobar ? `${RUTA_GALERIA}?estado=todas` : RUTA_GALERIA
  return useSyncExternalStore(
    sinSuscripcion,
    () => {
      try {
        const destino = destinoMenuObras(window.sessionStorage)
        return destino === RUTA_GALERIA ? fijo : destino
      } catch {
        return fijo
      }
    },
    () => fijo,
  )
}

export function Menu() {
  const pathname = usePathname()
  const { navOpen, setNavOpen } = useNav()
  const { user } = useAuth<{ email?: string; nombre?: string | null; rol?: string | null }>()

  // Quien revisa ve lo que espera su decisión; el administrador de contenidos, lo aprobado
  // que falta publicar; el editor, lo suyo que sigue en revisión.
  const cola = gestionaContenidos(user) && !esSuperadmin(user) ? 'por-publicar' : 'en-revision'
  const etiquetaCola =
    cola === 'por-publicar'
      ? 'Por publicar'
      : esSuperadmin(user) || user?.rol === 'responsable'
        ? 'Por aprobar'
        : 'En aprobación'
  const porAprobar = usePorAprobar(Boolean(user), pathname, cola)

  // La lista de pendientes es la galería filtrada: Obras no debe marcarse a la vez. Para
  // salir de ella Obras lleva el filtro explícito; Payload conserva el de la dirección si se quita.
  const estadoUrl = useSearchParams().get('estado')
  const enPorAprobar = pathname === '/admin/collections/obras' && estadoUrl === cola
  const destinoObras = useDestinoObras(enPorAprobar)
  const activo = (it: Item) =>
    !(enPorAprobar && it.icono === 'obras') &&
    (it.exacto
      ? pathname === it.href
      : [it.href, ...(it.tambien ?? [])].some((ruta) => pathname.startsWith(ruta)))
  const nombre = user?.nombre || user?.email || ''
  // En celular el menú es un panel encima de la página: al elegir algo se cierra.
  const cerrarEnMovil = () => {
    if (window.matchMedia('(max-width: 1024px)').matches) setNavOpen(false)
  }

  return (
    <aside
      className={`nav inbal-menu ${navOpen ? 'nav--nav-open' : ''}`}
      aria-label="Menú del panel"
    >
      <BarraMovil />
      <div className="inbal-menu__in">
        <button
          type="button"
          className="inbal-menu__cerrar"
          aria-label="Cerrar el menú"
          onClick={() => setNavOpen(false)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <Link href="/admin" className="inbal-menu__marca" onClick={cerrarEnMovil}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/admin/emblema.png" alt="" width={30} height={30} />
          <span>
            <b>Colección digital</b>
            <small>INBAL · Panel</small>
          </span>
        </Link>

        <BuscadorGlobal />

        <nav className="inbal-menu__nav">
          {SECCIONES.map((s) => ({
            ...s,
            items: s.items.filter(
              (it) =>
                !it.permiso ||
                (it.permiso === 'obras'
                  ? !trabajaEnAcervo(user) || Boolean(acervoDe(user))
                  : it.permiso === 'contenidos'
                    ? gestionaContenidos(user)
                    : esSuperadmin(user)),
            ),
          }))
            .filter((s) => s.items.length > 0)
            .map((s, i) => (
              <div key={i} className="inbal-menu__seccion">
                {s.titulo && <p className="inbal-menu__titulo">{s.titulo}</p>}
                {s.items.map((it) => (
                  <Link
                    key={it.href}
                    href={it.icono === 'obras' ? destinoObras : it.href}
                    className="inbal-menu__link"
                    aria-current={activo(it) ? 'page' : undefined}
                    onClick={cerrarEnMovil}
                  >
                    <Icono nombre={it.icono} />
                    {it.label}
                  </Link>
                ))}
                {s.titulo === 'Colección' && (porAprobar > 0 || enPorAprobar) && (
                  <Link
                    href={`/admin/collections/obras?estado=${cola}`}
                    className="inbal-menu__link"
                    aria-current={enPorAprobar ? 'page' : undefined}
                    onClick={cerrarEnMovil}
                  >
                    <Icono nombre="revision" />
                    {etiquetaCola}
                    {porAprobar > 0 && <span className="inbal-menu__aviso">{porAprobar}</span>}
                  </Link>
                )}
              </div>
            ))}
        </nav>

        <div className="inbal-menu__pie">
          <div className="inbal-menu__usuario">
            <span className="inbal-menu__avatar" aria-hidden="true">
              {nombre.charAt(0).toUpperCase()}
            </span>
            <span className="inbal-menu__nombre">
              <Link href="/admin/account" onClick={cerrarEnMovil}>
                {nombre}
              </Link>
              {/* Guion suave: si no cabe en una línea se parte en Super- / administrador. */}
              <small>
                {nombreDeRol(user?.rol).replace('Superadministrador', 'Super\u00ADadministrador')}
              </small>
            </span>
            <Link
              href="/admin/logout"
              className="inbal-menu__salir"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              // Antes del clic: con cambios sin guardar, el aviso de Payload lo intercepta.
              onPointerDown={marcarSalida}
              onKeyDown={(e) => e.key === 'Enter' && marcarSalida()}
            >
              <Icono nombre="salir" />
            </Link>
          </div>
        </div>
      </div>
    </aside>
  )
}
