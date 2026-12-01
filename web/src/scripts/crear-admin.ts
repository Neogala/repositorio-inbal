/**
 * Crea el primer administrador del panel con una contraseña aleatoria.
 *
 * Uso:
 *   npm run crear:admin -- correo@dominio [Nombre completo]
 *
 * Correr al instalar, antes de abrir el sitio. En producción el panel no deja
 * crear el primer usuario desde el navegador (ver hooks de Users).
 * Solo funciona si todavía no hay usuarios; los demás se dan de alta en el panel.
 * La contraseña se muestra una sola vez y no se guarda en ningún archivo.
 */
import { randomBytes } from 'node:crypto'
import { getPayload } from 'payload'

import config from '../payload.config'

const [email, ...nombre] = process.argv.slice(2)
if (!email || !email.includes('@')) {
  console.error('Uso: npm run crear:admin -- correo@dominio [Nombre completo]')
  process.exit(1)
}

const payload = await getPayload({ config })
const { totalDocs } = await payload.count({ collection: 'users', overrideAccess: true })
if (totalDocs > 0) {
  console.error(`Ya hay ${totalDocs} usuario(s). Da de alta a los demás desde el panel.`)
  process.exit(1)
}

// 18 bytes en base64url: 24 caracteres, por encima del mínimo de 12.
const password = randomBytes(18).toString('base64url')
await payload.create({
  collection: 'users',
  data: { email, password, nombre: nombre.join(' ') || undefined, rol: 'admin', activo: true },
  overrideAccess: true,
})
console.log(`Administrador creado: ${email}`)
console.log(`Contraseña (cámbiala al entrar, no se vuelve a mostrar): ${password}`)
process.exit(0)
