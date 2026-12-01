import { describe, expect, it, vi } from 'vitest'

import { claveDelAcervo } from '@/hooks/clave-acervo'
import {
  ACERVOS_DE_RESPALDO,
  CLAVE_POR_SLUG,
  claveDeAcervo,
  claveNueva,
  opcionesDeAcervos,
  slugsDeClave,
} from '@/lib/claves-acervo'
import { MUSEOS } from '@/lib/museos'

describe('claveDeAcervo', () => {
  it('usa la clave escrita y, si no hay, la del acervo definitivo por su dirección', () => {
    expect(claveDeAcervo({ slug: 'tamayo', claveObras: ' MTAC ' })).toBe('MTAC')
    expect(claveDeAcervo({ slug: 'tamayo', claveObras: null })).toBe('MTAC')
    expect(claveDeAcervo({ slug: 'nuevo', claveObras: 'QAPRUEBA' })).toBe('QAPRUEBA')
    expect(claveDeAcervo({ slug: 'nuevo', claveObras: '' })).toBeNull()
    expect(claveDeAcervo({ claveObras: null })).toBeNull()
    expect(claveDeAcervo(null)).toBeNull()
  })

  it('cubre los 18 acervos definitivos de museos.ts', () => {
    expect(new Set(Object.values(CLAVE_POR_SLUG))).toEqual(new Set(MUSEOS.map((m) => m.value)))
    expect(slugsDeClave('MCEDRFK')).toEqual(['casa-estudio'])
    expect(slugsDeClave('NOEXISTE')).toEqual([])
  })
})

describe('opcionesDeAcervos', () => {
  it('una opción por clave, en orden y con el nombre del catálogo', () => {
    const opciones = opcionesDeAcervos([
      { nombre: 'Museo Tamayo (nombre nuevo)', slug: 'tamayo', claveObras: null },
      { nombre: 'Duplicado de Tamayo', slug: 'otro', claveObras: 'MTAC' },
      { nombre: 'QA-PRUEBA Nuevo acervo', slug: 'qa', claveObras: 'QAPRUEBA' },
      { nombre: '', slug: 'sin-nombre', claveObras: 'SINNOMBRE' },
      { nombre: 'Sin clave', slug: 'sin-clave', claveObras: null },
    ])
    expect(opciones).toEqual([
      { value: 'MTAC', label: 'Museo Tamayo (nombre nuevo)' },
      { value: 'QAPRUEBA', label: 'QA-PRUEBA Nuevo acervo' },
      { value: 'SINNOMBRE', label: 'SINNOMBRE' },
    ])
  })

  it('conserva la asignación que ya no está en el catálogo, sin duplicar la que sí', () => {
    const acervos = [{ nombre: 'Museo de Arte Moderno', slug: 'mam' }]
    expect(opcionesDeAcervos(acervos, 'MAM')).toHaveLength(1)
    expect(opcionesDeAcervos(acervos, '*')).toHaveLength(1)
    expect(opcionesDeAcervos(acervos, 'ICC').at(-1)).toEqual({
      value: 'ICC',
      label: 'ICC (ya no está en Acervos)',
    })
  })

  it('el respaldo trae los 18 definitivos', () => {
    expect(opcionesDeAcervos(ACERVOS_DE_RESPALDO)).toHaveLength(18)
  })
})

describe('claveNueva', () => {
  it('toma letras y números de las siglas, sin acentos y sin repetir', () => {
    expect(claveNueva('QA-Prueba', [])).toBe('QAPRUEBA')
    expect(claveNueva('Museo Ñandú', ['MUSEONANDU'])).toBe('MUSEONANDU2')
    expect(claveNueva('MAM', ['MAM', 'MAM2'])).toBe('MAM3')
    expect(claveNueva('---', [])).toBe('ACERVO')
    expect(claveNueva(null, [])).toBe('ACERVO')
  })
})

