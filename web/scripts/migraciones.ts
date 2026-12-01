import dotenv from 'dotenv'
import pg from 'pg'
import { migrations } from '../src/migrations'
import {
  comprobarMigraciones,
  conBloqueoMigraciones,
  validarConexionMigraciones,
} from '../src/lib/control-migraciones'

const modo = process.argv[2]
if (modo !== 'comprobar' && modo !== 'aplicar') throw new Error('Usar comprobar o aplicar.')
// Misma prioridad de archivos de producción que Next; las variables del proceso ganan.
dotenv.config({ path: ['.env.production.local', '.env.local', '.env.production', '.env'] })
const connectionString =
  modo === 'aplicar'
    ? validarConexionMigraciones(process.env.DATABASE_URL)
    : process.env.DATABASE_URL
if (!connectionString) throw new Error('Falta DATABASE_URL.')
const cliente = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 })
// Una pérdida de sesión libera el advisory lock: abortar, nunca seguir migrando sin él.
cliente.on('error', () => {
  console.error('Se perdió la conexión de control de migraciones. Operación cancelada.')
  process.exit(1)
})

try {
  await cliente.connect()
  const query = (sql: string) => cliente.query(sql)
  if (modo === 'comprobar') {
    await comprobarMigraciones(
      query,
      migrations.map((m) => m.name),
    )
    console.log('Historial de migraciones al día.')
  } else {
    await conBloqueoMigraciones(query, async () => {
      // Nunca iniciar push ni prompts interactivos en un despliegue.
      const tabla = await query(`SELECT to_regclass('public.payload_migrations') AS existe`)
      if (tabla.rows[0]?.existe) {
        const dev = await query('SELECT 1 FROM public.payload_migrations WHERE batch = -1 LIMIT 1')
        if (dev.rows.length)
          throw new Error('La base recibió push de desarrollo; requiere revisión manual.')
      }
      process.env.PAYLOAD_DB_PUSH = 'false'
      process.env.PAYLOAD_MIGRATING = 'true'
      // Payload debe terminar de cargar antes del config para evitar un ciclo ESM.
      const { getPayload } = await import('payload')
      const { default: config } = await import('../src/payload.config')
      const payload = await getPayload({ config, disableOnInit: true })
      try {
        await payload.db.migrate()
        await comprobarMigraciones(
          query,
          migrations.map((m) => m.name),
        )
      } finally {
        await payload.db.pool.end()
      }
    })
  }
} catch (error) {
  // No imprimir URLs/credenciales ni la configuración del cliente.
  console.error(error instanceof Error ? error.message : 'Falló el control de migraciones.')
  process.exitCode = 1
} finally {
  await cliente.end()
}
