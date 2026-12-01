import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Endpoint, PayloadRequest } from 'payload'

import { acervoDe, veTodosLosAcervos } from '../access/roles'
import { normalizar } from '../lib/normalizar'
import { drizzleDe } from '../lib/sql'

// Consultas agregadas para el panel. Sustituyen pedir todas las obras (sugerencias)
// o un conteo por cada chip de filtro (galería) por un solo viaje a Postgres.

const db = (req: PayloadRequest) => drizzleDe(req.payload)
const sinSesion = () =>
  Response.json({ error: 'Tu sesión terminó. Entra de nuevo al panel.' }, { status: 401 })

// Mismo criterio que el operador like de Payload: todas las palabras, sin importar el orden.
function palabras(columna: SQL, q: string): SQL[] {
  return q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => sql`${columna} ILIKE ${`%${w.replace(/[\\%_]/g, '\\$&')}%`}`)
}

const donde = (c: SQL[]) => (c.length ? sql`WHERE ${sql.join(c, sql` AND `)}` : sql``)

// Mismo alcance que el acceso de Obras: editores y responsables solo cuentan su acervo; sin
// acervo, ninguno. Lo que está en la papelera (INBAL-249) no cuenta para nadie.
function alcance(req: PayloadRequest): SQL[] {
  const fuera = sql`deleted_at IS NULL`
  if (veTodosLosAcervos(req.user)) return [fuera]
  const acervo = acervoDe(req.user)
  return [fuera, acervo ? sql`museo = ${acervo}` : sql`false`]
}

// GET /api/obras-panel/sugerencias?campo=autor&q=vel: valores existentes que contienen q.
export const sugerencias: Endpoint = {
  path: '/obras-panel/sugerencias',
  method: 'get',
  handler: async (req) => {
    if (!req.user) return sinSesion()
    const campo = req.searchParams.get('campo')
    if (campo !== 'autor' && campo !== 'tecnica' && campo !== 'disciplina' && campo !== 'fondo')
      return Response.json({ error: 'No se puede buscar por ese campo.' }, { status: 400 })
    const col = sql`${sql.identifier(campo)}`
    const c = [
      ...alcance(req),
      sql`${col} IS NOT NULL`,
      sql`${col} <> ''`,
      ...palabras(col, req.searchParams.get('q') ?? ''),
    ]
    const { rows } = await db(req).execute(sql`
      SELECT ${col} AS valor FROM obras ${donde(c)}
      GROUP BY ${col} ORDER BY count(*) DESC, ${col} LIMIT 20`)
    return Response.json((rows as { valor: string }[]).map((r) => r.valor))
  },
}

const CONDICION_ESTADO: Record<string, SQL> = {
  publicadas: sql`publicada`,
  ocultas: sql`publicada IS NOT TRUE`,
  'sin-imagen': sql`imagen_id IS NULL`,
  'por-confirmar': sql`derechos = 'por-confirmar'`,
  'en-revision': sql`revision = 'enviada'`,
  'por-publicar': sql`revision = 'aprobada' AND publicada IS NOT TRUE`,
}

// Filtro de autor (INBAL-327): la obra ligada a ese término del catálogo o, si aún no se liga,
// con el mismo nombre en su campo de texto. El nombre se lee del catálogo.
async function condicionAutor(req: PayloadRequest): Promise<SQL[]> {
  const id = Number(req.searchParams.get('autor'))
  if (!Number.isSafeInteger(id) || id <= 0) return []
  const termino = await req.payload
    .findByID({
      collection: 'autores',
      id,
      depth: 0,
      overrideAccess: true,
      req,
      select: { nombre: true },
    })
    .catch(() => null)
  const nombre = termino?.nombre?.trim()
  return [nombre ? sql`(autor_cat_id = ${id} OR autor = ${nombre})` : sql`autor_cat_id = ${id}`]
}

// GET /api/obras-panel/conteos?q=&acervo=&estado=&autor=: conteo de cada chip de la galería
// con los demás filtros aplicados.
export const conteos: Endpoint = {
  path: '/obras-panel/conteos',
  method: 'get',
  handler: async (req) => {
    if (!req.user) return sinSesion()
    const q = req.searchParams.get('q') ?? ''
    const acervo = req.searchParams.get('acervo') ?? ''
    const estado = CONDICION_ESTADO[req.searchParams.get('estado') ?? '']
    // busqueda se guarda sin acentos. Igual que la galería, también por No. de Pago en Especie
    // (INBAL-330), que va en su propia columna.
    const enBusqueda = palabras(sql`busqueda`, normalizar(q))
    const enPago = palabras(sql`pago_especie`, q)
    const base = [
      ...alcance(req),
      ...(await condicionAutor(req)),
      ...(enBusqueda.length
        ? [sql`((${sql.join(enBusqueda, sql` AND `)}) OR (${sql.join(enPago, sql` AND `)}))`]
        : []),
    ]

    const [porEstado, porAcervo] = await Promise.all([
      db(req).execute(sql`
        SELECT count(*)::int AS "todas",
          count(*) FILTER (WHERE ${CONDICION_ESTADO.publicadas})::int AS "publicadas",
          count(*) FILTER (WHERE ${CONDICION_ESTADO.ocultas})::int AS "ocultas",
          count(*) FILTER (WHERE ${CONDICION_ESTADO['sin-imagen']})::int AS "sin-imagen",
          count(*) FILTER (WHERE ${CONDICION_ESTADO['por-confirmar']})::int AS "por-confirmar",
          count(*) FILTER (WHERE ${CONDICION_ESTADO['en-revision']})::int AS "en-revision",
          count(*) FILTER (WHERE ${CONDICION_ESTADO['por-publicar']})::int AS "por-publicar"
        FROM obras ${donde(acervo ? [...base, sql`museo = ${acervo}`] : base)}`),
      db(req).execute(sql`
        SELECT museo::text AS museo, count(*)::int AS total
        FROM obras ${donde(estado ? [...base, estado] : base)} GROUP BY museo`),
    ])
    const acervos: Record<string, number> = { '': 0 }
    for (const r of porAcervo.rows as { museo: string; total: number }[]) {
      acervos[r.museo] = r.total
      acervos[''] += r.total
    }
    return Response.json({ estados: porEstado.rows[0], acervos })
  },
}
