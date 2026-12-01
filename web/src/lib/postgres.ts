import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'
import { postgresAdapter, type PostgresAdapterArgs } from '@payloadcms/db-postgres'
import { randomUUID } from 'node:crypto'

// Payload construye el pool durante db.connect(), antes de onInit y de las
// migraciones. Inyectar el driver permite registrarlo antes del primer release,
// también en las rutas de API y archivos, y una sola vez por pool.
class PoolConFluid extends pg.Pool {
  constructor(options?: pg.PoolConfig) {
    super(options)
    if (process.env.DB_POOL_DEBUG === 'true') {
      const poolId = randomUUID()
      const registrar = (evento: string) =>
        queueMicrotask(() =>
          console.info('postgres.pool', {
            poolId,
            evento,
            total: this.totalCount,
            idle: this.idleCount,
            waiting: this.waitingCount,
          }),
        )
      registrar('create')
      for (const evento of ['connect', 'acquire', 'release', 'remove'] as const) {
        this.on(evento, () => registrar(evento))
      }
    }
    // pg emite error si se corta una conexión ociosa; sin listener termina Node.
    this.on('error', (error: NodeJS.ErrnoException) => {
      console.error('Error en conexión ociosa de Postgres', { code: error.code ?? 'UNKNOWN' })
    })
    if (process.env.VERCEL && process.env.NEXT_PHASE !== 'phase-production-build') {
      attachDatabasePool(this)
    }
  }
}

export const pgConFluid: typeof pg = { ...pg, Pool: PoolConFluid }

export function postgresConFluid(args: PostgresAdapterArgs) {
  const base = postgresAdapter({ ...args, pg: pgConFluid })
  let reintentarDesde = 0
  return {
    ...base,
    init: ((options) => {
      const adapter = base.init(options)
      // 3.91 rechaza esta promesa sin argumento si falla la conexión inicial.
      // El error útil sigue propagándose por connect(); evitamos un rechazo huérfano.
      void adapter.initializing.catch(() => {})
      const conectar = adapter.connect!
      adapter.connect = async (connectOptions) => {
        if (Date.now() < reintentarDesde) {
          throw new Error('Postgres no disponible; reintentar en unos segundos.')
        }
        try {
          await conectar.call(adapter, connectOptions)
          reintentarDesde = 0
        } catch (error) {
          reintentarDesde = Date.now() + 5_000
          // getPayload descarta la inicialización fallida. No dejar su pool vivo.
          if (adapter.pool) await adapter.pool.end().catch(() => {})
          throw error
        }
      }
      return adapter
    }) satisfies typeof base.init,
  }
}
