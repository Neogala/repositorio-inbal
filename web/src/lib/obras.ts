// Fuente de obras para el sitio. Las páginas solo usan buscar, obtener y facetas;
// en la Fase 2 ARCA se sincroniza a la misma colección y esto no cambia.
import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import { unstable_cache } from 'next/cache'
import { getPayload, type Where } from 'payload'
import { cache } from 'react'

import { MUSEOS } from '@/collections/Obras'
import { acervosNombrados } from '@/lib/busqueda-obras'
import { normalizarClave } from '@/lib/clave-obra'
import { nombreDeMuseo } from '@/lib/museos'
import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
import { normalizar } from '@/lib/normalizar'
import {
  combinarRelacionadas,
  CRITERIOS,
  TOTAL_RELACIONADAS,
  valorRelacionable,
  type Criterio,
  type ObraRelacionable,
} from '@/lib/relacionadas'
import { drizzleDe } from '@/lib/sql'
import { armarVocabulario, sugerirBusqueda } from '@/lib/sugerencia-busqueda'
import { conDerechosDeImagen, muestraImagen } from '@/lib/derechos'
import { hayFiltros, type FiltrosObras, type Orden } from '@/lib/filtros-obras'
import config from '@/payload.config'
import type { Media, Obra } from '@/payload-types'

export const POR_PAGINA = 12

const ORDEN_PAYLOAD: Record<Exclude<Orden, 'relevancia'>, string> = {
  artista: 'autor',
  'anio-asc': 'anioInicio',
  'anio-desc': '-anioInicio',
  recientes: '-createdAt',
}

// Lo único que piden las tarjetas de obra: sin el resto de la ficha, sin el usuario
// que la editó y de la imagen solo URL, medidas y tamaños.
export const SELECT_TARJETA = {
  sigropam: true,
  // Liga de la ficha: /obras/<No. SIGROPAM> o /obras/PE-00125 (INBAL-330).
  clavePublica: true,
  titulo: true,
  autor: true,
  museo: true,
  disciplina: true,
  fechaTexto: true,
  derechos: true,
  imagen: true,
} as const
// Payload arma url a partir de filename, así que hay que pedir los dos.
export const POPULATE_IMAGEN = {
  media: {
    url: true,
    filename: true,
    alt: true,
    width: true,
    height: true,
    sizes: true,
    vistaPrevia: true,
  },
} as const
export type ObraResumen = Pick<Obra, 'id' | keyof typeof SELECT_TARJETA>

async function cliente() {
  return getPayload({ config })
}

// INBAL-356: opción para las obras sin término del catálogo; va al final del filtro.
export const SIN_PERIODO = 'Sin período'

// `idsPeriodo`: los términos del catálogo que corresponden a los periodos elegidos.
function construirWhere(f: FiltrosObras, idsPeriodo: number[] = []): Where {
  const and: Where[] = [{ publicada: { equals: true } }]

  if (f.q) {
    and.push({
      or: [
        { busqueda: { like: normalizar(f.q) } },
        { clavePublica: { equals: f.q.trim().toUpperCase() } },
      ],
    })
  }
  // INBAL-356: el periodo sale del catálogo (la relación), no del texto copiado. Un nombre
  // que ya no está en el catálogo no encuentra obras.
  if (f.periodos.length) {
    const conTermino = f.periodos.some((p) => p !== SIN_PERIODO)
    const o: Where[] = []
    if (conTermino) o.push({ periodoCat: { in: idsPeriodo.length ? idsPeriodo : [0] } })
    if (f.periodos.includes(SIN_PERIODO)) o.push({ periodoCat: { exists: false } })
    and.push(o.length === 1 ? o[0] : { or: o })
  }
  if (f.disciplinas.length) and.push({ disciplina: { in: f.disciplinas } })
  if (f.museos.length) and.push({ museo: { in: f.museos } })
  if (f.artistas.length) and.push({ autor: { in: f.artistas } })
  if (f.tecnicas.length) and.push({ tecnica: { in: f.tecnicas } })
  // Una obra entra al rango si su periodo de fechas se cruza con él.
  if (f.desde != null) and.push({ anioFin: { greater_than_equal: f.desde } })
  if (f.hasta != null) and.push({ anioInicio: { less_than_equal: f.hasta } })
  if (f.conImagen) {
    and.push({ imagen: { exists: true } }, conDerechosDeImagen)
  }

  return { and }
}

export type ResultadoBusqueda = {
  docs: ObraResumen[]
  totalDocs: number
  totalPages: number
  page: number
}

// Los términos del catálogo que corresponden a los periodos elegidos (INBAL-356).
async function idsDePeriodos(f: FiltrosObras): Promise<number[]> {
  if (!f.periodos.some((p) => p !== SIN_PERIODO)) return []
  return (await contarCatalogo()).periodos
    .filter((p) => f.periodos.includes(p.nombre))
    .map((p) => p.id)
}

