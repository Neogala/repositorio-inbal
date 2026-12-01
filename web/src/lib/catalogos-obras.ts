import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { textoBusqueda } from './busqueda-obras'
import { drizzleDe } from './sql'

// Cambios de un término que alcanzan a todas sus obras. Van en SQL y no obra por obra:
// un autor puede tener miles de obras. Recalcula el índice de búsqueda (el mismo texto que
// arma Obras.ts, con textoBusqueda) para que el buscador encuentre el nombre nuevo.

type Fila = {
  id: number
  titulo: string | null
  autor: string | null
  tecnica: string | null
  sigropam: string | null
  museo: string | null
}
type Termino = { id: number; nombre: string }

async function asignar(payload: Payload, campo: string, cuales: SQL, termino: Termino) {
  const db = drizzleDe(payload)
  const { rows } = await db.execute(sql`
    UPDATE obras SET ${sql.identifier(`${campo}_cat_id`)} = ${termino.id}, ${sql.identifier(campo)} = ${termino.nombre}
    WHERE ${cuales}
    RETURNING id, titulo, autor, tecnica, coalesce(clave_publica, sigropam) AS sigropam, museo`)
  const filas = rows as Fila[]
  if (!filas.length || (campo !== 'autor' && campo !== 'tecnica')) return filas.length
  const valores = filas.map(
    (f) => sql`(${f.id}::int, ${textoBusqueda({ ...f, clavePublica: f.sigropam })}::text)`,
  )
  await db.execute(sql`
    UPDATE obras SET busqueda = v.busqueda
    FROM (VALUES ${sql.join(valores, sql`, `)}) AS v(id, busqueda)
    WHERE obras.id = v.id`)
  return filas.length
}

// Corregir el nombre de un término.
export const renombrarEnObras = (payload: Payload, campo: string, id: number, nombre: string) =>
  asignar(payload, campo, sql`${sql.identifier(`${campo}_cat_id`)} = ${id}`, { id, nombre })

// Unificar un duplicado: sus obras pasan al término correcto.
export const moverObras = (payload: Payload, campo: string, desde: number, hacia: Termino) =>
  asignar(payload, campo, sql`${sql.identifier(`${campo}_cat_id`)} = ${desde}`, hacia)

// Ligar al catálogo las obras que aún tienen este valor escrito a mano.
export const ligarValor = (payload: Payload, campo: string, valor: string, termino: Termino) =>
  asignar(
    payload,
    campo,
    sql`${sql.identifier(`${campo}_cat_id`)} IS NULL AND ${sql.identifier(campo)} = ${valor}`,
    termino,
  )

// Fichas de obra ligadas a un término (INBAL-326): las vigentes y las de la papelera.
export async function contarFichas(payload: Payload, campo: string, id: number) {
  const { rows } = await drizzleDe(payload).execute(sql`
    SELECT count(*) FILTER (WHERE deleted_at IS NULL)::int AS total,
           count(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS papelera
    FROM obras WHERE ${sql.identifier(`${campo}_cat_id`)} = ${id}`)
  const fila = (rows[0] ?? {}) as { total?: number; papelera?: number }
  return { total: Number(fila.total ?? 0), papelera: Number(fila.papelera ?? 0) }
}

// Valores escritos que todavía no están ligados a un término, con cuántas obras los usan.
export async function valoresSinLigar(payload: Payload, campo: string) {
  const { rows } = await drizzleDe(payload).execute(sql`
    SELECT ${sql.identifier(campo)} AS valor, count(*)::int AS obras FROM obras
    WHERE deleted_at IS NULL AND ${sql.identifier(`${campo}_cat_id`)} IS NULL
      AND coalesce(${sql.identifier(campo)}, '') <> ''
    GROUP BY 1 ORDER BY 2 DESC, 1`)
  return rows as { valor: string; obras: number }[]
}