type Doc = { id: number; nombre: string; slug: string; claveObras?: string | null }

function req(acervos: Doc[], uso = { obras: 0, usuarios: 0 }) {
  const count = vi.fn(async ({ collection }: { collection: string }) => ({
    totalDocs: collection === 'obras' ? uso.obras : uso.usuarios,
  }))
  const find = vi.fn(async () => ({ docs: acervos }))
  return { payload: { find, count }, t: (s: string) => s } as never
}

const correr = (args: Record<string, unknown>) =>
  (claveDelAcervo as (a: unknown) => Promise<Record<string, unknown>>)(args)

const tamayo: Doc = { id: 4, nombre: 'Museo Tamayo', slug: 'tamayo', claveObras: null }

describe('claveDelAcervo', () => {
  it('un acervo nuevo sin clave la forma con sus siglas, sin chocar con otra', async () => {
    const data = { nombre: 'Museo X', siglas: 'MACG', slug: 'museo-x' }
    const r = await correr({ data, operation: 'create', req: req([]) })
    expect(r.claveObras).toBe('MACG2')
    const otro = await correr({
      data: { nombre: 'QA-PRUEBA Nuevo acervo', siglas: '', slug: 'qa' },
      operation: 'create',
      req: req([{ id: 9, nombre: 'Otro', slug: 'o', claveObras: 'QAPRUEBANUEVOACERVO' }]),
    })
    expect(otro.claveObras).toBe('QAPRUEBANUEVOACERVO2')
  })

  it('un acervo definitivo nuevo toma su clave de la lista y no se le inventa otra', async () => {
    const data = { nombre: 'Museo Tamayo', siglas: 'TAMAYO', slug: 'tamayo' }
    const r = await correr({ data, operation: 'create', req: req([]) })
    expect(r.claveObras).toBeUndefined()
  })

  it('no deja usar la clave de otro acervo, aunque ese no la tenga escrita', async () => {
    const data = { nombre: 'Nuevo', siglas: 'N', slug: 'nuevo', claveObras: 'MTAC' }
    const error = await correr({ data, operation: 'create', req: req([tamayo]) }).catch((e) => e)
    expect(error).toMatchObject({ name: 'ValidationError' })
    expect(error.data.errors[0]).toMatchObject({
      path: 'claveObras',
      message: 'La clave MTAC ya es de Museo Tamayo.',
    })
  })

  it('cambiar la dirección de un definitivo sin clave escrita le conserva la suya', async () => {
    const data = { slug: 'museo-tamayo', claveObras: null }
    const r = await correr({ data, operation: 'update', originalDoc: tamayo, req: req([tamayo]) })
    expect(r.claveObras).toBe('MTAC')
  })

  it('no cambia ni quita una clave que usan obras o usuarios', async () => {
    const original = { id: 7, nombre: 'Q', slug: 'q', claveObras: 'QAPRUEBA' }
    const usada = await correr({
      data: { claveObras: 'OTRA' },
      operation: 'update',
      originalDoc: original,
      req: req([original], { obras: 2, usuarios: 1 }),
    }).catch((e) => e)
    expect(usada.data.errors[0].message).toBe(
      'La clave QAPRUEBA la usan 2 obras y 1 usuarios: no se puede cambiar ni quitar.',
    )
    const libre = await correr({
      data: { claveObras: 'OTRA' },
      operation: 'update',
      originalDoc: original,
      req: req([original]),
    })
    expect(libre.claveObras).toBe('OTRA')
  })

  it('guardar sin tocar la clave no consulta su uso', async () => {
    const original = { id: 7, nombre: 'Q', slug: 'q', claveObras: 'QAPRUEBA' }
    const r = req([original])
    await correr({ data: { nombre: 'Q2' }, operation: 'update', originalDoc: original, req: r })
    expect(
      (r as { payload: { count: ReturnType<typeof vi.fn> } }).payload.count,
    ).not.toHaveBeenCalled()
  })
})
