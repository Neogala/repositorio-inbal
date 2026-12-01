import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ find: vi.fn(), execute: vi.fn(), count: vi.fn() }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({
  getPayload: async () => ({
    find: db.find,
    count: db.count,
    db: { drizzle: { execute: db.execute } },
  }),
}))
// Sin Next no hay caché de datos: la función se llama directo.
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))

import { PgDialect } from '@payloadcms/db-postgres/drizzle/pg-core'

import { leerFiltros } from '@/lib/filtros-obras'
import {
  buscar,
  condicionesSql,
  puntosSql,
  sugerencia,
  cifrasDelCatalogo,
  claveConteos,
  conConteos,
  etiquetaCortaMuseo,
  facetas,
  facetasAcervoPara,
  facetasPara,
  imagenDe,
  masFrecuentes,
  monumentosArtisticos,
  nombreMuseo,
  obrasPorId,
  obtener,
  POR_PAGINA,
  SIN_PERIODO,
  ultimaActualizacion,
  valorDeCifra,
  type Opcion,
} from '@/lib/obras'

type Consulta = { where: { and: unknown[] }; sort: string[]; page: number; limit: number }
const ultimaConsulta = () => db.find.mock.calls.at(-1)?.[0] as Consulta

describe('buscar', () => {
  beforeEach(() => {
    db.find.mockReset().mockResolvedValue({ docs: [], totalDocs: 0 })
  })

  it('sin filtros pide solo obras publicadas, por artista y con el id de desempate', async () => {
    await buscar(leerFiltros({}))
    const c = ultimaConsulta()
    expect(c.where).toEqual({ and: [{ publicada: { equals: true } }] })
    expect(c.sort).toEqual(['-tieneImagen', 'autor', 'id'])
    expect(c).toMatchObject({ page: 1, limit: POR_PAGINA, overrideAccess: false })
  })

  it('el texto busca sin acentos en el índice o el número exacto de inventario', async () => {
    await buscar(leerFiltros({ q: 'Velázquez', orden: 'artista' }))
    expect(ultimaConsulta().where.and[1]).toEqual({
      or: [{ busqueda: { like: 'velazquez' } }, { clavePublica: { equals: 'VELÁZQUEZ' } }],
    })
  })

  it('el número exacto también encuentra una obra sin No. SIGROPAM por su PE (INBAL-330)', async () => {
    await buscar(leerFiltros({ q: ' pe-00125 ', orden: 'artista' }))
    expect(ultimaConsulta().where.and[1]).toEqual({
      or: [{ busqueda: { like: 'pe-00125' } }, { clavePublica: { equals: 'PE-00125' } }],
    })
  })

  it('cada lista se vuelve un "in" y el rango de años se cruza con el de la obra', async () => {
    // Catálogo de periodos (INBAL-356): "Arte Moderno" ya no está en él.
    db.execute.mockReset().mockResolvedValue({ rows: [{ id: 7, nombre: 'Siglo XIX' }] })
    await buscar(
      leerFiltros({
        periodo: ['Siglo XIX', 'Arte Moderno'],
        disciplina: 'Pintura',
        museo: 'MUNAL',
        artista: 'Velasco',
        tecnica: 'Óleo',
        desde: '1850',
        hasta: '1900',
        imagen: '1',
      }),
    )
    expect(ultimaConsulta().where.and.slice(1)).toEqual([
      // El periodo filtra por su término del catálogo, no por el texto copiado.
      { periodoCat: { in: [7] } },
      { disciplina: { in: ['Pintura'] } },
      { museo: { in: ['MUNAL'] } },
      { autor: { in: ['Velasco'] } },
      { tecnica: { in: ['Óleo'] } },
      // Una obra de 1840-1860 entra en "desde 1850": se compara contra su año final.
      { anioFin: { greater_than_equal: 1850 } },
      { anioInicio: { less_than_equal: 1900 } },
      { imagen: { exists: true } },
      { derechos: { in: ['libre', 'autorizada'] } },
    ])
  })

  it('un periodo que no está en el catálogo no encuentra obras', async () => {
    db.execute.mockReset().mockResolvedValue({ rows: [{ id: 7, nombre: 'Siglo XIX' }] })
    await buscar(leerFiltros({ periodo: 'Arte Moderno' }))
    expect(ultimaConsulta().where.and[1]).toEqual({ periodoCat: { in: [0] } })
  })

  it('"Sin período" busca las obras sin término, sola o junto con otros', async () => {
    db.execute.mockReset().mockResolvedValue({ rows: [{ id: 7, nombre: 'Siglo XIX' }] })
    await buscar(leerFiltros({ periodo: SIN_PERIODO }))
    expect(ultimaConsulta().where.and[1]).toEqual({ periodoCat: { exists: false } })
    await buscar(leerFiltros({ periodo: ['Siglo XIX', SIN_PERIODO] }))
    expect(ultimaConsulta().where.and[1]).toEqual({
      or: [{ periodoCat: { in: [7] } }, { periodoCat: { exists: false } }],
    })
  })

  it('traduce cada orden de la URL al campo de Payload', async () => {
    const esperados = {
      artista: 'autor',
      'anio-asc': 'anioInicio',
      'anio-desc': '-anioInicio',
      recientes: '-createdAt',
    }
    for (const [orden, campo] of Object.entries(esperados)) {
      await buscar(leerFiltros({ orden, pagina: '3' }))
      expect(ultimaConsulta().sort).toEqual(['-tieneImagen', campo, 'id'])
      expect(ultimaConsulta().page).toBe(3)
    }
  })
})