export async function buscar(f: FiltrosObras): Promise<ResultadoBusqueda> {
  const payload = await cliente()
  const idsPeriodo = await idsDePeriodos(f)
  if (f.orden === 'relevancia' && f.q) return buscarPorRelevancia(payload, f, idsPeriodo)
  const orden = f.orden === 'relevancia' ? 'artista' : f.orden
  const r = await payload.find({
    collection: 'obras',
    where: construirWhere(f, idsPeriodo),
    // Primero las obras con imagen (pedido de la clienta, 5 nov), luego el orden elegido; el
    // id desempata (muchas obras comparten autor) para que la paginación sea estable.
    sort: ['-tieneImagen', ORDEN_PAYLOAD[orden], 'id'],
    page: f.pagina,
    limit: POR_PAGINA,
    depth: 1,
    select: SELECT_TARJETA,
    populate: POPULATE_IMAGEN,
    overrideAccess: false,
  })
  return {
    docs: r.docs,
    totalDocs: r.totalDocs,
    totalPages: r.totalPages,
    page: r.page ?? f.pagina,
  }
}

// INBAL-339: orden por relevancia. Payload solo ordena por columnas, así que el orden y la
// página salen de una consulta en SQL con los mismos filtros, y las tarjetas de payload.find
// con esos ids y construirWhere: lo que ve el visitante sigue pasando por el acceso de Obras.
const DE = 'áàäâãéèëêíìïîóòöôõúùüûñç'
const A = 'aaaaaeeeeiiiiooooouuuunc'
// Mismo criterio que normalizar() para las letras del español; solo se usa para puntuar.
const sinAcentos = (columna: SQL) => sql`translate(lower(coalesce(${columna}, '')), ${DE}, ${A})`
const lista = (valores: string[]) =>
  sql.join(
    valores.map((v) => sql`${v}`),
    sql`, `,
  )

// Puntos de una obra: 2 por cada palabra que está en el autor y 1 por cada una en el título.
// "orozco" pone las obras de Orozco antes que el "Retrato de José Clemente Orozco" de
// Siqueiros. Si la búsqueda nombra un acervo ("munal", "Museo Nacional de Arte"), sus obras
// suman como si coincidieran en el autor. Lo que solo coincide por técnica o clave, al final.
export function puntosSql(q: string): SQL {
  const palabras = normalizar(q).split(' ').filter(Boolean)
  if (!palabras.length) return sql`0`
  const autor = sinAcentos(sql`autor`)
  const titulo = sinAcentos(sql`titulo`)
  const puntos = palabras.map(
    (w) =>
      sql`(CASE WHEN position(${w} in ${autor}) > 0 THEN 2 ELSE 0 END + CASE WHEN position(${w} in ${titulo}) > 0 THEN 1 ELSE 0 END)`,
  )
  const acervos = acervosNombrados(q)
  if (acervos.length) {
    puntos.push(
      sql`(CASE WHEN museo IN (${lista(acervos)}) THEN ${sql.raw(String(2 * palabras.length))} ELSE 0 END)`,
    )
  }
  return sql.join(puntos, sql` + `)
}

async function buscarPorRelevancia(
  payload: Awaited<ReturnType<typeof cliente>>,
  f: FiltrosObras,
  idsPeriodo: number[],
): Promise<ResultadoBusqueda> {
  const db = drizzleDe(payload)
  const donde = sql.join(condicionesSql(f), sql` AND `)
  // Dentro de cada nivel de puntos, con imagen primero y luego por artista, como en A-Z.
  const [pagina, conteo] = await Promise.all([
    db.execute(sql`
      SELECT id FROM obras o WHERE ${donde}
      ORDER BY ${puntosSql(f.q)} DESC, tiene_imagen DESC NULLS LAST, autor ASC NULLS LAST, id
      LIMIT ${POR_PAGINA} OFFSET ${(f.pagina - 1) * POR_PAGINA}`),
    db.execute(sql`SELECT count(*)::int AS total FROM obras o WHERE ${donde}`),
  ])
  const ids = (pagina.rows as { id: number }[]).map((r) => Number(r.id))
  const totalDocs = Number((conteo.rows[0] as { total?: number } | undefined)?.total ?? 0)
  const base = { totalDocs, totalPages: Math.ceil(totalDocs / POR_PAGINA), page: f.pagina }
  if (!ids.length) return { ...base, docs: [] }
  const r = await payload.find({
    collection: 'obras',
    where: { and: [...(construirWhere(f, idsPeriodo).and as Where[]), { id: { in: ids } }] },
    limit: ids.length,
    pagination: false,
    depth: 1,
    select: SELECT_TARJETA,
    populate: POPULATE_IMAGEN,
    overrideAccess: false,
  })
  const porId = new Map(r.docs.map((o) => [o.id, o]))
  return { ...base, docs: ids.flatMap((id) => porId.get(id) ?? []) }
}

