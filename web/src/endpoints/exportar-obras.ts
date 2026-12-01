// Exportación de fichas de obra a Excel desde el panel (INBAL-327).
//
// 1. contar: cuántas fichas entran en el alcance elegido (selección, resultados filtrados o
//    todo lo autorizado), para mostrarlo antes de descargar.
// 2. iniciar: fija la lista de fichas confirmadas (ids en el orden de la galería) y deja el
//    registro en la bitácora.
// 3. lote: datos, imágenes y miniaturas de un grupo de esas fichas. Cada lote vuelve a
//    aplicar el acceso de Obras con el usuario: si alguien pierde el permiso a la mitad, lo
//    que ya no puede ver no sale.
// 4. terminar: anota en la bitácora cuántas se exportaron y cómo terminó.
//
// El navegador arma los archivos (lib/exportar/libro.ts): así ninguna función sostiene un
// libro de miles de obras ni responde más de 4.5 MB, y cada petición dura segundos.
import {
  APIError,
  combineQueries,
  executeAccess,
  type Endpoint,
  type PayloadRequest,
  type Where,
} from 'payload'

import { exportaObras } from '../access/roles'
import {
  condicionesGaleria,
  describirFiltros,
  leerFiltrosGaleria,
  type FiltrosGaleria,
} from '../lib/filtros-galeria'
import { filaObra, filasImagenes, type ObraExport } from '../lib/exportar/obras'
import { TAMANOS_PANEL, planExportacion, type Incidencia } from '../lib/exportar/partes'
import { conErroresSubida as conErrores } from '../lib/responder-errores-subida'

export type Alcance = 'seleccion' | 'filtros' | 'todo'

const ALCANCES: Record<Alcance, string> = {
  seleccion: 'obras seleccionadas',
  filtros: 'resultados de los filtros actuales',
  todo: 'todas las obras autorizadas',
}

// La selección de la galería son las tarjetas cargadas; esto es un tope de seguridad.
const MAX_SELECCION = 5_000

const SITIO = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

const error = (mensaje: string, status = 400) => new APIError(mensaje, status, undefined, true)

export function autorizarExportacion(req: Pick<PayloadRequest, 'user'>) {
  if (!req.user) throw error('Entra de nuevo al panel para exportar obras.', 401)
  if (!exportaObras(req.user)) throw error('No tienes permiso para exportar obras.', 403)
}

const cuerpo = async (req: PayloadRequest) => {
  try {
    return ((await req.json?.()) ?? {}) as Record<string, unknown>
  } catch {
    throw error('La petición no trae datos válidos.')
  }
}

const enteros = (v: unknown, max: number) => {
  if (!Array.isArray(v)) return []
  if (v.length > max)
    throw error(`Se pueden exportar hasta ${max.toLocaleString('es-MX')} obras seleccionadas.`)
  return [...new Set(v.filter((n): n is number => Number.isSafeInteger(n) && n > 0))]
}

type Peticion = { alcance: Alcance; filtros: FiltrosGaleria; ids: number[]; miniaturas: boolean }

function leerPeticion(d: Record<string, unknown>): Peticion {
  const alcance = (Object.keys(ALCANCES) as Alcance[]).find((a) => a === d.alcance)
  if (!alcance) throw error('Elige qué obras exportar.')
  const ids = alcance === 'seleccion' ? enteros(d.ids, MAX_SELECCION) : []
  if (alcance === 'seleccion' && !ids.length) throw error('No hay obras seleccionadas.')
  return { alcance, filtros: leerFiltrosGaleria(d.filtros), ids, miniaturas: d.miniaturas === true }
}

// El nombre del autor del filtro sale del catálogo, no del navegador: es el que se busca en
// las obras sin ligar y el que queda en la bitácora.
async function conAutor(req: PayloadRequest, p: Peticion): Promise<Peticion> {
  const autor = p.filtros.autor
  if (!autor) return p
  const termino = await req.payload
    .findByID({
      collection: 'autores',
      id: autor.id,
      depth: 0,
      overrideAccess: true,
      req,
      select: { nombre: true },
    })
    .catch(() => null)
  return { ...p, filtros: { ...p.filtros, autor: { id: autor.id, nombre: termino?.nombre ?? '' } } }
}

