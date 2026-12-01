import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import {
  finalizarImagen,
  ErrorContenidoImagen,
  type AlmacenImagen,
} from '../../src/lib/finalizar-imagen'
import { errorArchivoImagen, LIMITE_IMAGEN_BYTES } from '../../src/lib/limites-imagen'

const png = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#345678' } })
    .png()
    .toBuffer()
function memoria(bytes: Buffer) {
  const archivos = new Map([['temporal', bytes]])
  const almacen: AlmacenImagen = {
    leer: vi.fn(async (clave) => {
      const snapshot = archivos.get(clave)
      if (!snapshot) throw new Error('No existe')
      return (async function* () {
        yield snapshot
      })()
    }),
    guardar: vi.fn(async (clave, contenido) => {
      archivos.set(clave, Buffer.from(contenido))
    }),
    borrar: vi.fn(async (clave) => {
      archivos.delete(clave)
    }),
  }
  return { archivos, almacen }
}
const args = (almacen: AlmacenImagen, tamano: number) => ({
  almacen,
  tamano,
  temporal: 'temporal',
  destino: 'definitivo/',
  nombre: 'MAM_123.png',
  tipo: 'image/png',
})

describe('finalización de imágenes', () => {
  it('conserva los bytes validados aunque sustituyan el temporal durante la finalización', async () => {
    const original = await png()
    const { archivos, almacen } = memoria(original)
    const guardar = almacen.guardar
    almacen.guardar = vi.fn(async (clave, contenido, tipo) => {
      archivos.set('temporal', Buffer.alloc(original.length, 1))
      await guardar(clave, contenido, tipo)
    })
    const resultado = await finalizarImagen(args(almacen, original.length))
    expect(createHash('sha256').update(archivos.get('definitivo/MAM_123.png')!).digest('hex')).toBe(
      createHash('sha256').update(original).digest('hex'),
    )
    expect(resultado.sha256).toBe(createHash('sha256').update(original).digest('hex'))
    expect(
      vi.mocked(almacen.leer).mock.calls.filter(([clave]) => clave === 'temporal'),
    ).toHaveLength(1)
    expect(archivos.has('temporal')).toBe(false)
    expect(Object.keys(resultado.sizes)).toEqual(['miniatura', 'ficha', 'zoom'])
  })

  it('un TIFF conserva su original y sus tamaños salen en WebP, que el navegador muestra', async () => {
    const original = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#345678' },
    })
      .tiff()
      .toBuffer()
    const { archivos, almacen } = memoria(original)
    const resultado = await finalizarImagen({
      ...args(almacen, original.length),
      nombre: 'MAM_123.tif',
      tipo: 'image/tiff',
    })
    expect(resultado.mimeType).toBe('image/tiff')
    expect(archivos.has('definitivo/MAM_123.tif')).toBe(true)
    for (const nombre of ['miniatura', 'ficha', 'zoom']) {
      const tamano = resultado.sizes[nombre]
      expect(tamano).toMatchObject({ filename: `MAM_123-${nombre}.webp`, mimeType: 'image/webp' })
      const guardado = archivos.get(`definitivo/${tamano.filename}`)!
      expect((await sharp(guardado).metadata()).format).toBe('webp')
    }
  })

  it('procesa una imagen de más de 4.5 MB sin cambiar los bytes originales', async () => {
    // PNG válido con relleno posterior: prueba transporte y hash; no es una medición de píxeles.
    const original = Buffer.concat([await png(), Buffer.alloc(6 * 1024 * 1024)])
    const { archivos, almacen } = memoria(original)
    const resultado = await finalizarImagen(args(almacen, original.length))
    expect(resultado.filesize).toBe(original.length)
    expect(createHash('sha256').update(archivos.get('definitivo/MAM_123.png')!).digest('hex')).toBe(
      createHash('sha256').update(original).digest('hex'),
    )
  })

  it('rechaza SVG disfrazado de PNG y borra el temporal', async () => {
    const { archivos, almacen } = memoria(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))
    await expect(finalizarImagen(args(almacen, archivos.get('temporal')!.length))).rejects.toThrow()
    expect(archivos.size).toBe(0)
    expect(almacen.guardar).not.toHaveBeenCalled()
  })

  it('rechaza un tamaño declarado superior al límite antes de leer y limpia', async () => {
    const { archivos, almacen } = memoria(await png())
    await expect(finalizarImagen(args(almacen, LIMITE_IMAGEN_BYTES + 1))).rejects.toThrow('50 MB')
    expect(almacen.leer).not.toHaveBeenCalled()
    expect(archivos.size).toBe(0)
  })

  it('rechaza más bytes que los autorizados', async () => {
    const original = await png()
    const { archivos, almacen } = memoria(original)
    await expect(finalizarImagen(args(almacen, original.length - 1))).rejects.toThrow(
      'tamaño autorizado',
    )
    expect(archivos.size).toBe(0)
  })

  it('borra los definitivos si su hash no coincide', async () => {
    const original = await png()
    const { archivos, almacen } = memoria(original)
    almacen.guardar = async (clave, contenido) => {
      archivos.set(clave, Buffer.alloc(contenido.length, 1))
    }
    await expect(finalizarImagen(args(almacen, original.length))).rejects.toThrow('hash')
    expect(archivos.size).toBe(0)
  })

  it('explica las dimensiones y el máximo de 40 megapíxeles antes de guardar', async () => {
    const bytes = await sharp({
      create: { width: 8001, height: 5000, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    const { almacen } = memoria(bytes)
    await expect(finalizarImagen(args(almacen, bytes.length))).rejects.toMatchObject({
      message: expect.stringMatching(/8001 × 5000.*40 megapíxeles.*8000 × 5000/),
    })
    expect(almacen.guardar).not.toHaveBeenCalled()
  })

  it('clasifica contenido dañado y conserva esa causa si además falla la limpieza', async () => {
    const bytes = Buffer.from('no es una imagen')
    const { almacen } = memoria(bytes)
    almacen.borrar = vi.fn().mockRejectedValue(new Error('Storage no disponible'))
    const informar = vi.fn()
    await expect(
      finalizarImagen({ ...args(almacen, bytes.length), alFallarLimpieza: informar }),
    ).rejects.toBeInstanceOf(ErrorContenidoImagen)
    expect(informar).toHaveBeenCalledTimes(1)
  })

  it('no clasifica un fallo de Storage como contenido inválido', async () => {
    const bytes = await png()
    const { almacen } = memoria(bytes)
    const fallo = new Error('Storage no disponible')
    almacen.leer = vi.fn().mockRejectedValue(fallo)
    await expect(finalizarImagen(args(almacen, bytes.length))).rejects.toBe(fallo)
  })

  it('el panel rechaza SVG y el límite antes de enviar el archivo', () => {
    expect(errorArchivoImagen({ name: 'x.svg', type: 'image/svg+xml', size: 50 })).toContain('SVG')
    expect(
      errorArchivoImagen({ name: 'x.jpg', type: 'image/jpeg', size: LIMITE_IMAGEN_BYTES + 1 }),
    ).toContain('50 MB')
    expect(errorArchivoImagen({ name: 'x.jpg', type: 'image/jpeg', size: 0 })).toContain('vacío')
  })
})