// INBAL-338: "¿Quisiste decir…?" cuando la búsqueda no da nada. Solo se ofrece si la búsqueda
// corregida sí encuentra obras con los mismos filtros.
export async function sugerencia(f: FiltrosObras): Promise<string | null> {
  if (!f.q) return null
  const t = await facetas()
  const vocabulario = armarVocabulario([
    ...t.artistas,
    ...t.tecnicas,
    ...t.disciplinas,
    ...t.periodos.filter((p) => p.valor !== SIN_PERIODO),
    ...t.museos.flatMap((m) => [
      { valor: m.valor, total: m.total },
      { valor: nombreDeMuseo(m.valor), total: m.total },
    ]),
  ])
  const q = sugerirBusqueda(f.q, vocabulario)
  if (!q) return null
  const payload = await cliente()
  const { totalDocs } = await payload.count({
    collection: 'obras',
    where: construirWhere({ ...f, q }, await idsDePeriodos(f)),
    overrideAccess: false,
  })
  return totalDocs > 0 ? q : null
}

// Cifras de la portada que se calculan solas (INBAL-143): las mismas del catálogo publicado
// que usan los filtros, más las curadurías publicadas.
export type FuenteCifra = 'manual' | 'obras' | 'con-imagen' | 'acervos' | 'curadurias'

