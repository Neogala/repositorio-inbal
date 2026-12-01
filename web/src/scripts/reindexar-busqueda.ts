/**
 * Recalcula el campo de búsqueda sin acentos de todas las obras (también las de la papelera)
 * con el mismo texto que arma Obras.ts. Hace falta cuando cambia lo que entra al índice, como
 * el acervo en INBAL-337.
 *
 * Uso: npm run reindexar:busqueda
 *
 * Con ~59 mil obras ya no se pide cada ficha completa a Payload ni se guarda una por una:
 * se leen solo las columnas del índice y se escriben por lotes, solo las que cambian. Es
 * directo a la base: no es un cambio editorial, así que no genera versión ni toca updatedAt.
 * Correrlo otra vez no escribe nada.
 */
import { sql } from '@payloadcms/db-postgres/drizzle'
import { getPayload } from 'payload'

import config from '../payload.config'
import { cambiosDeBusqueda, type FilaBusqueda } from '../lib/busqueda-obras'
import { drizzleDe } from '../lib/sql'

const LOTE = 1000

const payload = await getPayload({ config })
const db = drizzleDe(payload)
const { rows } = await db.execute(sql`
  SELECT id, titulo, autor, tecnica, coalesce(clave_publica, sigropam) AS "clavePublica",
         museo, busqueda
  FROM obras ORDER BY id`)
const cambios = cambiosDeBusqueda(rows as FilaBusqueda[])
for (let i = 0; i < cambios.length; i += LOTE) {
  const valores = cambios.slice(i, i + LOTE).map((c) => sql`(${c.id}::int, ${c.busqueda}::text)`)
  await db.execute(sql`
    UPDATE obras SET busqueda = v.busqueda
    FROM (VALUES ${sql.join(valores, sql`, `)}) AS v(id, busqueda)
    WHERE obras.id = v.id`)
  console.log(`  ${Math.min(i + LOTE, cambios.length)} de ${cambios.length}`)
}
console.log(`Búsqueda recalculada: ${cambios.length} de ${rows.length} obras cambiaron`)
process.exit(0)