// SQL de drizzle a texto, para revisar la consulta de relevancia.
const dialecto = new PgDialect()
const comoTexto = (q: Parameters<PgDialect['sqlToQuery']>[0]) => dialecto.sqlToQuery(q)

// INBAL-339: con búsqueda el orden por omisión es Relevancia.
describe('buscar por relevancia', () => {
  beforeEach(() => {
    db.find.mockReset()
    db.execute.mockReset()
  })

  it('ordena por los ids de la consulta y vuelve a filtrar con el acceso de Obras', async () => {
    db.execute
      .mockResolvedValueOnce({ rows: [{ id: 30 }, { id: 10 }, { id: 20 }] })
      .mockResolvedValueOnce({ rows: [{ total: 25 }] })
    db.find.mockResolvedValueOnce({ docs: [{ id: 10 }, { id: 20 }, { id: 30 }] })
    const r = await buscar(leerFiltros({ q: 'orozco', pagina: '2' }))
    expect(r.docs.map((o) => o.id)).toEqual([30, 10, 20])
    expect(r).toMatchObject({ totalDocs: 25, totalPages: 3, page: 2 })
    const c = ultimaConsulta() as Consulta & { overrideAccess: boolean }
    expect(c.where.and).toContainEqual({ publicada: { equals: true } })
    expect(c.where.and).toContainEqual({ id: { in: [30, 10, 20] } })
    expect(c.overrideAccess).toBe(false)
    const { sql, params } = comoTexto(db.execute.mock.calls[0][0])
    expect(sql).toMatch(/ORDER BY .+ DESC, tiene_imagen DESC NULLS LAST, autor ASC NULLS LAST, id/)
    expect(params).toEqual(expect.arrayContaining([POR_PAGINA, POR_PAGINA]))
  })

  it('sin resultados no pide tarjetas', async () => {
    db.execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: 0 }] })
    const r = await buscar(leerFiltros({ q: 'nada' }))
    expect(r).toEqual({ docs: [], totalDocs: 0, totalPages: 0, page: 1 })
    expect(db.find).not.toHaveBeenCalled()
  })

  it('con otro orden elegido usa el de Payload', async () => {
    db.find.mockResolvedValueOnce({ docs: [], totalDocs: 0 })
    await buscar(leerFiltros({ q: 'orozco', orden: 'anio-desc' }))
    expect(db.execute).not.toHaveBeenCalled()
    expect(ultimaConsulta().sort).toEqual(['-tieneImagen', '-anioInicio', 'id'])
  })

  it('el autor pesa el doble que el título y se compara sin acentos', () => {
    const { sql, params } = comoTexto(puntosSql('Orózco'))
    expect(sql).toContain('translate(lower(coalesce(autor')
    expect(sql).toContain('translate(lower(coalesce(titulo')
    expect(params).toContain('orozco')
    expect(sql).toMatch(/position\(\$1 in translate\(lower\(coalesce\(autor, ''\)\).+THEN 2/)
    expect(sql).toMatch(/position\(\$4 in translate\(lower\(coalesce\(titulo, ''\)\).+THEN 1/)
  })

  it('si la búsqueda nombra un acervo, sus obras suman como el autor (INBAL-337)', () => {
    const { sql, params } = comoTexto(puntosSql('Museo Nacional de Arte'))
    expect(sql).toMatch(/CASE WHEN museo IN \(\$\d+\) THEN 8 ELSE 0 END/)
    expect(params).toContain('MUNAL')
    expect(comoTexto(puntosSql('orozco')).sql).not.toContain('museo')
  })

  it('los filtros en SQL son los mismos de construirWhere', () => {
    const condiciones = condicionesSql(
      leerFiltros({ q: '100%', museo: 'MUNAL', desde: '1850', imagen: '1' }),
    )
    const textos = condiciones.map((c) => comoTexto(c))
    // Una sola versión para relevancia y conteos (INBAL-340), sobre `obras o`.
    expect(textos.map((t) => t.sql)).toEqual([
      'o.publicada',
      'o.deleted_at IS NULL',
      '((o.busqueda ILIKE $1) OR o.clave_publica = $2)',
      'o."museo" IN ($1)',
      'o.anio_fin >= $1',
      'o.imagen_id IS NOT NULL',
      "o.derechos IN ('libre', 'autorizada')",
    ])
    // El % de lo que se escribe no es comodín.
    expect(textos[2].params).toEqual(['%100\\%%', '100%'])
  })

  it('el periodo filtra por el término del catálogo, con "Sin período" (INBAL-356)', () => {
    const [, , periodo] = condicionesSql(leerFiltros({ periodo: ['Siglo XIX', SIN_PERIODO] })).map(
      (c) => comoTexto(c),
    )
    expect(periodo.sql).toBe(
      '(o.periodo_cat_id IN (SELECT id FROM periodos WHERE nombre IN ($1, $2)) OR o.periodo_cat_id IS NULL)',
    )
    // Para su propia faceta no se aplica.
    expect(condicionesSql(leerFiltros({ periodo: 'Siglo XIX' }), 'periodo')).toHaveLength(2)
  })
})

// INBAL-338: "¿Quisiste decir…?"
describe('sugerencia', () => {
  beforeEach(() => {
    db.execute.mockReset().mockResolvedValue({ rows: [] })
    db.count.mockReset()
    db.execute
      .mockResolvedValueOnce({
        rows: [
          { campo: 'autor', valor: 'Orozco, José Clemente', total: 900 },
          { campo: 'autor', valor: 'Orosio, Juan', total: 1 },
          { campo: 'museo', valor: 'MUNAL', total: 8000 },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ total: 9000, con_imagen: 0 }] })
      .mockResolvedValueOnce({ rows: [] })
  })

  it('corrige al apellido con más obras si la búsqueda corregida encuentra algo', async () => {
    db.count.mockResolvedValueOnce({ totalDocs: 900 })
    expect(await sugerencia(leerFiltros({ q: 'orosco' }))).toBe('Orozco')
    expect(db.count.mock.calls[0][0].where.and[1]).toEqual({
      or: [{ busqueda: { like: 'orozco' } }, { clavePublica: { equals: 'OROZCO' } }],
    })
  })

  it('no sugiere si la corrección tampoco encuentra obras con esos filtros', async () => {
    db.count.mockResolvedValueOnce({ totalDocs: 0 })
    expect(await sugerencia(leerFiltros({ q: 'orosco', museo: 'MAM' }))).toBeNull()
  })

  it('sin búsqueda no sugiere nada', async () => {
    expect(await sugerencia(leerFiltros({}))).toBeNull()
    expect(db.count).not.toHaveBeenCalled()
  })
})

describe('obtener', () => {
  it('solo devuelve la obra si está publicada, o null', async () => {
    db.find.mockReset().mockResolvedValueOnce({ docs: [{ sigropam: '1' }] })
    expect(await obtener('1')).toEqual({ sigropam: '1' })
    expect(ultimaConsulta().where).toEqual({
      and: [{ clavePublica: { equals: '1' } }, { publicada: { equals: true } }],
    })
    db.find.mockResolvedValueOnce({ docs: [] })
    expect(await obtener('2')).toBeNull()
  })

  it('acepta la clave PE-XXXXX de una obra sin No. SIGROPAM y no consulta otra cosa (INBAL-330)', async () => {
    db.find.mockReset().mockResolvedValueOnce({ docs: [{ clavePublica: 'PE-00125' }] })
    expect(await obtener('pe-00125')).toEqual({ clavePublica: 'PE-00125' })
    expect(ultimaConsulta().where.and[0]).toEqual({ clavePublica: { equals: 'PE-00125' } })
    db.find.mockClear()
    expect(await obtener('PE-12')).toBeNull()
    expect(await obtener('abc')).toBeNull()
    expect(db.find).not.toHaveBeenCalled()
  })
})

describe('facetas', () => {
  it('ordena periodos y museos como el catálogo y el resto alfabéticamente', async () => {
    db.execute
      .mockReset()
      .mockResolvedValueOnce({
        rows: [
          { campo: 'periodo', valor: 'Arte Moderno', total: 4 },
          { campo: 'periodo', valor: 'Siglo XIX', total: 2 },
          { campo: 'periodo', valor: 'Arte Colonial', total: 1 },
          { campo: 'disciplina', valor: 'Pintura', total: 5 },
          { campo: 'disciplina', valor: 'Dibujo', total: 1 },
          { campo: 'museo', valor: 'MNSC', total: 1 },
          { campo: 'museo', valor: 'MUNAL', total: 5 },
          { campo: 'autor', valor: 'Ángel Zárraga', total: 1 },
          { campo: 'autor', valor: 'Rufino Tamayo', total: 3 },
          { campo: 'autor', valor: 'Diego Rivera', total: 2 },
          { campo: 'tecnica', valor: 'Óleo', total: 6 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ anio_min: 1810, anio_max: 1990, total: 6, con_imagen: 4 }],
      })
      .mockResolvedValueOnce({
        rows: [{ nombre: 'Siglo XIX' }, { nombre: 'Siglo XX' }, { nombre: 'Arte Moderno' }],
      })

    const f = await facetas()
    expect(db.execute).toHaveBeenCalledTimes(3)
    // Periodos en el orden del catálogo; los que aún no están en él, al final.
    expect(f.periodos.map((o) => o.valor)).toEqual(['Siglo XIX', 'Arte Moderno', 'Arte Colonial'])
    expect(f.disciplinas.map((o) => o.valor)).toEqual(['Dibujo', 'Pintura'])
    // Museos en el orden de MUSEOS y con su nombre corto.
    expect(f.museos).toEqual([
      { valor: 'MUNAL', etiqueta: 'MUNAL', total: 5 },
      { valor: 'MNSC', etiqueta: 'San Carlos', total: 1 },
    ])
    // Orden alfabético en español: la Á va con la A.
    expect(f.artistas.map((o) => o.valor)).toEqual([
      'Ángel Zárraga',
      'Diego Rivera',
      'Rufino Tamayo',
    ])
    expect(f.tecnicas).toEqual([{ valor: 'Óleo', etiqueta: 'Óleo', total: 6 }])
    expect(f).toMatchObject({ anioMin: 1810, anioMax: 1990, total: 6, conImagen: 4 })
  })

  it('cuenta el periodo por su término del catálogo, no por el texto (INBAL-356)', async () => {
    db.execute.mockReset().mockResolvedValue({ rows: [{ total: 0 }] })
    await facetas()
    const consulta = comoTexto(db.execute.mock.calls[0][0])
    expect(consulta.sql).toContain('JOIN periodos p ON p.id = o.periodo_cat_id')
    expect(consulta.sql).not.toMatch(/"periodo"::text/)
  })
})

describe('facetasPara (INBAL-340)', () => {
  const catalogo = () =>
    db.execute
      .mockReset()
      .mockResolvedValueOnce({
        rows: [
          { campo: 'periodo', valor: 'Siglo XIX', total: 40 },
          { campo: 'periodo', valor: 'Siglo XX', total: 60 },
          { campo: 'museo', valor: 'MUNAL', total: 70 },
          { campo: 'museo', valor: 'MAM', total: 30 },
          { campo: 'autor', valor: 'Velasco', total: 9 },
          { campo: 'disciplina', valor: 'Pintura', total: 100 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ anio_min: 1800, anio_max: 2000, total: 100, con_imagen: 50 }],
      })
      .mockResolvedValueOnce({
        rows: [
          { id: 1, nombre: 'Siglo XIX' },
          { id: 2, nombre: 'Siglo XX' },
        ],
      })

  it('sin filtros son las del catálogo y no hace otra consulta', async () => {
    catalogo()
    const f = await facetasPara(leerFiltros({ orden: 'anio-desc', pagina: '3' }))
    expect(db.execute).toHaveBeenCalledTimes(3)
    expect(f.museos.map((m) => m.total)).toEqual([30, 70])
  })

  it('con filtros cada opción trae lo que quedaría y las demás quedan en 0', async () => {
    catalogo().mockResolvedValueOnce({
      rows: [
        { campo: 'periodo', valor: 'Siglo XIX', total: 12 },
        { campo: 'museo', valor: 'MUNAL', total: 20 },
        { campo: 'autor', valor: 'Velasco', total: 9 },
        { campo: 'disciplina', valor: 'Pintura', total: 20 },
      ],
    })
    const f = await facetasPara(leerFiltros({ museo: 'MUNAL', imagen: '1' }))
    expect(db.execute).toHaveBeenCalledTimes(4)
    // Mismas opciones y en el mismo orden; la que se queda sin obras va con 0.
    expect(f.periodos).toEqual([
      { valor: 'Siglo XIX', etiqueta: 'Siglo XIX', total: 12 },
      { valor: 'Siglo XX', etiqueta: 'Siglo XX', total: 0 },
    ])
    expect(f.museos.map((m) => [m.valor, m.total])).toEqual([
      ['MAM', 0],
      ['MUNAL', 20],
    ])
    // Las cifras del catálogo no cambian.
    expect(f).toMatchObject({ total: 100, conImagen: 50 })
  })

  it('cada faceta cuenta con los demás filtros, no con el suyo', async () => {
    catalogo().mockResolvedValueOnce({ rows: [] })
    await facetasPara(
      leerFiltros({ museo: 'MUNAL', periodo: 'Siglo XIX', q: 'paisaje valle', desde: '1850' }),
    )
    const { sql: consulta, params } = comoTexto(db.execute.mock.calls[3][0])
    const partes = consulta.split(' UNION ALL ')
    expect(partes).toHaveLength(5)
    const de = (campo: string) => partes.find((p) => p.includes(`SELECT '${campo}'`))!
    const periodo = de('periodo')
    const museo = de('museo')
    // La de periodo no filtra por periodo pero sí por museo; la de museo, al revés.
    expect(periodo).not.toContain('o.periodo_cat_id IN')
    expect(periodo).toContain('"museo" IN')
    expect(museo).toContain('o.periodo_cat_id IN (SELECT id FROM periodos WHERE nombre IN')
    expect(museo).not.toContain('"museo" IN')
    // Texto como el "like" de Payload (cada palabra) o la clave exacta, y el rango de años.
    expect(consulta).toContain('o.busqueda ILIKE')
    expect(params).toEqual(expect.arrayContaining(['%paisaje%', '%valle%', 'PAISAJE VALLE', 1850]))
  })

  it('la clave de la caché ignora orden, página y el orden de las listas', () => {
    const a = leerFiltros(new URLSearchParams('museo=MAM&museo=MUNAL&orden=recientes&pagina=4'))
    const b = leerFiltros(new URLSearchParams('museo=MUNAL&museo=MAM'))
    expect(claveConteos(a, ['museo', 'autor'])).toBe(claveConteos(b, ['autor', 'museo']))
    expect(claveConteos(a, ['museo'])).not.toBe(
      claveConteos(leerFiltros({ museo: 'MAM' }), ['museo']),
    )
  })

  it('conConteos pone 0 a las opciones que no vienen', () => {
    expect(
      conConteos(
        [
          { valor: 'a', etiqueta: 'A', total: 5 },
          { valor: 'b', etiqueta: 'B', total: 3 },
        ],
        new Map([['a', 2]]),
      ),
    ).toEqual([
      { valor: 'a', etiqueta: 'A', total: 2 },
      { valor: 'b', etiqueta: 'B', total: 0 },
    ])
  })

  it('en un acervo cuenta artistas y disciplinas dentro de ese museo', async () => {
    const base = () =>
      db.execute
        .mockResolvedValueOnce({
          rows: [
            { campo: 'autor', valor: 'Velasco', total: 9 },
            { campo: 'autor', valor: 'Clausell', total: 4 },
            { campo: 'disciplina', valor: 'Pintura', total: 13 },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ anio_min: 1850, anio_max: 1950, total: 13 }] })
    db.execute.mockReset()
    base()
    const sinFiltros = await facetasAcervoPara(['MUNAL'], leerFiltros({}))
    expect(db.execute).toHaveBeenCalledTimes(2)
    expect(sinFiltros.artistas.map((a) => a.total)).toEqual([4, 9])

    base().mockResolvedValueOnce({ rows: [{ campo: 'autor', valor: 'Velasco', total: 3 }] })
    const f = await facetasAcervoPara(['MUNAL'], leerFiltros({ desde: '1900' }))
    expect(f.artistas.map((a) => [a.valor, a.total])).toEqual([
      ['Clausell', 0],
      ['Velasco', 3],
    ])
    expect(f.disciplinas).toEqual([{ valor: 'Pintura', etiqueta: 'Pintura', total: 0 }])
    const { sql: consulta, params } = comoTexto(db.execute.mock.calls.at(-1)![0])
    expect(consulta.split(' UNION ALL ')).toHaveLength(2)
    expect(params).toEqual(expect.arrayContaining(['MUNAL', 1900]))
  })
})