export const cifrasDelCatalogo = unstable_cache(
  async (): Promise<Record<Exclude<FuenteCifra, 'manual'>, number>> => {
    const payload = await cliente()
    const [f, curadurias] = await Promise.all([
      facetas(),
      payload.count({
        collection: 'curadurias',
        where: { publicada: { equals: true } },
        overrideAccess: false,
      }),
    ])
    return {
      obras: f.total,
      'con-imagen': f.conImagen,
      acervos: f.museos.length,
      curadurias: curadurias.totalDocs,
    }
  },
  ['cifras-catalogo-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

export function valorDeCifra(
  c: { fuente: FuenteCifra | string; valor: number },
  calculadas: Record<Exclude<FuenteCifra, 'manual'>, number>,
): number {
  return c.fuente in calculadas ? calculadas[c.fuente as keyof typeof calculadas] : c.valor
}

// Documentos PDF de una obra (INBAL-259), como visitante: solo salen los de obras
// publicadas, por la regla de lectura de la colección.
export type DocumentoFicha = { titulo: string; descripcion: string; url: string; tamano: number }

// INBAL-300: localización de una obra publicada para la ficha, solo cuando el INBAL decide
// mostrarla (Sitio > Ficha de obra). El campo sigue siendo interno para la API pública: aquí
// se lee del servidor, de una sola obra publicada y solo esa columna.
export const localizacionDe = unstable_cache(
  async (obraId: number): Promise<string | null> => {
    const payload = await cliente()
    const { docs } = await payload.find({
      collection: 'obras',
      where: { and: [{ id: { equals: obraId } }, { publicada: { equals: true } }] },
      select: { localizacion: true },
      limit: 1,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    return (docs[0]?.localizacion as string | null | undefined)?.trim() || null
  },
  ['localizacion-obra-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

export const documentosDeObra = unstable_cache(
  async (obraId: number): Promise<DocumentoFicha[]> => {
    const payload = await cliente()
    const r = await payload.find({
      collection: 'documentos',
      where: { obras: { contains: obraId } },
      sort: 'titulo',
      limit: 50,
      pagination: false,
      depth: 0,
      overrideAccess: false,
    })
    return r.docs.flatMap((d) =>
      d.url
        ? [
            {
              titulo: d.titulo,
              descripcion: d.descripcion ?? '',
              url: d.url,
              tamano: d.filesize ?? 0,
            },
          ]
        : [],
    )
  },
  ['documentos-obra-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

// Fecha del último cambio en una obra publicada, para "Última actualización" en
// Investigación (antes era un texto fijo).
export const ultimaActualizacion = unstable_cache(
  // Texto ISO: la caché de Next guarda JSON y una Date regresaría como texto.
  async (): Promise<string | null> => {
    const payload = await cliente()
    const r = await payload.find({
      collection: 'obras',
      where: { publicada: { equals: true } },
      sort: '-updatedAt',
      limit: 1,
      depth: 0,
      select: { updatedAt: true },
      overrideAccess: false,
    })
    return r.docs[0]?.updatedAt ?? null
  },
  ['ultima-actualizacion-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

// Obras elegidas en el panel (bloques del acervo, INBAL-311), en el orden en que se
// eligieron. Solo las publicadas: una obra oculta desaparece del sitio sin dejar hueco.
export const obrasPorId = unstable_cache(
  async (ids: number[]): Promise<ObraResumen[]> => {
    if (!ids.length) return []
    const payload = await cliente()
    const r = await payload.find({
      collection: 'obras',
      where: { and: [{ id: { in: ids } }, { publicada: { equals: true } }] },
      limit: ids.length,
      pagination: false,
      depth: 1,
      select: SELECT_TARJETA,
      populate: POPULATE_IMAGEN,
      overrideAccess: false,
    })
    const porId = new Map(r.docs.map((o) => [o.id, o]))
    return ids.flatMap((id) => porId.get(id) ?? [])
  },
  ['obras-por-id-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

// Con vistaPrevia (solo en modo borrador, que activa /vista-previa tras validar la sesión
// del panel) también se obtienen las obras ocultas. La clave es el No. SIGROPAM o, en obras
// sin él, el No. de Pago en Especie (INBAL-330); otra cosa no consulta la base.
async function consultarObra(clave: string, vistaPrevia = false): Promise<Obra | null> {
  const c = normalizarClave(clave)
  if (!c) return null
  const payload = await cliente()
  const r = await payload.find({
    collection: 'obras',
    where: vistaPrevia
      ? { clavePublica: { equals: c } }
      : { and: [{ clavePublica: { equals: c } }, { publicada: { equals: true } }] },
    limit: 1,
    pagination: false,
    depth: 1,
    overrideAccess: vistaPrevia,
  })
  return r.docs[0] ?? null
}

const obtenerPublica = unstable_cache(
  (clave: string) => consultarObra(clave, false),
  ['ficha-publica-v2'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

export const obtener = cache((clave: string, vistaPrevia = false) =>
  vistaPrevia ? consultarObra(clave, true) : obtenerPublica(clave),
)

export type Opcion = { valor: string; etiqueta: string; total: number }

export type Facetas = {
  periodos: Opcion[]
  disciplinas: Opcion[]
  museos: Opcion[]
  artistas: Opcion[]
  tecnicas: Opcion[]
  anioMin: number | null
  anioMax: number | null
  total: number
  conImagen: number
}

type Conteo = {
  campo: 'periodo' | 'disciplina' | 'museo' | 'autor' | 'tecnica'
  valor: string
  total: number
}
type Resumen = {
  anio_min: number | null
  anio_max: number | null
  total: number
  con_imagen: number
}

const CAMPOS_FACETA = ['periodo', 'disciplina', 'museo', 'autor', 'tecnica'] as const
type CampoFaceta = (typeof CAMPOS_FACETA)[number]
const LISTA_DE = {
  periodo: 'periodos',
  disciplina: 'disciplinas',
  museo: 'museos',
  autor: 'artistas',
  tecnica: 'tecnicas',
} as const satisfies Record<CampoFaceta, keyof FiltrosObras>

// Conteo de un campo agrupado. El periodo se cuenta por su término del catálogo (INBAL-356):
// una obra sin término no suma a ninguno.
function conteoPorCampo(campo: CampoFaceta, donde: SQL) {
  if (campo === 'periodo')
    return sql`
      SELECT 'periodo' AS campo, p.nombre::text AS valor, count(*)::int AS total
      FROM obras o JOIN periodos p ON p.id = o.periodo_cat_id
      WHERE ${donde} GROUP BY p.nombre
      UNION ALL
      SELECT 'periodo' AS campo, ${SIN_PERIODO}::text AS valor, count(*)::int AS total
      FROM obras o WHERE ${donde} AND o.periodo_cat_id IS NULL HAVING count(*) > 0`
  const columna = sql`o.${sql.identifier(campo)}`
  return sql`
    SELECT ${sql.raw(`'${campo}'`)} AS campo, ${columna}::text AS valor, count(*)::int AS total
    FROM obras o WHERE ${donde} AND ${columna} IS NOT NULL
    GROUP BY ${columna}`
}

// Los filtros de construirWhere en SQL, sobre `obras o`: una sola versión para la consulta de
// relevancia (INBAL-339) y para los conteos de las facetas. `sin` deja fuera el filtro de ese
// campo: cada faceta cuenta lo que quedaría al sumar una opción suya a los demás filtros
// activos (INBAL-340).
export function condicionesSql(f: FiltrosObras, sin?: CampoFaceta): SQL[] {
  const c: SQL[] = [sql`o.publicada`, sql`o.deleted_at IS NULL`]
  const palabras = normalizar(f.q).split(' ').filter(Boolean)
  if (palabras.length) {
    // Como el like de Payload: todas las palabras, en cualquier orden.
    const enIndice = palabras.map(
      (w) => sql`o.busqueda ILIKE ${`%${w.replace(/[\\%_]/g, '\\$&')}%`}`,
    )
    c.push(
      sql`((${sql.join(enIndice, sql` AND `)}) OR o.clave_publica = ${f.q.trim().toUpperCase()})`,
    )
  }
  for (const campo of CAMPOS_FACETA) {
    const valores = f[LISTA_DE[campo]]
    if (campo === sin || !valores.length) continue
    if (campo !== 'periodo') {
      c.push(sql`o.${sql.identifier(campo)} IN (${lista(valores)})`)
      continue
    }
    // INBAL-356: el periodo es el término del catálogo, no el texto copiado.
    const enCatalogo = sql`o.periodo_cat_id IN (SELECT id FROM periodos WHERE nombre IN (${lista(valores)}))`
    c.push(
      valores.includes(SIN_PERIODO) ? sql`(${enCatalogo} OR o.periodo_cat_id IS NULL)` : enCatalogo,
    )
  }
  // Una obra entra al rango si su periodo de fechas se cruza con él.
  if (f.desde != null) c.push(sql`o.anio_fin >= ${f.desde}`)
  if (f.hasta != null) c.push(sql`o.anio_inicio <= ${f.hasta}`)
  // Misma regla que conDerechosDeImagen (INBAL-336): solo libre o autorizada muestran imagen.
  if (f.conImagen) c.push(sql`o.imagen_id IS NOT NULL`, sql`o.derechos IN ('libre', 'autorizada')`)
  return c
}

// Clave de la caché: sin orden ni página (no cambian los conteos) y con las listas
// ordenadas, para que el mismo filtro escrito en otro orden use la misma entrada.
export function claveConteos(f: FiltrosObras, campos: readonly CampoFaceta[]): string {
  const lista = (v: string[]) => [...new Set(v)].sort()
  return JSON.stringify({
    campos: [...campos].sort(),
    q: f.q,
    periodos: lista(f.periodos),
    disciplinas: lista(f.disciplinas),
    museos: lista(f.museos),
    artistas: lista(f.artistas),
    tecnicas: lista(f.tecnicas),
    desde: f.desde,
    hasta: f.hasta,
    conImagen: f.conImagen,
  })
}

// Conteos de las facetas con los filtros activos (INBAL-340): una consulta por campo, unidas.
// Se guarda 5 minutos por combinación de filtros; los hooks la invalidan con "obras".
const conteosFiltrados = unstable_cache(
  async (clave: string): Promise<Conteo[]> => {
    const { campos, ...resto } = JSON.parse(clave) as Omit<FiltrosObras, 'orden' | 'pagina'> & {
      campos: CampoFaceta[]
    }
    const f: FiltrosObras = { ...resto, orden: 'artista', pagina: 1 }
    const validos = campos.filter((c) => (CAMPOS_FACETA as readonly string[]).includes(c))
    if (!validos.length) return []
    const db = drizzleDe(await cliente())
    const r = await db.execute(
      sql.join(
        validos.map((c) => conteoPorCampo(c, sql.join(condicionesSql(f, c), sql` AND `))),
        sql` UNION ALL `,
      ),
    )
    return r.rows as Conteo[]
  },
  ['conteos-filtrados-v3'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

// Las opciones de siempre con el conteo de los filtros activos; las que se quedan sin obras
// van con 0 para mostrarse atenuadas.
export function conConteos(opciones: Opcion[], conteos: Map<string, number>): Opcion[] {
  return opciones.map((o) => ({ ...o, total: conteos.get(o.valor) ?? 0 }))
}

const mapaDe = (conteos: Conteo[], campo: CampoFaceta) =>
  new Map(conteos.filter((c) => c.campo === campo).map((c) => [c.valor, c.total]))

// Conteos del catálogo publicado con GROUP BY en Postgres. Se guarda en la caché de
// Next con la etiqueta "obras", que los hooks invalidan al guardar o importar.
const contarCatalogo = unstable_cache(
  async () => {
    const payload = await cliente()
    const db = drizzleDe(payload)
    const publicadas = sql`o.publicada AND o.deleted_at IS NULL`
    const [conteos, resumen, periodos] = await Promise.all([
      db.execute(
        sql.join(
          CAMPOS_FACETA.map((c) => conteoPorCampo(c, publicadas)),
          sql` UNION ALL `,
        ),
      ),
      db.execute(sql`
        SELECT min(least(anio_inicio, anio_fin))::float8 AS anio_min,
               max(greatest(anio_inicio, anio_fin))::float8 AS anio_max,
               count(*)::int AS total,
               count(imagen_id) FILTER (WHERE derechos IN ('libre', 'autorizada'))::int AS con_imagen
        FROM obras WHERE publicada AND deleted_at IS NULL`),
      // Orden del filtro de periodos: el del catálogo (INBAL-284).
      db.execute(sql`SELECT id, nombre FROM periodos ORDER BY orden NULLS LAST, nombre`),
    ])
    return {
      conteos: conteos.rows as Conteo[],
      resumen: resumen.rows[0] as Resumen,
      periodos: periodos.rows as { id: number; nombre: string }[],
    }
  },
  // v3: el periodo cuenta por su término del catálogo, con "Sin período" (INBAL-356).
  ['catalogo-obras-v3'],
  { tags: [ETIQUETA_OBRAS] },
)

// Opciones de filtro de un acervo (INBAL-303): artistas y disciplinas que tiene publicadas
// y su rango de años, para filtrar dentro de su página sin salir a /obras.
export type FacetasAcervo = {
  artistas: Opcion[]
  disciplinas: Opcion[]
  anioMin: number | null
  anioMax: number | null
  // Obras publicadas del acervo, sin filtros.
  total: number
}

export const facetasAcervo = unstable_cache(
  async (museos: string[]): Promise<FacetasAcervo> => {
    const payload = await cliente()
    const db = drizzleDe(payload)
    const enMuseos = sql.join(
      museos.map((m) => sql`${m}`),
      sql`, `,
    )
    const delMuseo = sql`o.publicada AND o.deleted_at IS NULL AND o.museo IN (${enMuseos})`
    const [conteos, rango] = await Promise.all([
      db.execute(
        sql`${conteoPorCampo('autor', delMuseo)} UNION ALL ${conteoPorCampo('disciplina', delMuseo)}`,
      ),
      db.execute(sql`
        SELECT min(least(anio_inicio, anio_fin))::float8 AS anio_min,
               max(greatest(anio_inicio, anio_fin))::float8 AS anio_max,
               count(*)::int AS total
        FROM obras WHERE publicada AND deleted_at IS NULL AND museo IN (${enMuseos})`),
    ])
    const filas = conteos.rows as Conteo[]
    const de = (campo: 'autor' | 'disciplina'): Opcion[] =>
      filas
        .filter((c) => c.campo === campo)
        .sort((x, y) => x.valor.localeCompare(y.valor, 'es'))
        .map(({ valor, total }) => ({ valor, etiqueta: valor, total }))
    const r = rango.rows[0] as {
      anio_min: number | null
      anio_max: number | null
      total: number
    }
    return {
      artistas: de('autor'),
      disciplinas: de('disciplina'),
      anioMin: r?.anio_min ?? null,
      anioMax: r?.anio_max ?? null,
      total: r?.total ?? 0,
    }
  },
  // v2: varias claves por acervo (INBAL-357) y conteos con alias o. (INBAL-340).
  ['facetas-acervo-v2'],
  { tags: [ETIQUETA_OBRAS] },
)

// Facetas de un acervo con los filtros de su página (INBAL-340): las mismas opciones con lo
// que quedaría en ese museo.
export async function facetasAcervoPara(museos: string[], f: FiltrosObras): Promise<FacetasAcervo> {
  const base = await facetasAcervo(museos)
  if (!hayFiltros({ ...f, museos: [] })) return base
  const conteos = await conteosFiltrados(claveConteos({ ...f, museos }, ['autor', 'disciplina']))
  return {
    ...base,
    artistas: conConteos(base.artistas, mapaDe(conteos, 'autor')),
    disciplinas: conConteos(base.disciplinas, mapaDe(conteos, 'disciplina')),
  }
}

// Facetas de /obras con los filtros activos (INBAL-340). Sin filtros, las del catálogo.
export async function facetasPara(f: FiltrosObras): Promise<Facetas> {
  const todas = await facetas()
  if (!hayFiltros(f)) return todas
  const conteos = await conteosFiltrados(claveConteos(f, CAMPOS_FACETA))
  return {
    ...todas,
    periodos: conConteos(todas.periodos, mapaDe(conteos, 'periodo')),
    disciplinas: conConteos(todas.disciplinas, mapaDe(conteos, 'disciplina')),
    museos: conConteos(todas.museos, mapaDe(conteos, 'museo')),
    artistas: conConteos(todas.artistas, mapaDe(conteos, 'autor')),
    tecnicas: conConteos(todas.tecnicas, mapaDe(conteos, 'tecnica')),
  }
}

// Opciones de filtro con su conteo sobre todo el catálogo publicado.
export const facetas = cache(async (): Promise<Facetas> => {
  const { conteos, resumen, periodos } = await contarCatalogo()
  const ordenPeriodos = periodos.map((p) => p.nombre)
  const de = (campo: Conteo['campo']) =>
    new Map(conteos.filter((c) => c.campo === campo).map((c) => [c.valor, c.total]))
  const ordenadas = (m: Map<string, number>): Opcion[] =>
    [...m.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([valor, total]) => ({ valor, etiqueta: valor, total }))
  // Primero en el orden del catálogo; al final, alfabéticos, los valores que aún no
  // están en él.
  const enOrden = (lista: readonly string[], m: Map<string, number>): Opcion[] => [
    ...lista.filter((v) => m.has(v)).map((v) => ({ valor: v, etiqueta: v, total: m.get(v)! })),
    ...ordenadas(new Map([...m].filter(([v]) => !lista.includes(v)))),
  ]

  const porMuseo = de('museo')
  return {
    periodos: enOrden(ordenPeriodos, de('periodo')),
    disciplinas: ordenadas(de('disciplina')),
    // Primero el orden de MUSEOS; al final los acervos dados de alta en el panel.
    museos: [
      ...MUSEOS.map((m) => m.value as string).filter((v) => porMuseo.has(v)),
      ...[...porMuseo.keys()].filter((v) => !MUSEOS.some((m) => m.value === v)).sort(),
    ].map((valor) => ({
      valor,
      etiqueta: etiquetaCortaMuseo(valor),
      total: porMuseo.get(valor)!,
    })),
    artistas: ordenadas(de('autor')),
    tecnicas: ordenadas(de('tecnica')),
    anioMin: resumen.anio_min,
    anioMax: resumen.anio_max,
    total: resumen.total,
    conImagen: resumen.con_imagen,
  }
})

// Autores con declaratoria de monumento artístico. Cada variante es un conjunto de
// fragmentos del nombre: el catálogo trae el mismo autor escrito de varias formas.
const MONUMENTOS_ARTISTICOS: { etiqueta: string; variantes: string[][] }[] = [
  { etiqueta: 'Alfaro Siqueiros, David', variantes: [['alfaro', 'siqueiros']] },
  { etiqueta: 'Dr. Atl', variantes: [['murillo', 'coronado'], ['dr. atl'], ['dr atl']] },
  { etiqueta: 'Herrán, Saturnino', variantes: [['herran', 'saturnino']] },
  { etiqueta: 'Izquierdo, María', variantes: [['izquierdo', 'maria']] },
  { etiqueta: 'Kahlo, Frida', variantes: [['kahlo', 'frida']] },
  { etiqueta: 'Orozco, José Clemente', variantes: [['orozco', 'jose clemente']] },
  { etiqueta: 'Rivera, Diego', variantes: [['rivera', 'diego']] },
  { etiqueta: 'Varo, Remedios', variantes: [['varo', 'remedios']] },
  { etiqueta: 'Velasco, José María', variantes: [['velasco', 'jose maria']] },
]

export type Monumento = { etiqueta: string; valores: string[]; total: number }

// Une cada monumento con los autores que hay en el catálogo; sin obras no se ofrece.
export function monumentosArtisticos(artistas: Opcion[]): Monumento[] {
  return MONUMENTOS_ARTISTICOS.flatMap(({ etiqueta, variantes }) => {
    const suyos = artistas.filter((o) => {
      const nombre = normalizar(o.valor)
      return variantes.some((partes) => partes.every((p) => nombre.includes(p)))
    })
    if (!suyos.length) return []
    return [
      {
        etiqueta,
        valores: suyos.map((o) => o.valor),
        total: suyos.reduce((n, o) => n + o.total, 0),
      },
    ]
  })
}

// Las n opciones con más obras (en orden alfabético) más las ya elegidas.
export function masFrecuentes(opciones: Opcion[], elegidas: string[], n = 30): Opcion[] {
  const top = new Set(
    [...opciones]
      .sort((a, b) => b.total - a.total)
      .slice(0, n)
      .map((o) => o.valor),
  )
  return opciones.filter((o) => top.has(o.valor) || elegidas.includes(o.valor))
}

// Nombre corto para filtros y tarjetas; las siglas cuando son conocidas.
const CORTAS: Record<string, string> = {
  MNSC: 'San Carlos',
  CAPILLA: 'Capilla Alfonsina',
  MCEDRFK: 'Casa Estudio Diego Rivera',
  MTAC: 'Tamayo',
  GPBA: 'Gerencia Bellas Artes',
  EXTERESA: 'Ex Teresa',
  ENPEG: 'La Esmeralda',
}

export function etiquetaCortaMuseo(clave: string): string {
  return CORTAS[clave] ?? clave
}

export function nombreMuseo(clave: string): string {
  return nombreDeMuseo(clave)
}

// Imagen a mostrar, o null si no hay o si los derechos no lo permiten.
export type ImagenFicha = {
  src: string
  width: number
  height: number
  alt: string
  miniatura: string
  vistaPrevia?: string | null
  // Imagen original para el acercamiento.
  original?: { src: string; width: number; height: number }
}

// Imágenes de la ficha: la principal y las demás en orden. Una privada no llega aquí porque
// la regla de acceso de Media no la entrega al público.
export function imagenesFicha(
  obra: Pick<Obra, 'titulo' | 'autor' | 'derechos' | 'imagen' | 'galeria'>,
): ImagenFicha[] {
  if (!muestraImagen(obra.derechos)) return []
  return [obra.imagen, ...(obra.galeria ?? [])].flatMap((m) => {
    if (!m || typeof m !== 'object' || !m.url) return []
    const ficha = imagenDe({ ...obra, imagen: m }, 'ficha')
    if (!ficha) return []
    const z = m.sizes?.zoom
    return [
      {
        ...ficha,
        miniatura: m.sizes?.miniatura?.url ?? m.url,
        original:
          z?.url && z.width && z.height
            ? { src: z.url, width: z.width, height: z.height }
            : m.width && m.height
              ? { src: m.url, width: m.width, height: m.height }
              : undefined,
      },
    ]
  })
}

export function imagenDe(
  obra: Pick<Obra, 'titulo' | 'autor' | 'derechos' | 'imagen'>,
  tamano: 'miniatura' | 'ficha',
): {
  src: string
  width: number
  height: number
  alt: string
  vistaPrevia?: string | null
} | null {
  if (!muestraImagen(obra.derechos)) return null
  const media = obra.imagen as Media | null | undefined
  if (!media || typeof media !== 'object' || !media.url) return null
  const t = media.sizes?.[tamano]
  const src = t?.url ?? media.url
  const width = t?.width ?? media.width ?? 800
  const height = t?.height ?? media.height ?? 600
  return {
    src,
    width,
    height,
    alt: media.alt || `${obra.titulo}, ${obra.autor}`,
    vistaPrevia: media.vistaPrevia,
  }
}

// INBAL-343: antes salían las primeras 40 del acervo en orden alfabético, iguales para
// cualquier ficha. Ahora una consulta corta por criterio (mismo autor, fondo, técnica,
// periodo y, de relleno, acervo), en paralelo y por columnas con índice; se mezclan en
// relacionadas.ts. El autor va por fecha; los demás toman las obras que siguen a esta
// en el catálogo (id mayor), así cada ficha muestra vecinas distintas, y si no alcanzan
// dan la vuelta desde el principio (id menor): la última obra cargada no queda sin ellas.
export type ObraParaRelacionar = Pick<
  Obra,
  'id' | 'titulo' | 'autor' | 'museo' | 'fondo' | 'tecnica' | 'periodo'
> & { imagen?: number | null }

export const relacionadas = unstable_cache(
  async (obra: ObraParaRelacionar): Promise<ObraResumen[]> => {
    const payload = await getPayload({ config })
    const porCriterio = async (c: Criterio): Promise<ObraResumen[]> => {
      const valor = valorRelacionable(obra[c])
      if (!valor) return []
      const and: Where[] = [
        { publicada: { equals: true } },
        { id: { not_equals: obra.id } },
        { [c]: { equals: valor } },
      ]
      // El fondo se repite entre acervos con nombres genéricos: se queda en el mismo acervo.
      if (c === 'fondo') and.push({ museo: { equals: obra.museo } })
      const consultar = (extra: Where[], sort: string[], limit: number) =>
        payload
          .find({
            collection: 'obras',
            where: { and: [...and, ...extra] },
            sort,
            limit,
            pagination: false,
            depth: 1,
            select: SELECT_TARJETA,
            populate: POPULATE_IMAGEN,
            overrideAccess: false,
          })
          .then((r) => r.docs)
      // Con imagen primero; margen para descartar duplicados visuales.
      const limite = TOTAL_RELACIONADAS + 6
      if (c === 'autor') return consultar([], ['-tieneImagen', 'anioInicio', 'id'], limite)
      const orden = ['-tieneImagen', 'id']
      const siguientes = await consultar([{ id: { greater_than: obra.id } }], orden, limite)
      if (siguientes.length >= limite) return siguientes
      // INBAL-343: dar la vuelta solo cuando hace falta (una consulta más, no siempre).
      const desdeElInicio = await consultar(
        [{ id: { less_than: obra.id } }],
        orden,
        limite - siguientes.length,
      )
      return [...siguientes, ...desdeElInicio]
    }
    const listas = await Promise.all(CRITERIOS.map(porCriterio))
    const grupos = Object.fromEntries(CRITERIOS.map((c, i) => [c, listas[i]]))
    return combinarRelacionadas(
      obra,
      grupos as Record<Criterio, (ObraResumen & ObraRelacionable)[]>,
    )
  },
  ['obras-relacionadas-v3'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)
