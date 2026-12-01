import type { CollectionBeforeChangeHook } from 'payload'
import sharp from 'sharp'

// Versión diminuta de la imagen (unos 400 bytes) que se muestra difuminada mientras
// carga la real. Va como texto en la base para llegar con el HTML, sin otra petición.
export async function vistaPreviaDe(archivo: Buffer): Promise<string> {
  const jpg = await sharp(archivo)
    .rotate()
    .resize(16, 16, { fit: 'inside' })
    .jpeg({ quality: 60 })
    .toBuffer()
  return `data:image/jpeg;base64,${jpg.toString('base64')}`
}

// Si la imagen no se puede procesar, se sube igual: el sitio usa el esqueleto general.
export const vistaPreviaAlSubir: CollectionBeforeChangeHook = async ({ data, req }) => {
  if (!req.file?.data) return data
  try {
    return { ...data, vistaPrevia: await vistaPreviaDe(req.file.data) }
  } catch {
    return data
  }
}
