import { APIError, ValidationError, type PayloadRequest } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { conErroresSubida } from '../../src/lib/responder-errores-subida'

afterEach(() => vi.unstubAllEnvs())

describe('respuestas de errores de subida en producción', () => {
  const req = () => ({ payload: { logger: { error: vi.fn() } } }) as unknown as PayloadRequest

  it.each([400, 401, 403, 404, 409, 429, 503])(
    'conserva mensaje y status %i sin el formateador de Payload',
    async (status) => {
      vi.stubEnv('NODE_ENV', 'production')
      const request = req()
      const response = await conErroresSubida(async () => {
        throw new APIError('Mensaje esperado de subida.', status, { detalle: 'no enviar' })
      })(request)
      expect(response.status).toBe(status)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(await response.json()).toEqual({
        errors: [{ message: 'Mensaje esperado de subida.' }],
      })
      expect(request.payload.logger.error).not.toHaveBeenCalled()
    },
  )

  it.each([
    { error: new Error('detalle interno privado'), status: 500 },
    { error: new APIError('detalle interno privado', 503, null, false), status: 503 },
  ])(
    'oculta errores inesperados o privados y mantiene status $status',
    async ({ error, status }) => {
      vi.stubEnv('NODE_ENV', 'production')
      const request = req()
      const response = await conErroresSubida(async () => {
        throw error
      })(request)
      expect(response.status).toBe(status)
      expect(await response.json()).toEqual({
        errors: [{ message: 'No se pudo completar la operación. Inténtalo de nuevo más tarde.' }],
      })
      expect(request.payload.logger.error).toHaveBeenCalledWith({ err: error }, expect.any(String))
    },
  )

  it('vuelve a lanzar ValidationError intacto para que Payload conserve data.errors', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const error = new ValidationError({
      collection: 'media',
      errors: [{ path: 'alt', message: 'Este campo es obligatorio.' }],
    })
    const request = req()
    await expect(
      conErroresSubida(async () => {
        throw error
      })(request),
    ).rejects.toBe(error)
    expect(error.data).toEqual({
      collection: 'media',
      errors: [{ path: 'alt', message: 'Este campo es obligatorio.' }],
    })
    expect(request.payload.logger.error).not.toHaveBeenCalled()
  })

  it('conserva intacta una respuesta correcta', async () => {
    const respuesta = Response.json({ ok: true }, { status: 201 })
    expect(await conErroresSubida(async () => respuesta)(req())).toBe(respuesta)
  })
})
