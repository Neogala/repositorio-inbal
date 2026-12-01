import type { Endpoint, PayloadRequest } from 'payload'

export type Uso = { donde: string; titulo: string; href: string }

// Llaves del global Inicio que guardan imágenes, con su nombre en el panel.
const CAMPOS_INICIO: Record<string, string> = {
  portadaObras: 'portada animada',
  portadaInicial: 'imagen de fondo de la portada',
  imagen: 'tarjeta de accesos',
  curaduriaImagen: 'banda de curaduría',
}

const idDe = (v: unknown) =>
  typeof v === 'number'
    ? v
    : v && typeof v === 'object' && 'id' in v
      ? (v as { id: number }).id
      : null

// Recorre el global buscando el id en las llaves de imagen (arreglos y grupos incluidos).
export function enInicio(valor: unknown, id: number, encontrados: Set<string>) {
  if (Array.isArray(valor)) return valor.forEach((v) => enInicio(v, id, encontrados))
  if (!valor || typeof valor !== 'object') return
  for (const [llave, v] of Object.entries(valor)) {
    const nombre = CAMPOS_INICIO[llave]
    if (nombre && (Array.isArray(v) ? v.map(idDe) : [idDe(v)]).includes(id)) encontrados.add(nombre)
    else enInicio(v, id, encontrados)
  }
}

// Dónde se usa una imagen: obras, acervos, curadurías y la página de inicio. Para decidir
// antes de borrarla o reemplazarla. Solo con sesión del panel.
export const usosMedia: Endpoint = {
  path: '/:id/usos',
  method: 'get',
  handler: async (req: PayloadRequest) => {
    if (!req.user)
      return Response.json(
        { error: 'Tu sesión terminó. Entra de nuevo al panel.' },
        { status: 401 },
      )
    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id)) return Response.json({ error: 'id inválido' }, { status: 400 })
    const { payload } = req
    const comun = { depth: 0, limit: 20, req, overrideAccess: false } as const

    const [obras, acervos, curadurias, inicio] = await Promise.all([
      payload.find({
        ...comun,
        collection: 'obras',
        where: { or: [{ imagen: { equals: id } }, { galeria: { in: [id] } }] },
        select: { titulo: true, clavePublica: true },
      }),
      payload.find({
        ...comun,
        collection: 'acervos',
        where: {
          or: [
            { imagen: { equals: id } },
            { 'curaduria.imagen': { equals: id } },
            { 'curaduria.extras': { in: [id] } },
          ],
        },
        select: { nombre: true },
      }),
      payload.find({
        ...comun,
        collection: 'curadurias',
        where: { or: [{ portada: { equals: id } }, { portadaSecundaria: { equals: id } }] },
        select: { titulo: true },
      }),
      payload.findGlobal({ slug: 'inicio', depth: 0, req, overrideAccess: false }),
    ])

    const enLaPortada = new Set<string>()
    enInicio(inicio, id, enLaPortada)

    const usos: Uso[] = [
      ...obras.docs.map((o) => ({
        donde: 'Obra',
        titulo: `${o.titulo} (${o.clavePublica})`,
        href: `/admin/collections/obras/${o.id}`,
      })),
      ...acervos.docs.map((a) => ({
        donde: 'Acervo',
        titulo: a.nombre,
        href: `/admin/collections/acervos/${a.id}`,
      })),
      ...curadurias.docs.map((c) => ({
        donde: 'Curaduría',
        titulo: c.titulo,
        href: `/admin/collections/curadurias/${c.id}`,
      })),
      ...[...enLaPortada].map((nombre) => ({
        donde: 'Página de inicio',
        titulo: nombre,
        href: '/admin/globals/inicio',
      })),
    ]
    const total = obras.totalDocs + acervos.totalDocs + curadurias.totalDocs + enLaPortada.size
    return Response.json({ usos, total })
  },
}
