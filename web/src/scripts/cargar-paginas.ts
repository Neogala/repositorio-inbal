// INBAL-37: carga o actualiza páginas de texto (Contenido > Páginas) desde archivos Markdown.
// Cada archivo <dirección>.md empieza con "# Título" y, opcional, una línea "> resumen".
// Las páginas nuevas quedan SIN publicar; las existentes conservan su estado de publicación.
//   npm run cargar:paginas -- <carpeta-con-md>
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { convertMarkdownToLexical, editorConfigFactory } from '@payloadcms/richtext-lexical'
import { getPayload } from 'payload'

import config from '../payload.config'

const carpeta = process.argv.find((a, i) => i > 1 && !a.startsWith('-'))
if (!carpeta) {
  console.error('Uso: npm run cargar:paginas -- <carpeta-con-md>')
  process.exit(1)
}

const payload = await getPayload({ config })
const editorConfig = await editorConfigFactory.default({ config: payload.config })

for (const archivo of readdirSync(carpeta)
  .filter((f) => f.endsWith('.md'))
  .sort()) {
  const slug = path.basename(archivo, '.md')
  const texto = readFileSync(path.join(carpeta, archivo), 'utf8').replace(/\r\n/g, '\n')
  const lineas = texto.split('\n')
  const titulo = lineas.shift()?.replace(/^#\s+/, '').trim()
  if (!titulo) throw new Error(`${archivo}: falta el título en la primera línea ("# Título").`)
  while (lineas[0]?.trim() === '') lineas.shift()
  const resumen = lineas[0]?.startsWith('> ') ? lineas.shift()!.slice(2).trim() : null
  const contenido = convertMarkdownToLexical({ editorConfig, markdown: lineas.join('\n').trim() })

  const { docs } = await payload.find({
    collection: 'paginas',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  })
  if (docs[0]) {
    await payload.update({
      collection: 'paginas',
      id: docs[0].id,
      data: { titulo, resumen, contenido },
      overrideAccess: true,
    })
    console.log(`Actualizada: /${slug} (${docs[0].publicada ? 'publicada' : 'sin publicar'})`)
  } else {
    await payload.create({
      collection: 'paginas',
      data: { slug, titulo, resumen, contenido, publicada: false },
      overrideAccess: true,
    })
    console.log(`Creada sin publicar: /${slug}`)
  }
}
process.exit(0)