describe('monumentosArtisticos', () => {
  const opcion = (valor: string, total: number) => ({ valor, etiqueta: valor, total })

  it('junta todas las formas de escribir al autor y suma sus obras', () => {
    const r = monumentosArtisticos([
      opcion('Gerardo Murillo Coronado', 1),
      opcion('José Gerardo Francisco Murillo Coronado', 2),
      opcion('Frida Kahlo Calderón', 3),
    ])
    expect(r).toEqual([
      {
        etiqueta: 'Dr. Atl',
        valores: ['Gerardo Murillo Coronado', 'José Gerardo Francisco Murillo Coronado'],
        total: 3,
      },
      { etiqueta: 'Kahlo, Frida', valores: ['Frida Kahlo Calderón'], total: 3 },
    ])
  })

  it('no confunde apellidos ni ofrece monumentos sin obras', () => {
    expect(monumentosArtisticos([opcion('Everardo Rivera', 2), opcion('Atlas Pérez', 1)])).toEqual(
      [],
    )
  })
})

describe('masFrecuentes', () => {
  const op = (valor: string, total: number): Opcion => ({ valor, etiqueta: valor, total })
  const opciones = [op('A', 1), op('B', 9), op('C', 5), op('D', 7)]

  it('se queda con las n de más obras sin perder el orden original', () => {
    expect(masFrecuentes(opciones, [], 2).map((o) => o.valor)).toEqual(['B', 'D'])
  })

  it('agrega las ya elegidas aunque tengan pocas obras', () => {
    expect(masFrecuentes(opciones, ['A'], 2).map((o) => o.valor)).toEqual(['A', 'B', 'D'])
  })

  it('no altera la lista recibida', () => {
    const copia = [...opciones]
    masFrecuentes(opciones, [], 1)
    expect(opciones).toEqual(copia)
  })
})

