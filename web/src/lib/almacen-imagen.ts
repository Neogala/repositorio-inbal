import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { AlmacenImagen } from './finalizar-imagen'
import { DURACION_FIRMA_SEGUNDOS } from './limites-imagen'

let cliente: S3Client | undefined
function s3() {
  cliente ??= new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    },
    maxAttempts: 2,
  })
  return cliente
}
const bucket = () => process.env.S3_BUCKET!
export const claveTemporal = (id: string, nombre: string) => `inbal-temporales/${id}/${nombre}`
export const carpetaDefinitiva = (id: string) => `inbal-finales/${id}/`
export const almacenImagen: AlmacenImagen = {
  leer: async (Key) => {
    const objeto = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key }))
    if (!objeto.Body) throw new Error('No se encontró el archivo.')
    return objeto.Body as AsyncIterable<Uint8Array>
  },
  guardar: async (Key, Body, ContentType) => {
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key,
        Body,
        ContentType,
        CacheControl: 'private, no-store',
      }),
    )
  },
  borrar: async (Key) => {
    await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key }))
  },
}

export async function firmarTemporal(id: string, nombre: string, tipo: string, tamano: number) {
  return getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: claveTemporal(id, nombre),
      ContentType: tipo,
      ContentLength: tamano,
    }),
    {
      expiresIn: DURACION_FIRMA_SEGUNDOS,
      signableHeaders: new Set(['content-type', 'content-length']),
    },
  )
}

export async function borrarDefinitivos(id: string) {
  // El prefijo solo admite un UUID generado por el servidor, nunca uno enviado como ruta.
  const Prefix = carpetaDefinitiva(id)
  const objetos = await s3().send(
    new ListObjectsV2Command({ Bucket: bucket(), Prefix, MaxKeys: 20 }),
  )
  for (const objeto of objetos.Contents ?? [])
    if (objeto.Key) await almacenImagen.borrar(objeto.Key)
}
