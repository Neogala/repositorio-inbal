import {
  pgTable,
  uuid,
  integer,
  text,
  jsonb,
  timestamp,
  primaryKey,
  index,
} from '@payloadcms/db-postgres/drizzle/pg-core'

// Cargas de obras por Excel desde el panel (INBAL-294). Tablas operativas, como
// subidas_imagen: se registran en Drizzle para que las migraciones las conozcan. Cada fila
// del archivo se guarda validada; confirmar la carga solo aplica lo que se vio en la vista
// previa, por lotes cortos y sin transacciones largas.
export const importaciones = pgTable(
  'importaciones',
  {
    id: uuid('id').primaryKey(),
    usuario: integer('usuario').notNull(),
    usuarioNombre: text('usuario_nombre'),
    archivo: text('archivo').notNull(),
    hash: text('hash'),
    total: integer('total').notNull().default(0),
    // Campo -> encabezado tal como venía en el archivo, para los mensajes.
    columnas: jsonb('columnas'),
    // validando -> lista -> aplicando -> terminada; o cancelada.
    estado: text('estado').notNull().default('validando'),
    resultado: jsonb('resultado'),
    creado: timestamp('creado', { withTimezone: true }).notNull().defaultNow(),
    actualizado: timestamp('actualizado', { withTimezone: true }).notNull().defaultNow(),
    terminado: timestamp('terminado', { withTimezone: true }),
  },
  (t) => [
    index('importaciones_usuario_idx').on(t.usuario),
    index('importaciones_estado_idx').on(t.estado),
  ],
)

export const importacionesFilas = pgTable(
  'importaciones_filas',
  {
    importacion: uuid('importacion')
      .notNull()
      .references(() => importaciones.id, { onDelete: 'cascade' }),
    fila: integer('fila').notNull(),
    sigropam: text('sigropam'),
    titulo: text('titulo'),
    // nueva | actualizar | sin-cambios | omitida | error
    accion: text('accion').notNull(),
    obra: integer('obra'),
    escribir: jsonb('escribir'),
    cambios: jsonb('cambios'),
    errores: jsonb('errores'),
    avisos: jsonb('avisos'),
    // null (pendiente) | procesando | creada | actualizada | por-aprobar | sin-cambios | omitida | fallida
    resultado: text('resultado'),
    mensaje: text('mensaje'),
    intentos: integer('intentos').notNull().default(0),
    actualizado: timestamp('actualizado', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.importacion, t.fila] }),
    index('importaciones_filas_accion_idx').on(t.importacion, t.accion),
    index('importaciones_filas_sigropam_idx').on(t.importacion, t.sigropam),
  ],
)
