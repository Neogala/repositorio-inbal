import { beforeEach, describe, expect, it, vi } from 'vitest'

const estado = vi.hoisted(() => ({
  find: vi.fn(),
  datos: new Map<string, unknown>(),
  tags: [] as string[][],
}))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find: estado.find }) }))
// Simula persistencia entre peticiones; React.cache por sí sola no pasa esta prueba.
vi.mock('next/cache', () => ({
  unstable_cache: (
    fn: (...args: unknown[]) => Promise<unknown>,
    keys: string[],
    options: { tags: string[] },
  ) => {
    estado.tags.push(options.tags)
    return async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args])
      if (!estado.datos.has(key)) estado.datos.set(key, await fn(...args))
      return estado.datos.get(key)
    }
  },
}))

import { obtener, relacionadas } from '@/lib/obras'

describe('caché pública y vista previa', () => {
  beforeEach(() => {
    estado.datos.clear()
    estado.find.mockReset()
  })
  it('reutiliza la ficha pública y vuelve a consultar tras invalidar', async () => {
    estado.find.mockResolvedValue({ docs: [{ id: 1, publicada: true }] })
    await obtener('1')
    await obtener('1')
    expect(estado.find).toHaveBeenCalledTimes(1)
    expect(estado.find.mock.calls[0][0].overrideAccess).toBe(false)
    estado.datos.clear()
    estado.find.mockResolvedValue({ docs: [] })
    expect(await obtener('1')).toBeNull()
    expect(estado.tags.every((tags) => tags.includes('obras'))).toBe(true)
  })
  it('nunca guarda una vista previa en la caché pública ni la reutiliza', async () => {
    estado.find.mockResolvedValue({ docs: [{ id: 1, publicada: false }] })
    await obtener('1', true)
    await obtener('1', true)
    expect(estado.find).toHaveBeenCalledTimes(2)
    expect(estado.datos.size).toBe(0)
    expect(estado.find.mock.calls[0][0].overrideAccess).toBe(true)
    estado.find.mockResolvedValue({ docs: [] })
    expect(await obtener('1')).toBeNull()
    expect(estado.find).toHaveBeenCalledTimes(3)
  })
  it('reutiliza relacionadas y pide solo obras publicadas sin contar páginas', async () => {
    estado.find.mockResolvedValue({ docs: [] })
    const obra = { id: 1, titulo: 'Obra', autor: 'Autor', museo: 'MUNAL' }
    await relacionadas(obra)
    await relacionadas(obra)
    // Autor y acervo (que, vacío, da la vuelta con una consulta más), solo la primera vez.
    expect(estado.find).toHaveBeenCalledTimes(3)
    expect(estado.find.mock.calls[0][0]).toMatchObject({
      overrideAccess: false,
      pagination: false,
      where: { and: expect.arrayContaining([{ publicada: { equals: true } }]) },
    })
  })
})
