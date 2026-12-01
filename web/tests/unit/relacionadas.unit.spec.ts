import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ find: vi.fn() }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find: db.find }) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))

import { relacionadas } from '@/lib/obras'
import {
  combinarRelacionadas,
  idImagen,
  TOTAL_RELACIONADAS,
  valorRelacionable,
} from '@/lib/relacionadas'

type O = { id: number; titulo: string; autor: string; imagen?: number | { id: number } | null }
const obra = (id: number, autor = 'Otro', titulo = `Obra ${id}`, imagen?: number): O => ({
  id,
  titulo,
  autor,
  imagen,
})
const actual = obra(1, 'García Bustos, Arturo', 'Frida Kahlo pintando', 500)
const serie = (desde: number, n: number, autor = 'Otro') =>
  Array.from({ length: n }, (_, i) => obra(desde + i, autor))

describe('valorRelacionable (INBAL-343)', () => {
  it('descarta vacíos y marcadores que no relacionan nada', () => {
    for (const v of [
      '',
      '  ',
      null,
      undefined,
      'Sin autor',
      'Autor no identificado',
      'Anónimo',
      'Sin fondo',
      'Sin fecha',
      'S/T',
    ])
      expect(valorRelacionable(v)).toBeNull()
  })
  it('conserva los valores reales, aunque empiecen como un marcador', () => {
    expect(valorRelacionable(' García Bustos, Arturo ')).toBe('García Bustos, Arturo')
    expect(valorRelacionable('Sinclair, Alfredo')).toBe('Sinclair, Alfredo')
    expect(valorRelacionable('Fondo Carlos Pellicer')).toBe('Fondo Carlos Pellicer')
  })
})

describe('combinarRelacionadas (INBAL-343)', () => {
  it('el mismo autor encabeza y deja lugar a fondo, técnica y periodo', () => {
    const r = combinarRelacionadas(actual, {
      autor: serie(10, 12, 'García Bustos, Arturo'),
      fondo: serie(100, 5),
      tecnica: serie(200, 5),
      periodo: serie(300, 5),
      museo: serie(400, 5),
    })
    expect(r).toHaveLength(TOTAL_RELACIONADAS)
    expect(r.slice(0, 6).every((o) => o.autor === 'García Bustos, Arturo')).toBe(true)
    expect(r.slice(6).map((o) => o.id)).toEqual([100, 101, 102, 103])
  })

  it('si faltan los demás criterios rellena con más del mismo autor', () => {
    const r = combinarRelacionadas(actual, { autor: serie(10, 12, 'A') })
    expect(r.map((o) => o.id)).toEqual(serie(10, 10).map((o) => o.id))
  })

  it('sin autor relacionable sigue con fondo, técnica, periodo y acervo en ese orden', () => {
    const r = combinarRelacionadas(actual, {
      fondo: serie(100, 2),
      tecnica: serie(200, 2),
      periodo: serie(300, 2),
      museo: serie(400, 8),
    })
    expect(r.map((o) => o.id)).toEqual([100, 101, 200, 201, 300, 301, 400, 401, 402, 403])
  })

  it('nunca repite la obra actual ni una obra que sale en dos criterios', () => {
    const r = combinarRelacionadas(actual, {
      autor: [obra(1, 'García Bustos, Arturo', 'Otra'), obra(10, 'A')],
      tecnica: [obra(10, 'A'), obra(20)],
    })
    expect(r.map((o) => o.id)).toEqual([10, 20])
  })

  it('quita duplicados visuales: misma imagen o mismo título del mismo autor', () => {
    const r = combinarRelacionadas(actual, {
      autor: [
        // Otro tiraje de la obra actual: mismo título y autor, sin acentos ni mayúsculas.
        obra(2, 'Garcia Bustos, Arturo', 'FRIDA KAHLO PINTANDO'),
        // Otra obra con la imagen de la actual.
        obra(3, 'García Bustos, Arturo', 'Retrato', 500),
        obra(4, 'García Bustos, Arturo', 'Ofrenda', 7),
        obra(5, 'García Bustos, Arturo', 'Ofrenda'),
        obra(6, 'García Bustos, Arturo', 'Paisaje', 7),
        obra(8, 'García Bustos, Arturo', 'Mercado'),
      ],
    })
    expect(r.map((o) => o.id)).toEqual([4, 8])
  })

  it('idImagen lee el id del objeto poblado o el número', () => {
    expect(idImagen({ imagen: { id: 9 } })).toBe(9)
    expect(idImagen({ imagen: 9 })).toBe(9)
    expect(idImagen({ imagen: null })).toBeNull()
  })
})