// El mismo "where" que la galería; el acceso de Obras (acervo del usuario, sin papelera) lo
// agrega Payload con overrideAccess: false.
function donde(p: Peticion): Where {
  if (p.alcance === 'seleccion') return { id: { in: p.ids } }
  if (p.alcance === 'todo') return {}
  const c = condicionesGaleria(p.filtros)
  return c.length ? { and: c as Where[] } : {}
}

// Ids de las fichas del alcance, en el orden de la galería. Con payload.find (pagination:
// false) Payload corre hooks y acceso por campo en cada obra: con la base completa (~59 mil)
// tardaba 25-33 s en Vercel. Aquí se arma el mismo filtro que find (acceso de lectura de
// Obras del usuario, sin papelera) y el adaptador solo trae los ids.
async function idsDelAlcance(req: PayloadRequest, p: Peticion): Promise<number[]> {
  const obras = req.payload.collections.obras.config
  const acceso = await executeAccess({ req, disableErrors: true }, obras.access.read)
  if (acceso === false) return []
  let where = combineQueries(donde(p), acceso)
  if (obras.trash) where = combineQueries(where, { deletedAt: { exists: false } })
  const { docs } = await req.payload.db.find<{ id: number }>({
    collection: 'obras',
    where,
    sort: [p.filtros.orden, 'id'],
    select: { id: true },
    pagination: false,
    req,
  })
  return docs.map((d) => d.id)
}

const contar = (req: PayloadRequest, p: Peticion) =>
  req.payload
    .count({ collection: 'obras', where: donde(p), overrideAccess: false, req })
    .then((r) => r.totalDocs)

const planes = (total: number) => ({
  conMiniaturas: planExportacion(total, TAMANOS_PANEL.conMiniaturas),
  sinMiniaturas: planExportacion(total, TAMANOS_PANEL.sinMiniaturas),
})

function resumen(p: Peticion, total: number) {
  const que =
    p.alcance === 'filtros'
      ? `${ALCANCES.filtros}: ${describirFiltros(p.filtros)}`
      : ALCANCES[p.alcance]
  return `${total.toLocaleString('es-MX')} ${total === 1 ? 'ficha' : 'fichas'} (${que}), ${p.miniaturas ? 'con' : 'sin'} miniaturas.`
}

const usuarioDe = (req: PayloadRequest) =>
  req.user as unknown as { id: number; nombre?: string | null; email?: string }

async function miRegistro(req: PayloadRequest) {
  const id = Number(req.routeParams?.id)
  if (!Number.isSafeInteger(id) || id <= 0) throw error('Referencia de exportación inválida.')
  const r = await req.payload
    .findByID({ collection: 'bitacora', id, depth: 0, overrideAccess: true })
    .catch(() => null)
  const usuario = r && (typeof r.usuario === 'object' ? r.usuario?.id : r.usuario)
  if (!r || r.accion !== 'exportar' || usuario !== usuarioDe(req).id)
    throw error('No se encontró la exportación.', 404)
  return r
}