describe('nombres de museo', () => {
  it('etiqueta corta conocida o la clave tal cual', () => {
    expect(etiquetaCortaMuseo('MCEDRFK')).toBe('Casa Estudio Diego Rivera')
    expect(etiquetaCortaMuseo('MUNAL')).toBe('MUNAL')
  })

  it('nombre completo del catálogo o la clave si no se conoce', () => {
    // INBAL-319: los nombres oficiales, sin siglas entre paréntesis.
    expect(nombreMuseo('MAM')).toBe('Museo de Arte Moderno')
    expect(nombreMuseo('MTAC')).toBe('Museo de Arte Contemporáneo Internacional Rufino Tamayo')
    expect(nombreMuseo('XYZ')).toBe('XYZ')
  })
})

describe('imagenDe', () => {
  const media = {
    url: '/original.jpg',
    width: 3000,
    height: 2000,
    alt: '',
    sizes: { miniatura: { url: '/mini.jpg', width: 300, height: 200 } },
  }
  const obra = { titulo: 'Valle', autor: 'Velasco', derechos: 'libre', imagen: media }

  it('usa el tamaño pedido y, si no existe, el original', () => {
    expect(imagenDe(obra as never, 'miniatura')).toEqual({
      src: '/mini.jpg',
      width: 300,
      height: 200,
      alt: 'Valle, Velasco',
    })
    expect(imagenDe(obra as never, 'ficha')).toMatchObject({ src: '/original.jpg', width: 3000 })
  })

  it('respeta el texto alternativo del CMS y pone medidas por omisión', () => {
    const r = imagenDe({ ...obra, imagen: { url: '/x.jpg', alt: 'Detalle' } } as never, 'ficha')
    expect(r).toEqual({ src: '/x.jpg', width: 800, height: 600, alt: 'Detalle' })
  })

  it('no muestra imagen con derechos restringidos, sin poblar o sin URL', () => {
    expect(imagenDe({ ...obra, derechos: 'restringida' } as never, 'ficha')).toBeNull()
    // INBAL-336: por confirmar o sin dato, igual que restringida.
    expect(imagenDe({ ...obra, derechos: 'por-confirmar' } as never, 'ficha')).toBeNull()
    expect(imagenDe({ ...obra, derechos: null } as never, 'ficha')).toBeNull()
    expect(imagenDe({ ...obra, derechos: 'autorizada' } as never, 'ficha')).not.toBeNull()
    expect(imagenDe({ ...obra, imagen: 4 } as never, 'ficha')).toBeNull()
    expect(imagenDe({ ...obra, imagen: null } as never, 'ficha')).toBeNull()
    expect(imagenDe({ ...obra, imagen: { url: null } } as never, 'ficha')).toBeNull()
  })
})