describe('relacionadas (consulta, INBAL-343)', () => {
  beforeEach(() => {
    db.find.mockReset().mockResolvedValue({ docs: [] })
  })

  const ficha = {
    id: 52852,
    titulo: 'Frida Kahlo pintando en la soledad de su estudio II',
    autor: 'García Bustos, Arturo',
    museo: 'MUNAE',
    fondo: 'Sin fondo',
    tecnica: 'Aguafuerte y aguatinta',
    periodo: null,
    imagen: null,
  }

  it('una consulta por criterio con valor, solo publicadas y sin la obra actual', async () => {
    // Cada criterio llena su cupo con las siguientes: no hace falta dar la vuelta.
    db.find.mockResolvedValue({ docs: serie(900, TOTAL_RELACIONADAS + 6) })
    await relacionadas(ficha)
    const consultas = db.find.mock.calls.map((c) => c[0])
    // Sin fondo ni periodo: autor, técnica y acervo.
    expect(consultas).toHaveLength(3)
    for (const c of consultas) {
      expect(c).toMatchObject({ overrideAccess: false, pagination: false })
      expect(c.where.and).toEqual(
        expect.arrayContaining([{ publicada: { equals: true } }, { id: { not_equals: 52852 } }]),
      )
    }
    const [autor, tecnica, museo] = consultas
    expect(autor.where.and).toContainEqual({ autor: { equals: 'García Bustos, Arturo' } })
    expect(autor.sort).toEqual(['-tieneImagen', 'anioInicio', 'id'])
    expect(tecnica.where.and).toContainEqual({ tecnica: { equals: 'Aguafuerte y aguatinta' } })
    // Fuera del autor se toman las que siguen en el catálogo: cada ficha ve vecinas distintas.
    expect(tecnica.where.and).toContainEqual({ id: { greater_than: 52852 } })
    expect(museo.where.and).toContainEqual({ museo: { equals: 'MUNAE' } })
  })

  it('la última obra del acervo da la vuelta desde el principio del catálogo', async () => {
    // Autor anónimo y nada con id mayor: antes el carrusel quedaba vacío.
    db.find.mockImplementation(async ({ where, limit }) => {
      const menor = where.and.some((w: { id?: object }) => w.id && 'less_than' in w.id)
      return { docs: menor ? serie(10, limit) : [] }
    })
    const r = await relacionadas({ ...ficha, autor: 'Anónimo', tecnica: null })
    const consultas = db.find.mock.calls.map((c) => c[0])
    // Solo el acervo: las siguientes (id mayor) y luego las anteriores (id menor).
    expect(consultas.map((c) => c.where.and.at(-1))).toEqual([
      { id: { greater_than: 52852 } },
      { id: { less_than: 52852 } },
    ])
    expect(consultas[1].limit).toBe(TOTAL_RELACIONADAS + 6)
    expect(r.map((o) => o.id)).toEqual(serie(10, TOTAL_RELACIONADAS).map((o) => o.id))
  })

  it('si las siguientes no alcanzan, completa con las anteriores sin repetir', async () => {
    db.find.mockImplementation(async ({ where, limit }) => {
      const menor = where.and.some((w: { id?: object }) => w.id && 'less_than' in w.id)
      // Arriba solo hay 3; abajo, una que repite título y autor de la primera de arriba.
      return {
        docs: menor ? [obra(5, 'Otro', 'Obra 60000'), ...serie(20, limit - 1)] : serie(60000, 3),
      }
    })
    const r = await relacionadas({ ...ficha, autor: null, tecnica: null })
    const consultas = db.find.mock.calls.map((c) => c[0])
    expect(consultas[1].limit).toBe(TOTAL_RELACIONADAS + 6 - 3)
    const ids = r.map((o) => o.id)
    // Primero las que siguen a la obra, luego desde el principio; sin la actual ni el duplicado.
    expect(ids.slice(0, 3)).toEqual([60000, 60001, 60002])
    expect(ids).not.toContain(5)
    expect(ids).not.toContain(52852)
    expect(new Set(ids).size).toBe(ids.length)
    expect(r).toHaveLength(TOTAL_RELACIONADAS)
  })

  it('el fondo se busca dentro del mismo acervo', async () => {
    await relacionadas({ ...ficha, fondo: 'Fondo Carlos Pellicer' })
    const fondo = db.find.mock.calls
      .map((c) => c[0])
      .find((c) => c.where.and.some((w: object) => 'fondo' in w))
    expect(fondo.where.and).toContainEqual({ museo: { equals: 'MUNAE' } })
  })

  it('arma el carrusel con el mismo autor primero', async () => {
    db.find.mockImplementation(async ({ where }) => {
      const autor = where.and.some((w: object) => 'autor' in w)
      return { docs: autor ? serie(10, 3, 'García Bustos, Arturo') : serie(900, 9) }
    })
    const r = await relacionadas(ficha)
    expect(r.slice(0, 3).every((o) => o.autor === 'García Bustos, Arturo')).toBe(true)
    expect(r).toHaveLength(TOTAL_RELACIONADAS)
  })
})
