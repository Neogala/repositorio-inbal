import { beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  after: vi.fn(),
}))
vi.mock('next/cache', () => cache)
vi.mock('next/server', () => ({ after: cache.after }))

import {
  ETIQUETA_OBRAS,
  revalidarAlBorrar,
  revalidarAlGuardar,
  revalidarGlobal,
  revalidarSitio,
} from '@/hooks/revalidar'

describe('revalidarSitio', () => {
  beforeEach(() => {
    cache.revalidatePath.mockReset()
    cache.revalidateTag.mockReset()
    cache.after.mockReset()
  })

  it('invalida todo el sitio y las consultas en caché de obras', async () => {
    await revalidarSitio()
    expect(cache.revalidatePath).toHaveBeenCalledWith('/', 'layout')
    expect(cache.revalidateTag).toHaveBeenCalledWith(ETIQUETA_OBRAS, { expire: 0 })
  })

  it('fuera de Next (scripts de importación) no truena', async () => {
    cache.revalidatePath.mockImplementation(() => {
      throw new Error('Invariant: static generation store missing')
    })
    await expect(revalidarSitio()).resolves.toBeUndefined()
  })

  it('los hooks revalidan y devuelven el documento sin cambiarlo', async () => {
    const doc = { id: 1, titulo: 'Valle de México' }
    // Los hooks solo leen doc; el resto de los argumentos de Payload no importa aquí.
    const args = { doc } as never
    expect(await revalidarAlGuardar(args)).toBe(doc)
    expect(await revalidarAlBorrar(args)).toBe(doc)
    expect(await revalidarGlobal(args)).toBe(doc)
    expect(cache.revalidatePath).toHaveBeenCalledTimes(3)
    expect(cache.after).toHaveBeenCalledTimes(3)
    await cache.after.mock.calls[0][0]()
    expect(cache.revalidatePath).toHaveBeenCalledTimes(4)
  })
})
