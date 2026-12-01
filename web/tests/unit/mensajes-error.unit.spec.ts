import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { conMensajes } from '../../src/components/admin/MensajesPanel'
import { MENSAJE_PDF_GRANDE } from '../../src/lib/limites'
import {
  MENSAJE_POR_ESTADO,
  SIN_CONEXION,
  mensajePorEstado,
  pareceIngles,
  respuestaDeError,
  traducirMensaje,
  traducirRespuesta,
} from '../../src/lib/mensajes-error'

describe('traducirMensaje', () => {
  it('explica qué formato acepta cada colección', () => {
    const ingles = 'File type text/plain (from extension pdf) is not allowed.'
    expect(traducirMensaje(ingles, 400, 'documentos')).toBe(
      'Ese tipo de archivo no se acepta aquí. Solo se aceptan archivos PDF.',
    )
    expect(traducirMensaje(ingles, 400, 'media')).toContain('Solo se aceptan imágenes')
    expect(traducirMensaje('Invalid MIME type: text/html.', 400, 'audios')).toContain('audio')
    expect(traducirMensaje(ingles, 400)).toContain('Revisa el formato del archivo.')
  })

  it('traduce los avisos conocidos de Payload', () => {
    expect(traducirMensaje('Invalid or corrupted PDF file.')).toContain('El PDF parece dañado')
    expect(traducirMensaje('Invalid PDF file.')).toContain('El PDF parece dañado')
    expect(traducirMensaje('Invalid or corrupted ISO base media file.')).toContain('dañado')
    expect(traducirMensaje('SVG file contains potentially harmful content.')).toContain('SVG')
    expect(traducirMensaje('SVG and XML files must be uploaded through Payload.')).toContain('SVG')
    expect(traducirMensaje('The provided URL is not allowed.')).toBe(
      'Esa dirección web no está permitida.',
    )
    expect(traducirMensaje('A valid URL string is required.')).toContain('https://')
    expect(traducirMensaje('Token is either invalid or has expired.')).toContain('caducó')
    expect(traducirMensaje('Missing required data.')).toBe('Falta información para completar esto.')
    expect(traducirMensaje('Invalid filename.')).toContain('nombre del archivo')
    expect(traducirMensaje('Upload timeout for file->a.pdf, bytes:1')).toContain('tardó')
    expect(traducirMensaje('Failed to fetch file from https://x')).toContain('descargar')
    expect(traducirMensaje('Route not found "/api/x"', 404)).toBe(MENSAJE_POR_ESTADO[404])
    expect(traducirMensaje('Payload Too Large', 413)).toBe(MENSAJE_POR_ESTADO[413])
    expect(traducirMensaje('Failed to fetch')).toBe(SIN_CONEXION)
  })

  it('cambia lo demás en inglés por un aviso según el estado', () => {
    expect(traducirMensaje('Something went wrong.', 500)).toBe(MENSAJE_POR_ESTADO[500])
    expect(traducirMensaje('An unknown error occurred.', 400)).toBe(MENSAJE_POR_ESTADO[400])
    expect(traducirMensaje('Forbidden', 403)).toBe(MENSAJE_POR_ESTADO[403])
    expect(traducirMensaje('', 401)).toBe(MENSAJE_POR_ESTADO[401])
    expect(traducirMensaje(undefined, 404)).toBe(MENSAJE_POR_ESTADO[404])
  })

  it('deja intactos los mensajes que ya están en español', () => {
    expect(traducirMensaje(MENSAJE_PDF_GRANDE)).toBe(MENSAJE_PDF_GRANDE)
    expect(traducirMensaje('No tienes permiso para subir imágenes.', 403)).toBe(
      'No tienes permiso para subir imágenes.',
    )
    // Sin palabras en inglés tampoco se toca, aunque no traiga acentos.
    expect(traducirMensaje('OK 1234')).toBe('OK 1234')
  })
})

describe('pareceIngles y mensajePorEstado', () => {
  it('distingue inglés de español', () => {
    expect(pareceIngles('Something went wrong')).toBe(true)
    expect(pareceIngles('Revisa este campo: Publicada')).toBe(false)
    expect(pareceIngles('')).toBe(false)
  })

  it('tiene un aviso para cualquier estado', () => {
    expect(mensajePorEstado(429)).toBe(MENSAJE_POR_ESTADO[429])
    expect(mensajePorEstado(507)).toBe(MENSAJE_POR_ESTADO[500])
    expect(mensajePorEstado(418)).toBe(MENSAJE_POR_ESTADO[400])
  })
})

