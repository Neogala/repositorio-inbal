// Miniaturas de las exportaciones a Excel (INBAL-327 y 328). Solo en el servidor: se
// parte de la variante más pequeña que ya se generó al subir la imagen (nunca del
// original, salvo que no tenga variantes) y se reduce a un JPEG de máximo 150 × 150,
// sin recortar ni deformar. El original no se toca.
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { sanitizePrefix } from '@payloadcms/plugin-cloud-storage/utilities'

import { LADO_MINIATURA, type Miniatura } from './libro'

type Tamano = { filename?: string | null; width?: number | null; filesize?: number | null }

export type MediaExport = {
  id?: number
  filename?: string | null
  filesize?: number | null
  prefix?: string | null
  _objectKey?: string | null
  sizes?: Record<string, Tamano | undefined> | null
}

// Una imagen sin variantes (muy vieja) solo se reduce desde el original si es ligera.
export const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024
export const CONCURRENCIA_MINIATURAS = 6
const TIEMPO_IMAGEN_MS = 20_000

// Archivo del que sale la miniatura: la variante con menos ancho.
export function archivoMiniatura(m: MediaExport | null | undefined): string | null {
  if (!m) return null
  const variantes = Object.values(m.sizes ?? {})
    .filter((t): t is Tamano => Boolean(t?.filename))
    .sort((a, b) => (a.width ?? Infinity) - (b.width ?? Infinity))
  if (variantes.length) return variantes[0].filename!
  if (m.filename && (m.filesize ?? 0) <= MAX_ORIGINAL_BYTES) return m.filename
  return null
}

const seguro = (nombre: string) => !!nombre && !/[\\/]/.test(nombre) && !nombre.startsWith('.')

// Ruta del objeto en Storage: la carpeta (prefijo y, en la subida directa, su identificador)
// más el nombre, igual que el adaptador de Payload.
export function claveArchivo(m: MediaExport, nombre: string): string {
  const carpeta = [sanitizePrefix(m.prefix ?? ''), sanitizePrefix(m._objectKey ?? '')]
  return [...carpeta.filter(Boolean), nombre].join('/')
}

async function juntar(cuerpo: AsyncIterable<Uint8Array>) {
  const partes: Buffer[] = []
  for await (const p of cuerpo) partes.push(Buffer.from(p))
  return Buffer.concat(partes)
}

// Bytes de un archivo de la colección media: en la nube, de Supabase Storage; en local, del
// disco (media/ junto al proyecto).
export async function leerArchivoMedia(m: MediaExport, nombre: string): Promise<Buffer> {
  if (!seguro(nombre)) throw new Error('Nombre de archivo inválido.')
  if (process.env.S3_BUCKET) {
    const { almacenImagen } = await import('../almacen-imagen')
    return juntar(await almacenImagen.leer(claveArchivo(m, nombre)))
  }
  return readFile(path.resolve(process.cwd(), 'media', nombre))
}

export async function reducir(bytes: Buffer) {
  const { data, info } = await sharp(bytes, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({
      width: LADO_MINIATURA,
      height: LADO_MINIATURA,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer({ resolveWithObject: true })
  return { base64: data.toString('base64'), ancho: info.width, alto: info.height }
}

// Corre fn sobre cada elemento con a lo más `n` a la vez, conservando el orden.
export async function conLimite<T, R>(
  elementos: T[],
  n: number,
  fn: (e: T, i: number) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(elementos.length)
  let siguiente = 0
  const trabajador = async () => {
    while (siguiente < elementos.length) {
      const i = siguiente++
      resultados[i] = await fn(elementos[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, elementos.length)) }, trabajador))
  return resultados
}

const conTiempo = <T>(p: Promise<T>, ms: number) =>
  new Promise<T>((ok, mal) => {
    const t = setTimeout(() => mal(new Error('Tiempo agotado al leer la imagen.')), ms)
    p.then(
      (v) => (clearTimeout(t), ok(v)),
      (e) => (clearTimeout(t), mal(e)),
    )
  })

// Una miniatura por obra, en el mismo orden. null: la obra no tiene imagen que mostrar.
// Si la imagen existe pero no se pudo leer o procesar queda como 'fallo', nunca se omite.
export async function miniaturas(
  medias: (MediaExport | null | undefined)[],
  opciones: {
    leer?: (m: MediaExport, nombre: string) => Promise<Buffer>
    concurrencia?: number
    tiempoMs?: number
    alFallar?: (i: number, error: unknown) => void
  } = {},
): Promise<Miniatura[]> {
  const {
    leer = leerArchivoMedia,
    concurrencia = CONCURRENCIA_MINIATURAS,
    tiempoMs = TIEMPO_IMAGEN_MS,
    alFallar,
  } = opciones
  return conLimite(medias, concurrencia, async (m, i): Promise<Miniatura> => {
    if (!m) return { estado: 'sin' }
    const nombre = archivoMiniatura(m)
    try {
      if (!nombre) throw new Error('La imagen no tiene una variante reducida.')
      return { estado: 'ok', ...(await reducir(await conTiempo(leer(m, nombre), tiempoMs))) }
    } catch (e) {
      alFallar?.(i, e)
      return { estado: 'fallo' }
    }
  })
}
