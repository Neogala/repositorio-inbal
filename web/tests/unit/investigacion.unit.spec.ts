import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ find: vi.fn(), execute: vi.fn() }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({
  getPayload: async () => ({ find: db.find, db: { drizzle: { execute: db.execute } } }),
}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
const reducidas = vi.hoisted(() => ({ miniaturas: vi.fn() }))
vi.mock('@/lib/exportar/miniaturas', () => reducidas)

import { FORM_VACIO, type FormInvestigacion } from '@/lib/filtros-investigacion'
import {
  buscarRegistros,
  indiceAutores,
  loteInvestigacion,
  seleccionInvestigacion,
} from '@/lib/investigacion'

type Consulta = {
  collection: string
  where: { and: unknown[] }
  sort: string[]
  page: number
  limit: number
}

function responder(obras: unknown[] = []) {
  db.find.mockReset().mockImplementation(async ({ collection }: { collection: string }) =>
    collection === 'acervos'
      ? {
          docs: [
            {
              slug: 'munal',
              nombre: 'MUNAL',
              siglas: 'MUNAL',
              semblanza: '',
              claveObras: 'MUNAL',
              zona: 'Centro Histórico',
            },
          ],
        }
      : { docs: obras, totalDocs: obras.length, totalPages: 1 },
  )
}
const consultaObras = () =>
  db.find.mock.calls.map(([c]) => c as Consulta).find((c) => c.collection === 'obras')!
const filtro = () => consultaObras().where.and[1]

const buscarCon = (campos: Partial<FormInvestigacion>, orden = { k: 'titulo', dir: 1 } as const) =>
  buscarRegistros({ ...FORM_VACIO, ...campos }, orden, 1)

describe('buscarRegistros: condiciones', () => {
  beforeEach(() => responder())

  it('sin campos solo pide las publicadas', async () => {
    await buscarCon({})
    expect(consultaObras().where).toEqual({ and: [{ publicada: { equals: true } }] })
  })

  it('el texto libre se normaliza; autor, técnica y demás se comparan como vienen', async () => {
    await buscarCon({
      q: 'Río Ñuñoa',
      autor: 'Tamayo',
      tecnica: 'Óleo',
      museo: 'MAM',
      disciplina: 'Pintura',
      periodo: 'Siglo XIX',
    })
    expect(filtro()).toEqual({
      and: [
        { busqueda: { like: 'rio nunoa' } },
        { autor: { like: 'Tamayo' } },
        { tecnica: { equals: 'Óleo' } },
        { museo: { equals: 'MAM' } },
        { disciplina: { equals: 'Pintura' } },
        { periodo: { equals: 'Siglo XIX' } },
      ],
    })
  })

  it('con OR basta con que se cumpla una condición', async () => {
    await buscarCon({ autor: 'Tamayo', tecnica: 'Óleo', op: 'OR' })
    expect(filtro()).toEqual({
      or: [{ autor: { like: 'Tamayo' } }, { tecnica: { equals: 'Óleo' } }],
    })
  })

  it('el rango de años ignora lo que no es número y acepta el 0', async () => {
    await buscarCon({ min: '1900', max: 'abc' })
    expect(filtro()).toEqual({ and: [{ anioInicio: { greater_than_equal: 1900 } }] })
    responder()
    await buscarCon({ min: '0', max: '1950' })
    expect(filtro()).toEqual({
      and: [{ anioInicio: { greater_than_equal: 0 } }, { anioInicio: { less_than_equal: 1950 } }],
    })
  })

  it('el No. SIGROPAM busca exacto y descarta lo que no es número', async () => {
    await buscarCon({ sigropam: '13061' })
    expect(filtro()).toEqual({ and: [{ sigropam: { equals: '13061' } }] })
    responder()
    await buscarCon({ sigropam: 'MAM-13061' })
    expect(filtro()).toEqual({ and: [{ sigropam: { equals: '13061' } }] })
    responder()
    await buscarCon({ sigropam: 'sin-numero' })
    expect(consultaObras().where.and).toHaveLength(1)
  })

  it('una obra sin No. SIGROPAM se busca por su No. de Pago en Especie (INBAL-330)', async () => {
    await buscarCon({ sigropam: 'pe-00125' })
    expect(filtro()).toEqual({ and: [{ clavePublica: { equals: 'PE-00125' } }] })
  })

  it('ordena por la columna pedida con el id de desempate; ubicación ordena por museo', async () => {
    await buscarRegistros(FORM_VACIO, { k: 'anio', dir: -1 }, 4, 10)
    expect(consultaObras()).toMatchObject({ sort: ['-anioInicio', 'id'], page: 4, limit: 10 })
    responder()
    await buscarRegistros(FORM_VACIO, { k: 'ubicacion', dir: 1 }, 1)
    expect(consultaObras()).toMatchObject({ sort: ['museo', 'id'], limit: 50 })
  })
})

describe('buscarRegistros: filas', () => {
  it('arma cada fila con el nombre del museo y la zona de su acervo', async () => {
    responder([
      {
        sigropam: '1',
        titulo: 'Valle',
        autor: 'Velasco',
        anioInicio: 1875,
        fechaTexto: '1875',
        periodo: 'Siglo XIX',
        disciplina: 'Pintura',
        tecnica: 'Óleo',
        museo: 'MUNAL',
      },
      { sigropam: '2', titulo: 'Sin datos', autor: 'Anónimo', museo: 'MNSC' },
    ])
    const r = await buscarCon({})
    expect(r.total).toBe(2)
    expect(r.paginas).toBe(1)
    expect(r.registros[0]).toEqual({
      sigropam: '1',
      clave: '1',
      titulo: 'Valle',
      autor: 'Velasco',
      anio: 1875,
      fechaTexto: '1875',
      periodo: 'Siglo XIX',
      disciplina: 'Pintura',
      tecnica: 'Óleo',
      museo: 'MUNAL',
      museoNombre: 'Museo Nacional de Arte',
      ubicacion: 'Centro Histórico',
    })
    expect(r.registros[1]).toMatchObject({
      anio: null,
      fechaTexto: 'S/F',
      periodo: '',
      museo: 'San Carlos',
      ubicacion: '',
    })
  })
})

describe('indiceAutores', () => {
  beforeEach(() => {
    db.execute
      .mockReset()
      .mockResolvedValueOnce({
        rows: [
          { campo: 'autor', valor: 'Siqueiros, David Alfaro', total: 1 },
          { campo: 'autor', valor: 'Rivera, Diego', total: 1 },
          { campo: 'autor', valor: 'Izquierdo, María', total: 1 },
          { campo: 'autor', valor: 'Autor sin identificar', total: 9 },
          { campo: 'autor', valor: 'Ruelas, Julio', total: 1 },
          { campo: 'autor', valor: 'Rivera Cruz, Ana', total: 1 },
          { campo: 'autor', valor: 'Rufino Tamayo', total: 1 },
          { campo: 'autor', valor: 'Rivas, Zoe', total: 1 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ anio_min: null, anio_max: null, total: 0, con_imagen: 0 }],
      })
      .mockResolvedValueOnce({ rows: [] })
  })

  it('lista las letras con autores y los de la letra elegida, por apellido', async () => {
    const r = await indiceAutores('R')
    expect([...r.letras].sort()).toEqual(['?', 'I', 'R', 'S'])
    // "Rufino Tamayo" no trae coma: se ordena por su denominación completa, sin adivinar.
    expect(r.autores).toEqual([
      'Rivas, Zoe',
      'Rivera, Diego',
      'Rivera Cruz, Ana',
      'Ruelas, Julio',
      'Rufino Tamayo',
    ])
  })

  it('sin letra no manda autores', async () => {
    expect((await indiceAutores(null)).autores).toEqual([])
  })
})

// Exportación a Excel de la búsqueda (INBAL-328).
describe('lotes de la exportación', () => {
  const imagen = {
    id: 9,
    url: '/api/media/file/a.jpg',
    sizes: { miniatura: { filename: 'a-480.webp', url: '/x' } },
  }
  const obra = (sigropam: string, extra = {}) => ({
    sigropam,
    titulo: `Obra ${sigropam}`,
    autor: 'Rivera, Diego',
    anioInicio: null,
    fechaTexto: 'ca. 1930',
    museo: 'MUNAL',
    ...extra,
  })

  beforeEach(() => {
    responder([
      obra('1', { imagen, derechos: 'autorizada' }),
      obra('2', { imagen, derechos: 'restringida' }),
      // Privada: sin sesión llega solo el id.
      obra('3', { imagen: 9 }),
    ])
    reducidas.miniaturas
      .mockReset()
      .mockImplementation(async (medias: unknown[], o: { alFallar: (i: number) => void }) => {
        o.alFallar(0)
        return medias.map((m) => (m ? { estado: 'fallo' } : { estado: 'sin' }))
      })
  })

  it('una página de la búsqueda con sus filtros, orden y solo lo publicado', async () => {
    const lote = await loteInvestigacion(
      { ...FORM_VACIO, q: 'paisaje' },
      { k: 'anio', dir: -1 },
      2,
      100,
      false,
      'https://sitio.example',
    )
    const c = consultaObras() as Consulta & { depth: number }
    expect(c).toMatchObject({ page: 3, limit: 100, sort: ['-anioInicio', 'id'], depth: 0 })
    expect(c.where.and[0]).toEqual({ publicada: { equals: true } })
    expect(lote.miniaturas).toBeUndefined()
    expect(lote.obras[0]).toMatchObject({
      titulo: 'Obra 1',
      fecha: 'ca. 1930',
      ubicacion: 'Centro Histórico',
      sigropam: '1',
      enlace: 'https://sitio.example/obras/1',
    })
  })

  it('con miniaturas solo pide la imagen que muestra la ficha pública', async () => {
    const lote = await loteInvestigacion(
      FORM_VACIO,
      { k: 'titulo', dir: 1 },
      0,
      100,
      true,
      'https://s.example',
    )
    expect((consultaObras() as Consulta & { depth: number }).depth).toBe(1)
    expect(reducidas.miniaturas.mock.calls[0][0]).toEqual([imagen, null, null])
    expect(lote.miniaturas!.map((m) => m.estado)).toEqual(['fallo', 'sin', 'sin'])
    expect(lote.incidencias).toEqual([
      expect.objectContaining({
        sigropam: '1',
        motivo: expect.stringMatching(/^Imagen no disponible/),
      }),
    ])
  })

  it('la selección sale en el orden en que se marcó, solo publicadas', async () => {
    const lote = await seleccionInvestigacion(['3', '9', '1'], false, 'https://s.example')
    expect(consultaObras().where).toEqual({
      and: [{ publicada: { equals: true } }, { clavePublica: { in: ['3', '9', '1'] } }],
    })
    expect(lote.obras.map((o) => o.sigropam)).toEqual(['3', '1'])
    db.find.mockClear()
    expect(await seleccionInvestigacion([], true, 'https://s.example')).toEqual({ obras: [] })
    expect(db.find).not.toHaveBeenCalled()
  })
})
