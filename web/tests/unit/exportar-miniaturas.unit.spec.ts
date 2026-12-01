import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'

const leerS3 = vi.fn()
vi.mock('@/lib/almacen-imagen', () => ({ almacenImagen: { leer: (k: string) => leerS3(k) } }))

import {
  MAX_ORIGINAL_BYTES,
  archivoMiniatura,
  claveArchivo,
  conLimite,
  leerArchivoMedia,
  miniaturas,
  reducir,
} from '@/lib/exportar/miniaturas'

// Miniaturas de la exportación a Excel (INBAL-327 y 328): salen de la variante más chica ya
// generada, nunca se agrandan ni se recortan, y una imagen rota no tumba la exportación.
const imagen = (ancho: number, alto: number, formato: 'png' | 'webp' = 'png') =>
  sharp({ create: { width: ancho, height: alto, channels: 3, background: '#c8a24a' } })
    [formato]()
    .toBuffer()

const media = {
  id: 1,
  filename: 'obra.tif',
  filesize: 40_000_000,
  sizes: {
    zoom: { filename: 'obra-zoom.webp', width: 2800 },
    miniatura: { filename: 'obra-miniatura.webp', width: 480 },
    ficha: { filename: 'obra-ficha.webp', width: 1400 },
    vacia: { filename: null, width: 10 },
  },
}

afterEach(() => vi.unstubAllEnvs())

describe('archivoMiniatura', () => {
  it('elige la variante más pequeña, no el original', () => {
    expect(archivoMiniatura(media)).toBe('obra-miniatura.webp')
  })

  it('sin variantes usa el original solo si es ligero', () => {
    expect(archivoMiniatura({ filename: 'a.jpg', filesize: 2_000_000, sizes: {} })).toBe('a.jpg')
    expect(
      archivoMiniatura({ filename: 'a.tif', filesize: MAX_ORIGINAL_BYTES + 1, sizes: null }),
    ).toBeNull()
    expect(archivoMiniatura({ filename: null })).toBeNull()
    expect(archivoMiniatura(null)).toBeNull()
  })

  it('una variante sin ancho conocido va al final', () => {
    expect(
      archivoMiniatura({
        sizes: { a: { filename: 'a.webp' }, b: { filename: 'b.webp', width: 9 } },
      }),
    ).toBe('b.webp')
  })
})

describe('claveArchivo', () => {
  it('sigue la ruta del adaptador de Storage: prefijo, carpeta de la subida y nombre', () => {
    expect(claveArchivo({}, 'a.webp')).toBe('a.webp')
    expect(claveArchivo({ prefix: 'inbal-finales', _objectKey: 'abc' }, 'a.webp')).toBe(
      'inbal-finales/abc/a.webp',
    )
    expect(claveArchivo({ prefix: '../x/' }, 'a.webp')).toBe('x/a.webp')
  })
})

describe('reducir', () => {
  it('cabe en 150 × 150 sin deformar ni recortar', async () => {
    const r = await reducir(await imagen(600, 300))
    expect([r.ancho, r.alto]).toEqual([150, 75])
    const meta = await sharp(Buffer.from(r.base64, 'base64')).metadata()
    expect(meta).toMatchObject({ format: 'jpeg', width: 150, height: 75 })
  })

  it('no agranda una imagen pequeña', async () => {
    const r = await reducir(await imagen(80, 120, 'webp'))
    expect([r.ancho, r.alto]).toEqual([80, 120])
  })
})

describe('conLimite', () => {
  it('nunca corre más de n a la vez y conserva el orden', async () => {
    let activos = 0
    let maximo = 0
    const r = await conLimite([5, 1, 4, 2, 3, 0], 2, async (n) => {
      activos++
      maximo = Math.max(maximo, activos)
      await new Promise((ok) => setTimeout(ok, n))
      activos--
      return n * 10
    })
    expect(r).toEqual([50, 10, 40, 20, 30, 0])
    expect(maximo).toBe(2)
    expect(await conLimite([], 3, async () => 1)).toEqual([])
  })
})

describe('miniaturas', () => {
  it('una por obra en su orden: lista, sin imagen o imagen no disponible', async () => {
    const bien = await imagen(300, 300)
    const fallas: number[] = []
    const leer = vi.fn(async (_m: unknown, nombre: string) => {
      if (nombre === 'rota.webp') return Buffer.from('no es imagen')
      if (nombre === 'lenta.webp') return new Promise<Buffer>(() => {})
      return bien
    })
    const r = await miniaturas(
      [
        { sizes: { m: { filename: 'buena.webp', width: 480 } } },
        null,
        { sizes: { m: { filename: 'rota.webp', width: 480 } } },
        { filename: 'enorme.tif', filesize: MAX_ORIGINAL_BYTES * 2 },
        { sizes: { m: { filename: 'lenta.webp', width: 480 } } },
      ],
      { leer, tiempoMs: 50, alFallar: (i) => fallas.push(i) },
    )
    expect(r.map((m) => m.estado)).toEqual(['ok', 'sin', 'fallo', 'fallo', 'fallo'])
    expect(r[0]).toMatchObject({ ancho: 150, alto: 150 })
    expect(fallas.sort()).toEqual([2, 3, 4])
    // La imagen sin variante pesada no se descarga.
    expect(leer).not.toHaveBeenCalledWith(expect.anything(), 'enorme.tif')
  })
})

describe('leerArchivoMedia', () => {
  it('en local lee de media/ y rechaza rutas', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'inbal-media-'))
    await mkdir(path.join(dir, 'media'))
    await writeFile(path.join(dir, 'media', 'a.webp'), 'hola')
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
    try {
      expect(String(await leerArchivoMedia({}, 'a.webp'))).toBe('hola')
      await expect(leerArchivoMedia({}, '../secreto')).rejects.toThrow(/inválido/)
      await expect(leerArchivoMedia({}, '.env')).rejects.toThrow(/inválido/)
      await expect(leerArchivoMedia({}, '')).rejects.toThrow(/inválido/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('en la nube lee de Storage con la clave del adaptador', async () => {
    vi.stubEnv('S3_BUCKET', 'inbal')
    leerS3.mockResolvedValue(
      (async function* () {
        yield new Uint8Array([1, 2])
        yield new Uint8Array([3])
      })(),
    )
    const datos = await leerArchivoMedia({ prefix: 'inbal-finales', _objectKey: 'u1' }, 'a.webp')
    expect([...datos]).toEqual([1, 2, 3])
    expect(leerS3).toHaveBeenCalledWith('inbal-finales/u1/a.webp')
  })
})
