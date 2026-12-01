/**
 * Liga al catálogo de Periodos las obras cuya fecha de creación es un periodo del catálogo
 * (INBAL-356). La base final no trae columna de periodo: lo único que hay es la fecha, y a
 * veces es "Siglo XIX", "Novohispano" o "ca. Finales del siglo XVII". Un año suelto no se
 * convierte en siglo; eso lo decide el INBAL.
 *
 * Uso:
 *   npm run ligar:periodos -- [escribir] [limpiar]
 *
 *   escribir   guarda en la base; sin esta palabra solo cuenta lo que haría
 *   limpiar    además borra el "Periodo registrado" de las obras que siguen sin término
 *              (Arte Moderno, Arte Contemporáneo, Arte Colonial, Sin fecha: los que calculaba
 *              el importador viejo y no están en el catálogo)
 *
 *   Son palabras sueltas y no --opciones: `payload run` se come las opciones.
 *
 * Se puede correr las veces que haga falta: una obra que ya tiene periodo no se toca.
 */
import { sql } from '@payloadcms/db-postgres/drizzle'
import { getPayload } from 'payload'

import { avisarAlSitio } from '../lib/avisar-sitio'
import { indiceCatalogo, periodoDeFecha } from '../lib/importar/carga-obras'
import { drizzleDe } from '../lib/sql'
import config from '../payload.config'

const args = process.argv.slice(2)
const prueba = !args.includes('escribir')
const limpiar = args.includes('limpiar')

type Obra = { id: number; fecha_texto: string | null; periodo: string | null }

async function main() {
  console.log(prueba ? 'Prueba sin escribir (agrega "escribir" para guardar)' : 'Ligando periodos')
  const payload = await getPayload({ config })
  const db = drizzleDe(payload)

  const terminos = await db.execute(sql`
    SELECT t.id, t.nombre, t.activo, v.texto AS variante FROM periodos t
    LEFT JOIN periodos_variantes v ON v._parent_id = t.id ORDER BY t.id`)
  const indice = indiceCatalogo(
    terminos.rows as {
      id: number
      nombre: string
      activo: boolean | null
      variante: string | null
    }[],
  )
  const nombres = new Set((terminos.rows as { nombre: string }[]).map((t) => t.nombre))

  const { rows } = await db.execute(sql`
    SELECT id, fecha_texto, periodo FROM obras WHERE periodo_cat_id IS NULL ORDER BY id`)
  const obras = rows as Obra[]

  // Obras por término, para una sola actualización por periodo.
  const porTermino = new Map<number, { nombre: string; ids: number[] }>()
  const sinTermino = new Map<string, number>()
  const limpiarIds: number[] = []
  for (const o of obras) {
    const t = periodoDeFecha(o.fecha_texto, indice)
    if (t) {
      const g = porTermino.get(t.id) ?? { nombre: t.nombre, ids: [] }
      g.ids.push(o.id)
      porTermino.set(t.id, g)
      continue
    }
    if (o.periodo && !nombres.has(o.periodo)) {
      sinTermino.set(o.periodo, (sinTermino.get(o.periodo) ?? 0) + 1)
      limpiarIds.push(o.id)
    }
  }

  let ligadas = 0
  for (const [id, { nombre, ids }] of porTermino) {
    console.log(`  ${nombre}: ${ids.length}`)
    ligadas += ids.length
    if (prueba) continue
    // "periodo_cat_id IS NULL" otra vez: si alguien eligió un periodo mientras corría, gana.
    await db.execute(sql`
      UPDATE obras SET periodo_cat_id = ${id}, periodo = ${nombre}
      WHERE periodo_cat_id IS NULL AND id IN (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `,
      )})`)
  }
  console.log(
    `Obras sin periodo revisadas: ${obras.length}; ${prueba ? 'por ligar' : 'ligadas'}: ${ligadas}`,
  )

  if (sinTermino.size) {
    console.log(
      `Con un periodo que no está en el catálogo: ${limpiarIds.length} (${[...sinTermino]
        .map(([v, n]) => `${v} ${n}`)
        .join(', ')})`,
    )
    if (limpiar && !prueba && limpiarIds.length)
      await db.execute(sql`
        UPDATE obras SET periodo = NULL
        WHERE periodo_cat_id IS NULL AND id IN (${sql.join(
          limpiarIds.map((i) => sql`${i}`),
          sql`, `,
        )})`)
    console.log(
      limpiar
        ? `${prueba ? 'Se borraría' : 'Borrado'} su "Periodo registrado".`
        : 'Se quedan como están; con "limpiar" se borra ese texto.',
    )
  }

  if (!prueba) await avisarAlSitio()
  process.exit(0)
}

// `payload run` cierra el proceso al terminar de importar este módulo,
// así que hay que esperar aquí mismo.
try {
  await main()
} catch (err) {
  console.error((err as Error).message)
  process.exit(1)
}
