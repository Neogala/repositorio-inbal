import type { Endpoint, PayloadRequest } from 'payload'

import { esSuperadmin } from '../access/roles'
import { revalidarSitio } from '../hooks/revalidar'
import { CATALOGOS, type CatalogoSlug } from '../lib/catalogos'
import { contarFichas, moverObras } from '../lib/catalogos-obras'
import { revisarSustitucion } from '../lib/catalogos-inactivos'

// Fichas vinculadas a un valor de catálogo y su sustitución (INBAL-326).
// GET  /api/<catálogo>/:id/fichas     cuántas fichas lo usan (para los avisos del panel).
// POST /api/<catálogo>/:id/sustituir  { destino } pasa sus fichas a otro valor activo del
//                                      mismo catálogo. No cambia si el origen está activo.

type Termino = { id: number; nombre: string; activo?: boolean | null }

const error = (mensaje: string, status: number) => Response.json({ error: mensaje }, { status })

function idDeRuta(req: PayloadRequest) {
  const id = Number(req.routeParams?.id)
  return Number.isInteger(id) && id > 0 ? id : null
}

async function leer(req: PayloadRequest, slug: CatalogoSlug, id: unknown) {
  const n = Number(id)
  if (!Number.isInteger(n) || n <= 0) return null
  return (await req.payload
    .findByID({ collection: slug, id: n, depth: 0, req, overrideAccess: true })
    .catch(() => null)) as Termino | null
}

export function endpointsCatalogo(slug: CatalogoSlug): Endpoint[] {
  const { campoObra } = CATALOGOS[slug]
  return [
    {
      path: '/:id/fichas',
      method: 'get',
      handler: async (req) => {
        if (!req.user) return error('Tu sesión terminó. Entra de nuevo al panel.', 401)
        const id = idDeRuta(req)
        if (!id) return error('id inválido', 400)
        return Response.json(await contarFichas(req.payload, campoObra, id))
      },
    },
    {
      path: '/:id/sustituir',
      method: 'post',
      handler: async (req) => {
        if (!req.user) return error('Tu sesión terminó. Entra de nuevo al panel.', 401)
        // Mismo permiso que editar el catálogo.
        if (!esSuperadmin(req.user))
          return error('Solo el superadministrador cambia los catálogos.', 403)
        const id = idDeRuta(req)
        if (!id) return error('id inválido', 400)
        const cuerpo = (await req.json?.().catch(() => null)) as { destino?: unknown } | null
        const origen = await leer(req, slug, id)
        const destino = await leer(req, slug, cuerpo?.destino)
        const problema = revisarSustitucion(origen, destino)
        if (problema) return error(problema, origen ? 400 : 404)
        const total = await moverObras(req.payload, campoObra, id, destino!)
        await revalidarSitio()
        return Response.json({ total, origen: origen!.nombre, destino: destino!.nombre })
      },
    },
  ]
}