describe('traducirRespuesta', () => {
  it('traduce el aviso general y el de cada campo, y repara el nombre minificado', () => {
    const r = traducirRespuesta(
      {
        errors: [
          {
            name: 's',
            message: 'The following field is invalid: file',
            data: {
              collection: 'documentos',
              errors: [{ path: 'file', message: 'File type text/plain is not allowed.' }],
            },
          },
        ],
      },
      400,
      'documentos',
    )
    expect(r.errors![0]).toMatchObject({
      name: 'ValidationError',
      message: 'Ese tipo de archivo no se acepta aquí. Solo se aceptan archivos PDF.',
      data: {
        collection: 'documentos',
        errors: [
          { path: 'file', message: expect.stringContaining('Solo se aceptan archivos PDF') },
        ],
      },
    })
  })

  it('sin detalles cambia solo el mensaje', () => {
    const r = traducirRespuesta({ errors: [{ name: 'e', message: 'Something went wrong.' }] }, 500)
    expect(r.errors![0]).toEqual({ name: 'APIError', message: MENSAJE_POR_ESTADO[500] })
    const espanol = traducirRespuesta({ errors: [{ name: 'APIError', message: 'Hola.' }] }, 400)
    expect(espanol.errors![0]).toEqual({ name: 'APIError', message: 'Hola.' })
  })

  it('con varios detalles el aviso general sigue siendo propio', () => {
    const r = traducirRespuesta(
      {
        errors: [
          {
            message: 'Revisa estos campos: a, b',
            data: { errors: [{ message: 'Invalid filename.' }, { message: 'Valor requerido.' }] },
          },
        ],
      },
      400,
    )
    expect(r.errors![0].message).toBe('Revisa estos campos: a, b')
    expect(r.errors![0].data!.errors!.map((d) => d.message)).toEqual([
      'El nombre del archivo no es válido. Cámbialo e inténtalo de nuevo.',
      'Valor requerido.',
    ])
  })

  it('deja pasar lo que no trae errors', () => {
    const r = { doc: { id: 1 } } as { errors?: never }
    expect(traducirRespuesta(r, 200)).toBe(r)
  })
})

describe('conMensajes (panel)', () => {
  const ORIGEN = 'https://panel.test'
  beforeEach(() => {
    vi.stubGlobal('window', { location: { href: `${ORIGEN}/admin`, origin: ORIGEN } })
  })
  afterEach(() => vi.unstubAllGlobals())

  const leer = async (r: Response) => ((await r.json()) as { errors: { message: string }[] }).errors

  it('no toca lo que no es del API del sitio', async () => {
    const original = vi.fn(async () => new Response('x', { status: 500 }))
    const f = conMensajes(original)
    expect((await f('https://s3.test/subida', { method: 'PUT' })).status).toBe(500)
    expect(await (await f(`${ORIGEN}/admin/x`)).text()).toBe('x')
    expect(await (await f('http://[')).text()).toBe('x')
  })

  it('detiene un PDF de más de 4 MB antes de subirlo', async () => {
    const original = vi.fn()
    const form = new FormData()
    form.set('file', new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'grande.pdf'))
    const r = await conMensajes(original)('/api/documentos', { method: 'POST', body: form })
    expect(original).not.toHaveBeenCalled()
    expect(r.status).toBe(400)
    expect((await leer(r))[0].message).toBe(MENSAJE_PDF_GRANDE)
  })

  it('deja subir un PDF chico y respeta lo que responde bien', async () => {
    const ok = Response.json({ doc: { id: 1 } }, { status: 201 })
    const original = vi.fn().mockResolvedValue(ok)
    const form = new FormData()
    form.set('file', new File([new Uint8Array(10)], 'chico.pdf'))
    form.set('_payload', '{}')
    const r = await conMensajes(original)(new URL(`${ORIGEN}/api/documentos`), {
      method: 'POST',
      body: form,
    })
    expect(r).toBe(ok)
    const sinArchivo = new FormData()
    sinArchivo.set('file', 'texto')
    await conMensajes(original)('/api/documentos', { method: 'POST', body: sinArchivo })
    expect(original).toHaveBeenCalledTimes(2)
  })

  it('convierte el 413 de Vercel y las páginas de error en avisos claros', async () => {
    const texto = (status: number) => new Response('Payload Too Large', { status })
    const doc = await conMensajes(vi.fn().mockResolvedValue(texto(413)))('/api/documentos', {
      method: 'POST',
    })
    expect(doc.headers.get('content-type')).toContain('application/json')
    expect((await leer(doc))[0].message).toBe(MENSAJE_PDF_GRANDE)
    const media = await conMensajes(vi.fn().mockResolvedValue(texto(413)))('/api/media')
    expect((await leer(media))[0].message).toBe(MENSAJE_POR_ESTADO[413])
    const caido = await conMensajes(vi.fn().mockResolvedValue(texto(504)))({
      url: `${ORIGEN}/api/obras/1`,
    } as Request)
    expect((await leer(caido))[0].message).toBe(MENSAJE_POR_ESTADO[504])
  })

  it('traduce los errores JSON que no pasaron por el servidor', async () => {
    const respuesta = Response.json(
      { errors: [{ message: 'Something went wrong.' }] },
      { status: 500 },
    )
    const r = await conMensajes(vi.fn().mockResolvedValue(respuesta))('/api/obras')
    expect((await leer(r))[0].message).toBe(MENSAJE_POR_ESTADO[500])
    const ruta = Response.json({ message: 'Route not found "/api/x"' }, { status: 404 })
    const r2 = await conMensajes(vi.fn().mockResolvedValue(ruta))('/api/x')
    expect(((await r2.json()) as { message: string }).message).toBe(MENSAJE_POR_ESTADO[404])
    // Lo que no trae errors (por ejemplo { error }) llega como estaba.
    const propio = Response.json({ error: 'Tu sesión terminó.' }, { status: 401 })
    expect(await conMensajes(vi.fn().mockResolvedValue(propio))('/api/obras')).toBe(propio)
  })

  it('sin conexión lo explica, y una cancelación sigue siendo cancelación', async () => {
    const caida = conMensajes(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(caida('/api/obras')).rejects.toThrow(SIN_CONEXION)
    const abortada = new DOMException('cancelada', 'AbortError')
    await expect(conMensajes(vi.fn().mockRejectedValue(abortada))('/api/obras')).rejects.toBe(
      abortada,
    )
  })
})

