import { afterEach, describe, expect, it, vi } from 'vitest'
import { subirImagenDirecta } from '../../src/lib/subir-imagen'

const respuesta = (valor: unknown, status = 200) => Response.json(valor, { status })
const imagen = () => new File([new Uint8Array(6 * 1024 * 1024)], 'obra.png', { type: 'image/png' })
afterEach(() => vi.unstubAllGlobals())
describe('cliente de subida directa', () => {
  it('envía 6 MB solo a Storage, sin cookies, y devuelve una referencia pequeña', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        respuesta({
          id: 'id',
          url: 'https://storage.test/temporal',
          headers: { 'Content-Type': 'image/png' },
        }),
      )
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(respuesta({ id: 'id', nombre: 'obra.png' }))
    vi.stubGlobal('fetch', fetch)
    const file = imagen(),
      renombrar = vi.fn()
    expect(await subirImagenDirecta(file, renombrar)).toEqual({ inbalSubida: 'id' })
    expect(fetch.mock.calls[1][1]).toMatchObject({ credentials: 'omit', method: 'PUT', body: file })
    expect(JSON.parse(fetch.mock.calls[0][1].body).tamano).toBe(file.size)
    expect(renombrar).toHaveBeenCalledWith('obra.png')
  })
  it('no pide firma para SVG ni transfiere sin sesión', async () => {
    const fetch = vi.fn().mockResolvedValue(respuesta({ errors: [{ message: 'Sin sesión' }] }, 401))
    vi.stubGlobal('fetch', fetch)
    await expect(
      subirImagenDirecta(new File(['svg'], 'x.svg', { type: 'image/svg+xml' }), vi.fn()),
    ).rejects.toThrow('SVG')
    expect(fetch).not.toHaveBeenCalled()
    await expect(subirImagenDirecta(imagen(), vi.fn())).rejects.toMatchObject({ status: 401 })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('cancela el temporal si falla Storage, sin ocultar el error original', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respuesta({ id: 'id', url: 'https://storage.test/x' }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockRejectedValueOnce(new Error('Sin conexión'))
    vi.stubGlobal('fetch', fetch)
    await expect(subirImagenDirecta(imagen(), vi.fn())).rejects.toThrow('transferencia')
    expect(fetch.mock.calls[2][0]).toBe('/api/media/subida/cancelar')
  })
  it('espera cuando otra instancia procesa una imagen y luego finaliza', async () => {
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn) => {
      queueMicrotask(fn as () => void)
      return 0 as never
    })
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respuesta({ id: 'id', url: 'https://storage.test/x' }))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(respuesta({}, 429))
      .mockResolvedValueOnce(respuesta({ id: 'id', nombre: 'obra.png' }))
    vi.stubGlobal('fetch', fetch)
    expect(await subirImagenDirecta(imagen(), vi.fn())).toEqual({ inbalSubida: 'id' })
    expect(fetch.mock.calls.filter(([url]) => url === '/api/media/subida/finalizar')).toHaveLength(
      2,
    )
  })
  it('informa un rechazo de finalización y limpia', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respuesta({ id: 'id', url: 'https://storage.test/x' }))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(new Response('error', { status: 400 }))
      .mockResolvedValueOnce(respuesta({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    await expect(subirImagenDirecta(imagen(), vi.fn())).rejects.toMatchObject({ status: 400 })
    expect(fetch.mock.calls.at(-1)![0]).toBe('/api/media/subida/cancelar')
  })
})