// INBAL-311: obras elegidas en el panel, en el orden del editor y solo publicadas.
describe('obrasPorId', () => {
  beforeEach(() => db.find.mockReset())

  it('sin ids no consulta', async () => {
    expect(await obrasPorId([])).toEqual([])
    expect(db.find).not.toHaveBeenCalled()
  })

  it('respeta el orden pedido y omite las que no regresan (ocultas)', async () => {
    db.find.mockResolvedValue({ docs: [{ id: 1 }, { id: 3 }] })
    const r = await obrasPorId([3, 2, 1])
    expect(r.map((o) => o.id)).toEqual([3, 1])
    expect(db.find.mock.calls[0][0]).toMatchObject({
      where: { and: [{ id: { in: [3, 2, 1] } }, { publicada: { equals: true } }] },
      overrideAccess: false,
    })
  })
})

// INBAL-282: "Última actualización" sale de la obra publicada más reciente.
describe('ultimaActualizacion', () => {
  beforeEach(() => db.find.mockReset())

  it('devuelve la fecha del último cambio o null sin obras', async () => {
    db.find.mockResolvedValueOnce({ docs: [{ updatedAt: '2026-11-05T10:00:00.000Z' }] })
    expect(await ultimaActualizacion()).toBe('2026-11-05T10:00:00.000Z')
    expect(db.find.mock.calls[0][0]).toMatchObject({ sort: '-updatedAt', limit: 1 })
    db.find.mockResolvedValueOnce({ docs: [] })
    expect(await ultimaActualizacion()).toBeNull()
  })
})

