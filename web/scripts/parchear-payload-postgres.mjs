import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Backport de https://github.com/payloadcms/payload/pull/17831 para 3.91.0.
// Fallar ante otra versión/contenido obliga a revisar y retirar el parche cuando
// Payload publique la corrección en la rama que usamos.
const entry = import.meta.resolve('@payloadcms/db-postgres')
const archivo = fileURLToPath(new URL('./connect.js', entry))
const paquete = JSON.parse(readFileSync(new URL('../package.json', entry), 'utf8'))
const originalHash = '696a0071e054d5771c457d3962622995a0c694af96e7e9f268ac21accd7a84e9'
const antes = '    });\n};\nexport const connect ='
const despues = '    });\n    result.release();\n};\nexport const connect ='
const contenido = readFileSync(archivo, 'utf8')
const original = contenido.replace(despues, antes)
const hash = createHash('sha256').update(original).digest('hex')

if (paquete.version !== '3.91.0' || hash !== originalHash) {
  throw new Error(
    'Revisar el parche de conexiones de @payloadcms/db-postgres: versión o contenido inesperado.',
  )
}

if (contenido === original) {
  writeFileSync(archivo, original.replace(antes, despues))
}
console.log('Parche de liberación de conexión de Payload 3.91.0 verificado.')
