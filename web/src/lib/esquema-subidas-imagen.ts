import { sql } from '@payloadcms/db-postgres/drizzle'
import {
  pgTable,
  uuid,
  integer,
  text,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
} from '@payloadcms/db-postgres/drizzle/pg-core'

// También se registra en Drizzle para que futuras migraciones no intenten borrar
// esta tabla operativa al no pertenecer a una colección del panel.
export const subidasImagen = pgTable(
  'subidas_imagen',
  {
    id: uuid('id').primaryKey(),
    usuario: integer('usuario').notNull(),
    nombre: text('nombre').notNull(),
    tipo: text('tipo').notNull(),
    tamano: integer('tamano').notNull(),
    estado: text('estado').notNull().default('pendiente'),
    manifiesto: jsonb('manifiesto'),
    mediaId: integer('media_id'),
    creado: timestamp('creado', { withTimezone: true }).notNull().defaultNow(),
    actualizado: timestamp('actualizado', { withTimezone: true }).notNull().defaultNow(),
  },
  (tabla) => [
    uniqueIndex('subidas_imagen_un_proceso')
      .on(sql`(true)`)
      .where(sql`${tabla.estado} = 'procesando'`),
    index('subidas_imagen_limpieza').on(tabla.actualizado),
  ],
)
