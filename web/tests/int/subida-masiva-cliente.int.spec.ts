import { createElement } from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SubidaMasiva } from '../../src/components/admin/galeria/SubidaMasiva'
import { ErrorSubida } from '../../src/lib/subir-imagen'

const mocks = vi.hoisted(() => ({ handler: vi.fn(), toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@payloadcms/ui', () => ({
  toast: mocks.toast,
  useUploadHandlers: () => ({ getUploadHandler: () => mocks.handler }),
}))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
const respuesta = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
})

describe('subida masiva con el handler directo', () => {
  it('reanuda una asignación fallida sin transferir de nuevo la imagen de 6 MB', async () => {
    mocks.handler.mockResolvedValue({ inbalSubida: 'referencia' })
    let guardada = false,
      asignaciones = 0
    const fetch = vi.fn(async (url: string, opciones?: RequestInit) => {
      if (url.startsWith('/api/obras?'))
        return respuesta({ docs: [{ id: 99, titulo: 'Obra', autor: 'Autor' }] })
      if (url.startsWith('/api/media?')) return respuesta({ docs: guardada ? [{ id: 7 }] : [] })
      if (url === '/api/media') {
        const file = (opciones!.body as FormData).get('file')
        expect(typeof file).toBe('string')
        expect(JSON.parse(String(file)).clientUploadContext).toEqual({ inbalSubida: 'referencia' })
        guardada = true
        return respuesta({ doc: { id: 7 } })
      }
      asignaciones++
      return respuesta({}, asignaciones === 1 ? 500 : 200)
    })
    vi.stubGlobal('fetch', fetch)
    const { container } = render(createElement(SubidaMasiva, { alTerminar: () => {} }))
    const input = container.querySelector('input')!
    const file = new File([new Uint8Array(6 * 1024 * 1024)], 'MAM_123.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(container.textContent).toContain('Subida, pero no se asignó'))
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(container.textContent).toContain('Asignada'))
    expect(mocks.handler).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls.filter(([url]) => url === '/api/media')).toHaveLength(1)
  })

  it('avisa al soltar archivos durante un lote sin abrir otra carga ni perder el resumen', async () => {
    let terminar!: (valor: unknown) => void
    mocks.handler.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          terminar = resolve
        }),
    )
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(async (url: string) =>
          respuesta(url === '/api/media' ? { doc: { id: 7 } } : { docs: [] }),
        ),
    )
    const alTerminar = vi.fn()
    const { container } = render(createElement(SubidaMasiva, { alTerminar }))
    const uno = new File(['abc'], 'uno.png', { type: 'image/png' })
    const dos = new File(['abc'], 'dos.png', { type: 'image/png' })
    fireEvent.change(container.querySelector('input')!, { target: { files: [uno] } })
    await waitFor(() => expect(mocks.handler).toHaveBeenCalledTimes(1))
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [dos] } })
    expect(mocks.toast.error).toHaveBeenCalledWith(
      expect.stringContaining('Estos archivos no se añadieron'),
    )
    expect(mocks.handler).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('uno.png')
    expect(container.textContent).not.toContain('dos.png')
    terminar({ inbalSubida: 'referencia' })
    await waitFor(() => expect(alTerminar).toHaveBeenCalledTimes(1))
  })

  it('detiene los archivos pendientes si termina la sesión al firmar', async () => {
    mocks.handler.mockRejectedValue(new ErrorSubida('Entra de nuevo al panel.', 401))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta({ docs: [] })))
    const { container } = render(createElement(SubidaMasiva, { alTerminar: () => {} }))
    const archivos = ['uno.png', 'dos.png'].map(
      (name) => new File(['abc'], name, { type: 'image/png' }),
    )
    fireEvent.change(container.querySelector('input')!, { target: { files: archivos } })
    await waitFor(() => expect(container.textContent).toContain('No se intentó'))
    expect(mocks.handler).toHaveBeenCalledTimes(1)
  })
})