describe('respuestaDeError (afterError)', () => {
  const validacion = {
    message: 'The following field is invalid: file',
    status: 400,
    isPublic: true,
    data: { collection: 'documentos', errors: [{ path: 'file', message: 'Invalid PDF file.' }] },
  }

  it('recupera el detalle de los campos aunque Payload lo haya perdido', () => {
    const r = respuestaDeError(
      validacion,
      { errors: [{ message: validacion.message }] },
      'documentos',
    )
    expect(r.errors![0]).toMatchObject({
      name: 'ValidationError',
      message: expect.stringContaining('El PDF parece dañado'),
      data: { collection: 'documentos', errors: [{ path: 'file' }] },
    })
  })

  it('un error privado no expone su detalle', () => {
    const r = respuestaDeError(
      { ...validacion, status: 500, isPublic: undefined },
      { errors: [{ message: 'Something went wrong.' }] },
    )
    expect(r).toEqual({ errors: [{ message: MENSAJE_POR_ESTADO[500] }] })
    const oculto = respuestaDeError({ ...validacion, isPublic: false }, undefined)
    expect(oculto).toEqual({ errors: [] })
  })

  it('un error público propio conserva su mensaje aunque su status tenga un genérico', () => {
    const motivo =
      'No se puede eliminar: este valor está asociado a 3 fichas de obra. Sustitúyelo en las fichas vinculadas o desactívalo.'
    // En el build Payload puede perder el mensaje (instanceof falla entre copias del módulo).
    const r = respuestaDeError(
      { message: motivo, status: 409, isPublic: true },
      { errors: [{ message: 'Something went wrong.' }] },
    )
    expect(r).toEqual({ errors: [{ name: 'APIError', message: motivo }] })
    // Un 409 sin mensaje propio sigue con el genérico de conflicto.
    const conflicto = respuestaDeError(
      { status: 409, isPublic: true, message: '' },
      {
        errors: [{ message: 'Something went wrong.' }],
      },
    )
    expect(conflicto.errors![0].message).toBe(MENSAJE_POR_ESTADO[409])
  })

  it('sin detalle traduce lo que armó Payload', () => {
    const r = respuestaDeError(
      { message: 'x', status: 403 },
      { errors: [{ message: 'Forbidden' }] },
    )
    expect(r.errors![0].message).toBe(MENSAJE_POR_ESTADO[403])
    expect(respuestaDeError(null, undefined)).toEqual({ errors: [] })
  })
})
