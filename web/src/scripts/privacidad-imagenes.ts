/**
 * Pone al día la privacidad de las imágenes de obras con la regla de derechos vigente
 * (INBAL-336: solo "libre" y "autorizada" muestran imagen). La regla se aplica sola cada vez
 * que una obra se guarda; esto alcanza a las que ya estaban guardadas cuando cambió.
 *
 * Uso:
 *   npm run privacidad:imagenes             solo cuenta lo que cambiaría
 *   npm run privacidad:imagenes -- escribir  aplica el cambio
 *
 * Revisa las imágenes de las obras sin derechos validados (principal y galería) y las de
 * obras con derechos validados que hoy están privadas. Corrido contra la nube desde la Mac
 * no borra las copias de /_next/image que Vercel guarda hasta 24 h (ver privacidad-media.ts).
 */
import { createLocalReq, getPayload } from 'payload'

import { conDerechosDeImagen, sinDerechosDeImagen } from '../lib/derechos'
import { sincronizarPrivacidad } from '../hooks/privacidad-media'
import config from '../payload.config'

const escribir = process.argv.slice(2).includes('escribir')

const idDe = (m: unknown) =>
  m == null ? null : typeof m === 'object' ? ((m as { id?: number }).id ?? null) : Number(m)

async function main() {
  const payload = await getPayload({ config })
  const req = await createLocalReq({}, payload)

  const deObras = async (where: Parameters<typeof payload.find>[0]['where']) => {
    const { docs } = await payload.find({
      collection: 'obras',
      where: { and: [{ imagen: { exists: true } }, where!] },
      select: { imagen: true, galeria: true },
      pagination: false,
      depth: 0,
    })
    return new Set(
      docs
        .flatMap((o) => [o.imagen, ...((o.galeria as unknown[] | null) ?? [])])
        .map(idDe)
        .filter((id): id is number => id != null),
    )
  }

  const sinDerechos = await deObras(sinDerechosDeImagen)
  const conDerechos = await deObras(conDerechosDeImagen)
  const { docs: media } = await payload.find({
    collection: 'media',
    where: { id: { in: [...new Set([...sinDerechos, ...conDerechos])] } },
    select: { privada: true },
    pagination: false,
    depth: 0,
  })
  const privadas = new Set(media.filter((m) => m.privada).map((m) => m.id as number))

  // Una compartida entre obras la decide sincronizarPrivacidad (basta una que la muestre).
  const candidatas = [
    ...[...sinDerechos].filter((id) => !privadas.has(id)),
    ...[...conDerechos].filter((id) => privadas.has(id)),
  ]
  const unicas = [...new Set(candidatas)]
  console.log(
    `Imágenes de obras sin derechos validados: ${sinDerechos.size} (públicas hoy: ${
      [...sinDerechos].filter((id) => !privadas.has(id)).length
    }). Por revisar: ${unicas.length}.`,
  )
  if (!escribir) {
    console.log('Prueba sin escribir: agrega "escribir" para aplicar.')
    process.exit(0)
  }

  let cambiadas = 0
  for (const id of unicas) {
    const antes = privadas.has(id)
    await sincronizarPrivacidad(id, req)
    const despues = await payload.findByID({ collection: 'media', id, depth: 0 })
    if (Boolean(despues.privada) !== antes) cambiadas++
  }
  console.log(`Listo: ${cambiadas} imágenes cambiaron de privacidad.`)
  process.exit(0)
}

// `payload run` cierra el proceso al terminar de importar este módulo,
// así que hay que esperar aquí mismo.
try {
  await main()
} catch (err) {
  console.error(err)
  process.exit(1)
}