export const endpointsExportarObras: Endpoint[] = [
  {
    path: '/exportar-obras/contar',
    method: 'post',
    handler: conErrores(async (req) => {
      autorizarExportacion(req)
      const p = await conAutor(req, leerPeticion(await cuerpo(req)))
      const total = await contar(req, p)
      return Response.json({ total, ...planes(total) })
    }),
  },
  {
    path: '/exportar-obras/iniciar',
    method: 'post',
    handler: conErrores(async (req) => {
      autorizarExportacion(req)
      const p = await conAutor(req, leerPeticion(await cuerpo(req)))
      // Solo los ids, en el orden de la galería; el id desempata para que el orden sea estable.
      const ids = await idsDelAlcance(req, p)
      if (!ids.length) throw error('No hay fichas de obra para exportar con este alcance.', 404)
      const plan = p.miniaturas
        ? planes(ids.length).conMiniaturas
        : planes(ids.length).sinMiniaturas
      const u = usuarioDe(req)
      const registro = await req.payload.create({
        collection: 'bitacora',
        data: {
          accion: 'exportar',
          obraTitulo: 'Exportación a Excel',
          usuario: u.id,
          usuarioNombre: u.nombre || u.email || null,
          resumen: `Inició la exportación de ${resumen(p, ids.length)}`,
          cambios: {
            alcance: p.alcance,
            filtros: p.alcance === 'filtros' ? p.filtros : null,
            seleccionadas: p.alcance === 'seleccion' ? p.ids.length : null,
            miniaturas: p.miniaturas,
            total: ids.length,
            archivos: plan.archivos,
            estado: 'iniciada',
          },
        },
        overrideAccess: true,
      })
      return Response.json({
        registro: registro.id,
        ids,
        plan,
        alcance: ALCANCES[p.alcance],
        filtros: p.alcance === 'filtros' ? describirFiltros(p.filtros) : null,
      })
    }),
  },
  {
    path: '/exportar-obras/lote',
    method: 'post',
    handler: conErrores(async (req) => {
      autorizarExportacion(req)
      const d = await cuerpo(req)
      const miniaturas = d.miniaturas === true
      const tope = (miniaturas ? TAMANOS_PANEL.conMiniaturas : TAMANOS_PANEL.sinMiniaturas).porLote
      const ids = enteros(d.ids, tope)
      if (!ids.length) throw error('El lote no trae obras.')
      const { docs } = await req.payload.find({
        collection: 'obras',
        where: { id: { in: ids } },
        depth: 1,
        pagination: false,
        overrideAccess: false,
        req,
      })
      const porId = new Map(docs.map((o) => [o.id, o as unknown as ObraExport]))
      const obras = ids.map((id) => porId.get(id)).filter((o): o is ObraExport => Boolean(o))
      const incidencias: Incidencia[] = []
      const faltan = ids.length - obras.length
      if (faltan)
        incidencias.push({
          motivo: `${faltan} ${faltan === 1 ? 'ficha ya no está disponible' : 'fichas ya no están disponibles'} para tu usuario (se borraron, se enviaron a la papelera o cambiaron de acervo después de confirmar la exportación).`,
        })
      let lista
      if (miniaturas) {
        const { miniaturas: generar } = await import('../lib/exportar/miniaturas')
        lista = await generar(
          obras.map((o) => (o.imagen && typeof o.imagen === 'object' ? (o.imagen as never) : null)),
          {
            alFallar: (i, e) => {
              incidencias.push({
                sigropam: obras[i].sigropam || obras[i].clavePublica,
                titulo: obras[i].titulo,
                motivo:
                  'Imagen no disponible: no se pudo leer o reducir su imagen principal. La ficha se exportó con todos sus datos.',
              })
              req.payload.logger.warn(
                { err: e, obra: obras[i].id },
                'No se pudo generar la miniatura de una obra al exportar.',
              )
            },
          },
        )
      }
      return Response.json({
        obras: obras.map(filaObra),
        imagenes: obras.flatMap((o) => filasImagenes(o, SITIO)),
        ...(lista ? { miniaturas: lista } : {}),
        incidencias,
      })
    }),
  },
  {
    path: '/exportar-obras/:id/terminar',
    method: 'post',
    handler: conErrores(async (req) => {
      autorizarExportacion(req)
      const registro = await miRegistro(req)
      const d = await cuerpo(req)
      const cambios = (registro.cambios ?? {}) as Record<string, unknown>
      if (cambios.estado !== 'iniciada') return Response.json({ ok: true })
      const estado = ['terminada', 'cancelada', 'fallida'].includes(String(d.estado))
        ? String(d.estado)
        : 'terminada'
      const numero = (v: unknown) =>
        Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0
      const exportadas = numero(d.exportadas)
      const archivos = numero(d.archivos)
      const incidencias = numero(d.incidencias)
      const texto = {
        terminada: 'Exportó',
        cancelada: 'Canceló la exportación después de',
        fallida: 'La exportación falló después de',
      }[estado]
      await req.payload.update({
        collection: 'bitacora',
        id: registro.id,
        data: {
          resumen: `${texto} ${exportadas.toLocaleString('es-MX')} de ${String(registro.resumen ?? '').replace(/^Inició la exportación de /, '')}${archivos ? ` ${archivos} ${archivos === 1 ? 'archivo' : 'archivos'}.` : ''}${incidencias ? ` ${incidencias} incidencias.` : ''}`,
          cambios: { ...cambios, estado, exportadas, archivosGenerados: archivos, incidencias },
        },
        overrideAccess: true,
      })
      return Response.json({ ok: true })
    }),
  },
]