// INBAL-143: cifras de la portada que se calculan del catálogo publicado.
describe('cifras de la portada', () => {
  const calculadas = { obras: 2829, 'con-imagen': 146, acervos: 17, curadurias: 2 }

  it('una cifra manual usa su valor y una automática el del catálogo', () => {
    expect(valorDeCifra({ fuente: 'manual', valor: 70000 }, calculadas)).toBe(70000)
    expect(valorDeCifra({ fuente: 'obras', valor: 0 }, calculadas)).toBe(2829)
    expect(valorDeCifra({ fuente: 'con-imagen', valor: 0 }, calculadas)).toBe(146)
    expect(valorDeCifra({ fuente: 'acervos', valor: 0 }, calculadas)).toBe(17)
    expect(valorDeCifra({ fuente: 'curadurias', valor: 0 }, calculadas)).toBe(2)
    // Una fuente desconocida no inventa un número.
    expect(valorDeCifra({ fuente: 'otra', valor: 5 }, calculadas)).toBe(5)
  })

  it('calcula obras, con imagen y acervos del catálogo, y cuenta curadurías publicadas', async () => {
    db.execute
      .mockReset()
      .mockResolvedValueOnce({
        rows: [
          { campo: 'museo', valor: 'MAM', total: 5 },
          { campo: 'museo', valor: 'MUNAL', total: 3 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ anio_min: 1900, anio_max: 2000, total: 8, con_imagen: 6 }],
      })
      .mockResolvedValueOnce({ rows: [] })
    db.count.mockReset().mockResolvedValue({ totalDocs: 2 })
    expect(await cifrasDelCatalogo()).toEqual({
      obras: 8,
      'con-imagen': 6,
      acervos: 2,
      curadurias: 2,
    })
    expect(db.count).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'curadurias',
        where: { publicada: { equals: true } },
        overrideAccess: false,
      }),
    )
  })
})
