// Genera la vista difuminada de las imágenes que aún no la tienen. Se puede repetir: solo
// toca las que faltan. Lee la miniatura directo del almacenamiento (S3 en la nube, media/
// en local), así alcanza también las imágenes privadas.
import fs from 'node:fs'
import path from 'node:path'

import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getPayload } from 'payload'

import { vistaPreviaDe } from '../hooks/vista-previa'
import config from '../payload.config'

const bucket = process.env.S3_BUCKET
const s3 = bucket
  ? new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
      },
    })
  : null

async function leer(nombre: string, prefijo?: string | null): Promise<Buffer> {
  if (!s3) return fs.readFileSync(path.resolve('media', nombre))
  const Key = prefijo ? `${prefijo}/${nombre}` : nombre
  const { Body } = await s3.send(new GetObjectCommand({ Bucket: bucket, Key }))
  return Buffer.from(await Body!.transformToByteArray())
}

const payload = await getPayload({ config })
const { docs } = await payload.find({
  collection: 'media',
  where: { vistaPrevia: { exists: false } },
  limit: 0,
  depth: 0,
})

let hechas = 0
for (const m of docs) {
  try {
    const archivo = await leer(m.sizes?.miniatura?.filename ?? m.filename!, m.prefix)
    await payload.db.updateOne({
      collection: 'media',
      id: m.id,
      data: { vistaPrevia: await vistaPreviaDe(archivo) },
    })
    hechas++
  } catch (e) {
    console.warn(`Sin vista previa: ${m.filename} (${(e as Error).message})`)
  }
}
console.log(`Listo: ${hechas} de ${docs.length} imágenes.`)
process.exit(0)
