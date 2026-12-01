import Link from 'next/link'
import type { Payload, Where } from 'payload'

import {
  acervoDe,
  filtroDeObras,
  gestionaContenidos,
  nombreDeRol,
  trabajaEnAcervo,
} from '@/access/roles'
import { ambienteActual } from '@/lib/ambiente'
import { conDerechosDeImagen } from '@/lib/derechos'
import type { Media } from '@/payload-types'
import { BuscarInicio } from './BuscarInicio'

function hace(fecha: string) {
  const min = Math.round((Date.now() - new Date(fecha).getTime()) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  return new Date(fecha).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
}

const ICONOS = {
  obra: 'M12 5v14M5 12h14',
  imagen: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01',
  portada: 'M4 5h16v6H4zM4 15h7v4H4zM14 15h6v4h-6z',
  textos: 'M5 6V4h14v2M12 4v16M9 20h6',
  curaduria: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  sitio: 'M14 5h5v5M19 5l-8 8M18 14v5H5V6h5',
}

const ACCESOS: { texto: string; ayuda: string; href: string; icono: keyof typeof ICONOS; externo?: boolean; contenidos?: boolean; ficha?: boolean }[] = [
  { texto: 'Agregar obra', ayuda: 'Una ficha nueva', href: '/admin/collections/obras/create', icono: 'obra', ficha: true },
  { texto: 'Subir imágenes', ayuda: 'Una o varias', href: '/admin/collections/media', icono: 'imagen' },
  { texto: 'Editar portada', ayuda: 'Obras del inicio', href: '/admin/globals/inicio', icono: 'portada', contenidos: true },
  { texto: 'Editar textos', ayuda: 'Menú, pie y títulos', href: '/admin/globals/sitio', icono: 'textos', contenidos: true },
  { texto: 'Nueva curaduría', ayuda: 'Con su recorrido', href: '/admin/collections/curadurias/create', icono: 'curaduria', contenidos: true },
  { texto: 'Ver el sitio', ayuda: 'Como lo ve el público', href: '/', icono: 'sitio', externo: true },
]

// INBAL-320: "Ver el sitio" abre el sitio de este mismo ambiente; fuera de producción
// dice cuál, para no confundirlo con el sitio público.
function ayudaSitio() {
  const { clave, sitio } = ambienteActual()
  return clave === 'produccion' ? 'Como lo ve el público' : `En ${sitio}`
}

const diaActual = () => Math.floor(Date.now() / 86_400_000)

const miniatura = (m: unknown) =>
  m && typeof m === 'object' ? ((m as Media).sizes?.miniatura?.url ?? (m as Media).url) : null

// Inicio del panel: buscar, empezar una tarea, atender pendientes y retomar lo último.
// Componente de servidor; Payload le pasa la instancia y el usuario.
export async function Bienvenida({
  payload,
  user,
}: {
  payload: Payload
  user?: {
    id?: number | string
    email?: string
    nombre?: string | null
    rol?: string | null
    acervo?: string | null
  } | null
}) {
  // Las cifras y las obras recientes respetan el acervo de quien entra (INBAL-292).
  const alcance = filtroDeObras(user)
  const conAlcance = (where?: Where): Where | undefined =>
    alcance ? { and: [alcance, ...(where ? [where] : [])] } : where
  const sinAlcance = alcance === false
  const contar = async (where: Where) =>
    sinAlcance ? 0 : (await payload.count({ collection: 'obras', where: conAlcance(where) })).totalDocs

  // Solo obras que el público ya puede ver: esta imagen nunca revela una privada.
  const visible: Parameters<Payload['count']>[0]['where'] = {
    and: [
      { publicada: { equals: true } },
      { imagen: { exists: true } },
      conDerechosDeImagen,
    ],
  }

  const [publicadas, sinImagen, porConfirmar, enRevision, porPublicar, curadurias, recientes, conImagen] = await Promise.all([
    contar({ publicada: { equals: true } }),
    contar({ imagen: { exists: false } }),
    contar({ derechos: { equals: 'por-confirmar' } }),
    contar({ revision: { equals: 'enviada' } }),
    contar({ and: [{ revision: { equals: 'aprobada' } }, { publicada: { not_equals: true } }] }),
    payload.find({
      collection: 'curadurias',
      pagination: false,
      depth: 0,
      select: { capitulos: true },
    }),
    // depth 1 trae la imagen y el usuario que editó.
    sinAlcance
      ? { docs: [] }
      : payload.find({
          collection: 'obras',
          where: conAlcance(),
          sort: '-updatedAt',
          limit: 4,
          depth: 1,
        }),
    contar(visible),
  ])

  // Una obra distinta cada día, siempre la misma durante ese día.
  const dia = diaActual()
  const delDia = conImagen
    ? (
        await payload.find({
          collection: 'obras',
          where: conAlcance(visible),
          sort: 'id',
          limit: 1,
          page: (dia % conImagen) + 1,
          depth: 1,
        })
      ).docs[0]
    : null
  const imagenDelDia =
    delDia && typeof delDia.imagen === 'object' && delDia.imagen
      ? (delDia.imagen.sizes?.ficha?.url ?? delDia.imagen.url)
      : null

  // Solo el nombre de pila: el completo ocupa dos renglones en el celular.
  const nombre = user?.nombre?.trim().split(/\s+/)[0] || user?.email?.split('@')[0]
  const sinRecorrido = curadurias.docs.filter((c) => !c.capitulos?.length).length
  const admin = gestionaContenidos(user)
  const sinAcervo = trabajaEnAcervo(user) && !acervoDe(user)

  const pendientes = [
    {
      valor: enRevision,
      texto: 'Obras por aprobar',
      ayuda: 'El responsable de su acervo las aprueba o las devuelve.',
      href: '/admin/collections/obras?estado=en-revision',
    },
    {
      valor: admin ? porPublicar : 0,
      texto: 'Aprobadas sin publicar',
      ayuda: 'Ya las aprobó su acervo; falta publicarlas.',
      href: '/admin/collections/obras?estado=por-publicar',
    },
    {
      valor: porConfirmar,
      texto: 'Derechos por confirmar',
      ayuda: 'Define si cada imagen se puede mostrar.',
      href: '/admin/collections/obras?estado=por-confirmar',
    },
    {
      valor: sinImagen,
      texto: 'Obras sin imagen',
      ayuda: 'Agrégales una imagen principal.',
      href: '/admin/collections/obras?estado=sin-imagen',
    },
    {
      valor: admin ? sinRecorrido : 0,
      texto: 'Curadurías sin recorrido',
      ayuda: 'Se muestran como "Recorrido en preparación".',
      href: '/admin/collections/curadurias',
    },
  ].filter((p) => p.valor > 0)

  return (
    <section className="inbal-inicio">
      <header className="inbal-inicio__banda">
        <div className="inbal-inicio__saludo">
          <h1 className="inbal-inicio__titulo">Hola{nombre ? `, ${nombre}` : ''}</h1>
          <p>
            {publicadas.toLocaleString('es-MX')} obras publicadas · {curadurias.docs.length}{' '}
            curadurías · {nombreDeRol(user?.rol)}
            {acervoDe(user) ? ` · ${acervoDe(user) === '*' ? 'Todos los acervos' : acervoDe(user)}` : ''}
          </p>
          {sinAcervo && (
            <p className="inbal-revision" role="status">
              Tu cuenta aún no tiene un acervo asignado, así que no ves obras. Pide al
              superadministrador que te asigne uno.
            </p>
          )}
          <BuscarInicio />
        </div>
        {imagenDelDia && delDia && (
          <Link href={`/admin/collections/obras/${delDia.id}`} className="inbal-inicio__obra-dia">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imagenDelDia} alt="" />
            <span>
              <small>Obra del día</small>
              <b>{delDia.titulo}</b>
              <i>{delDia.autor}</i>
            </span>
          </Link>
        )}
      </header>

      <nav className="inbal-inicio__accesos" aria-label="Accesos directos">
        {ACCESOS.filter(
          (a) => (!a.contenidos || admin) && (!a.ficha || (!sinAcervo && (trabajaEnAcervo(user) || user?.rol === 'admin'))),
        ).map((a) => {
          const ayuda = a.icono === 'sitio' ? ayudaSitio() : a.ayuda
          const contenido = (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={ICONOS[a.icono]} />
              </svg>
              <span>
                <b>{a.texto}</b>
                <small>{ayuda}</small>
              </span>
            </>
          )
          return a.externo ? (
            <a key={a.href} href={a.href} target="_blank" rel="noopener" className="inbal-inicio__acceso">
              {contenido}
            </a>
          ) : (
            <Link key={a.href} href={a.href} className="inbal-inicio__acceso">
              {contenido}
            </Link>
          )
        })}
      </nav>

      <div className="inbal-inicio__columnas">
        <section aria-labelledby="inicio-atender">
          <h2 id="inicio-atender">Por atender</h2>
          {pendientes.length === 0 ? (
            <p className="inbal-inicio__vacio">La colección está al día.</p>
          ) : (
            <ul className="inbal-inicio__pendientes">
              {pendientes.map((p) => (
                <li key={p.texto}>
                  <Link href={p.href}>
                    <b>{p.valor.toLocaleString('es-MX')}</b>
                    <span>
                      <strong>{p.texto}</strong>
                      <small>{p.ayuda}</small>
                    </span>
                    <i aria-hidden="true">→</i>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="inicio-recientes">
          <h2 id="inicio-recientes">
            Editadas hace poco
            {/* Sin acervo asignado no hay obras que listar (INBAL-318). */}
            {!sinAcervo && <Link href="/admin/collections/obras">Ver todas</Link>}
          </h2>
          {recientes.docs.length === 0 ? (
            <p className="inbal-inicio__vacio">Aún no hay obras.</p>
          ) : (
            <ul className="inbal-inicio__recientes">
              {recientes.docs.map((o) => {
                const src = miniatura(o.imagen)
                const quien = o.editadoPor && typeof o.editadoPor === 'object' ? o.editadoPor : null
                const editor = quien ? quien.nombre || quien.email.split('@')[0] : null
                return (
                  <li key={o.id}>
                    <Link href={`/admin/collections/obras/${o.id}`}>
                      {src ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt="" />
                      ) : (
                        <span className="inbal-inicio__sin">Sin imagen</span>
                      )}
                      <b>{o.titulo}</b>
                      <small>{`${editor ?? o.autor} · ${hace(o.updatedAt)}`}</small>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </section>
  )
}
