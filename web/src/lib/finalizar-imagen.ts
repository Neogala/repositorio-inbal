import { createHash } from 'node:crypto'
import sharp from 'sharp'
import {
  errorArchivoImagen,
  LIMITE_IMAGEN_BYTES,
  MAX_PIXELES_IMAGEN,
  TAMANOS_IMAGEN,
} from './limites-imagen'

// Este módulo no importa Payload ni abre conexiones. El llamador obtiene un permiso
// corto de procesamiento y libera cualquier transacción antes de entrar aquí.
export interface AlmacenImagen {
  leer: (clave: string) => Promise<AsyncIterable<Uint8Array>>
  guardar: (clave: string, bytes: Buffer, tipo: string) => Promise<void>
  borrar: (clave: string) => Promise<void>
}

export class ErrorContenidoImagen extends Error {}

async function decodificar<T>(operacion: () => Promise<T>): Promise<T> {
  try {
    return await operacion()
  } catch (error) {
    throw new ErrorContenidoImagen(
      'El contenido de la imagen no es válido o está dañado. Exporta otra copia e inténtalo de nuevo.',
      { cause: error },
    )
  }
}

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function leerAcotado(flujo: AsyncIterable<Uint8Array>, limite: number) {
  const partes: Buffer[] = []
  let total = 0
  for await (const parte of flujo) {
    total += parte.byteLength
    if (total > limite)
      throw new ErrorContenidoImagen('El archivo recibido supera el tamaño autorizado.')
    partes.push(Buffer.from(parte))
  }
  return Buffer.concat(partes, total)
}

export async function finalizarImagen({
  almacen,
  temporal,
  destino,
  nombre,
  tipo,
  tamano,
  alFallarLimpieza = () => {},
}: {
  almacen: AlmacenImagen
  temporal: string
  destino: string
  nombre: string
  tipo: string
  tamano: number
  alFallarLimpieza?: (error: unknown) => void
}) {
  const escritos: string[] = []
  try {
    const error = errorArchivoImagen({ name: nombre, type: tipo, size: tamano })
    if (error) throw new ErrorContenidoImagen(error)
    if (temporal === destino || !destino.endsWith('/')) throw new Error('Destino inválido.')
    // Una sola lectura del temporal. Ni CopyObject ni una segunda descarga después
    // de validar: una firma de Supabase aún vigente puede sustituir ese objeto.
    const bytes = await leerAcotado(
      await almacen.leer(temporal),
      Math.min(tamano, LIMITE_IMAGEN_BYTES),
    )
    if (bytes.length !== tamano)
      throw new ErrorContenidoImagen('El tamaño recibido no coincide con el autorizado.')
    const opciones = { limitInputPixels: MAX_PIXELES_IMAGEN, failOn: 'warning' as const }
    // Solo cabeceras sin decodificar píxeles: permite explicar las dimensiones
    // reales antes de aplicar el límite de sharp a toda decodificación.
    const meta = await decodificar(() =>
      sharp(bytes, { ...opciones, limitInputPixels: false }).metadata(),
    )
    if (!meta.width || !meta.height)
      throw new ErrorContenidoImagen('La imagen no contiene dimensiones válidas.')
    if (meta.width * meta.height > MAX_PIXELES_IMAGEN)
      throw new ErrorContenidoImagen(
        `La imagen mide ${meta.width} × ${meta.height} píxeles y supera los 40 megapíxeles. Reduce ancho × alto a un máximo de ${MAX_PIXELES_IMAGEN.toLocaleString('es-MX')} píxeles; por ejemplo, 8000 × 5000.`,
      )
    const tipos: Record<string, string> = {
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      tiff: 'image/tiff',
    }
    if (!meta.format || tipos[meta.format] !== tipo || (meta.pages ?? 1) !== 1)
      throw new ErrorContenidoImagen(
        'El contenido no corresponde a una imagen permitida de una sola página.',
      )
    // Decodificar hasta el final: metadata por sí sola no descubre un archivo truncado.
    await decodificar(() => sharp(bytes, opciones).stats())
    const originalHash = hash(bytes)
    const sizes: Record<
      string,
      { filename: string; width: number; height: number; filesize: number; mimeType: string }
    > = {}
    const guardarVerificado = async (filename: string, contenido: Buffer, mimeType: string) => {
      const clave = destino + filename
      escritos.push(clave)
      await almacen.guardar(clave, contenido, mimeType)
      const recibido = await leerAcotado(await almacen.leer(clave), contenido.length)
      if (hash(recibido) !== hash(contenido))
        throw new Error('No coincide el hash del archivo definitivo.')
    }
    await guardarVerificado(nombre, bytes, tipo)
    // Secuenciales para acotar la memoria; fuera de cualquier transacción.
    // Los tamaños van en WebP (ver TAMANOS_IMAGEN): un TIFF no se vería en el navegador.
    for (const { name, width, formatOptions } of TAMANOS_IMAGEN) {
      const { data, info } = await decodificar(() =>
        sharp(bytes, opciones)
          .rotate()
          .resize({ width, withoutEnlargement: true })
          .webp(formatOptions.options)
          .toBuffer({ resolveWithObject: true }),
      )
      const base = nombre.slice(0, nombre.lastIndexOf('.'))
      const filename = `${base}-${name}.${formatOptions.format}`
      await guardarVerificado(filename, data, 'image/webp')
      sizes[name] = {
        filename,
        width: info.width,
        height: info.height,
        filesize: data.length,
        mimeType: 'image/webp',
      }
    }
    const previa = await decodificar(() =>
      sharp(bytes, opciones)
        .rotate()
        .resize(16, 16, { fit: 'inside' })
        .jpeg({ quality: 60 })
        .toBuffer(),
    )
    return {
      filename: nombre,
      mimeType: tipo,
      filesize: bytes.length,
      width: meta.width!,
      height: meta.height!,
      sizes,
      sha256: originalHash,
      vistaPrevia: `data:image/jpeg;base64,${previa.toString('base64')}`,
    }
  } catch (error) {
    // Solo claves nuevas generadas por el servidor para esta finalización.
    const limpieza = await Promise.allSettled(escritos.map((clave) => almacen.borrar(clave)))
    for (const resultado of limpieza)
      if (resultado.status === 'rejected') alFallarLimpieza(resultado.reason)
    throw error
  } finally {
    // La limpieza periódica también recoge recreaciones con firmas aún vigentes.
    try {
      await almacen.borrar(temporal)
    } catch (error) {
      // No ocultar la causa original. La fila conserva el reintento de limpieza.
      alFallarLimpieza(error)
    }
  }
}
