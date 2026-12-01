import { EventEmitter } from 'node:events'
import { postgresAdapter } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import type pg from 'pg'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { attach } = vi.hoisted(() => ({ attach: vi.fn() }))
vi.mock('@vercel/functions', () => ({ attachDatabasePool: attach }))

import { pgConFluid, postgresConFluid } from '@/lib/postgres'

// Pool real de pg + transporte falso: nunca abre sockets ni lee credenciales.
class ClienteFalso extends EventEmitter {
  _queryable = true
  _ending = false
  connect(callback: (error?: Error) => void) {
    callback()
  }
  end() {
    this._ending = true
    this.emit('end')
  }
}

const pools: pg.Pool[] = []
afterEach(async () => {
  for (const pool of pools.splice(0)) await pool.end()
  vi.useRealTimers()
  attach.mockClear()
})

describe('pool de Payload en Fluid Compute', () => {
  it('propaga EMAXCONN sin dejar un rechazo de inicialización sin manejar', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    class ClienteRechazado extends ClienteFalso {
      connect(callback: (error?: Error) => void) {
        callback(new Error('EMAXCONN'))
      }
    }
    const factory = postgresConFluid({
      pool: {
        Client: ClienteRechazado as unknown as pg.PoolConfig['Client'],
      },
    })
    const adapter = factory.init({ payload: { logger: { error: vi.fn() } } as unknown as Payload })
    await expect(adapter.connect!()).rejects.toThrow('EMAXCONN')
    expect(adapter.pool.totalCount).toBe(0)
    // Vitest reportaría unhandledRejection si la promesa interna quedara huérfana.
    await new Promise((resolve) => setImmediate(resolve))
  })

  it('registra contadores sin exponer la configuración y maneja errores ociosos', async () => {
    vi.stubEnv('DB_POOL_DEBUG', 'true')
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const pool = new pgConFluid.Pool({ connectionString: 'postgres://localhost/test' })
    pools.push(pool)
    pool.emit('error', Object.assign(new Error('detalle privado'), { code: 'ECONNRESET' }))
    await Promise.resolve()
    expect(info).toHaveBeenCalledWith(
      'postgres.pool',
      expect.objectContaining({
        evento: 'create',
        total: 0,
        idle: 0,
        waiting: 0,
      }),
    )
    expect(JSON.stringify(info.mock.calls)).not.toContain('postgres://')
    expect(error).toHaveBeenCalledWith('Error en conexión ociosa de Postgres', {
      code: 'ECONNRESET',
    })
  })
  it('cierra el pool fallido y frena reintentos durante cinco segundos', async () => {
    vi.useFakeTimers()
    vi.stubEnv('NODE_ENV', 'production')
    const factory = postgresConFluid({
      pool: {
        max: 5,
        idleTimeoutMillis: 5_000,
        Client: ClienteFalso as unknown as pg.PoolConfig['Client'],
      },
    })
    const adapter = factory.init({ payload: {} as Payload })
    adapter.createExtensions = vi.fn().mockRejectedValue(new Error('Fallo simulado'))
    await expect(adapter.connect!()).rejects.toThrow('Fallo simulado')
    expect(adapter.pool.totalCount).toBe(0)
    const nuevo = factory.init({ payload: {} as Payload })
    await expect(nuevo.connect!()).rejects.toThrow('reintentar')
    expect(nuevo.pool).toBeUndefined()
    await vi.advanceTimersByTimeAsync(5_001)
    nuevo.createExtensions = vi.fn().mockResolvedValue(undefined)
    await nuevo.connect!()
    pools.push(nuevo.pool)
    expect(nuevo.pool.idleCount).toBe(1)
  })
  it('registra cada pool antes de usarlo, sin abrir conexiones al construirlo', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('NEXT_PHASE', '')
    const pool = new pgConFluid.Pool({ max: 5, idleTimeoutMillis: 5_000 })
    pools.push(pool)
    expect(attach).toHaveBeenCalledExactlyOnceWith(pool)
    expect(pool.totalCount).toBe(0)
  })

  it.each([
    ['', ''],
    ['1', 'phase-production-build'],
  ])('no registra pools fuera del runtime de Vercel (%s, %s)', (vercel, phase) => {
    vi.stubEnv('VERCEL', vercel)
    vi.stubEnv('NEXT_PHASE', phase)
    const pool = new pgConFluid.Pool()
    pools.push(pool)
    expect(attach).not.toHaveBeenCalled()
  })

  it('el adaptador instalado devuelve el cliente inicial y el timeout cierra la conexión', async () => {
    vi.useFakeTimers()
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('NEXT_PHASE', '')
    vi.stubEnv('PAYLOAD_DROP_DATABASE', 'false')
    const adapter = postgresAdapter({
      pg: pgConFluid,
      pool: {
        max: 5,
        idleTimeoutMillis: 5_000,
        Client: ClienteFalso as unknown as pg.PoolConfig['Client'],
      },
    }).init({ payload: {} as Payload })
    adapter.createExtensions = vi.fn().mockResolvedValue(undefined)

    await adapter.connect!()
    pools.push(adapter.pool)
    expect(attach).toHaveBeenCalledExactlyOnceWith(adapter.pool)
    expect(adapter.pool.totalCount).toBe(1)
    expect(adapter.pool.idleCount).toBe(1)
    expect(adapter.pool.waitingCount).toBe(0)

    // Todas las plazas siguen disponibles: la inicialización no consume una.
    const clients = await Promise.all(Array.from({ length: 5 }, () => adapter.pool.connect()))
    expect(adapter.pool.totalCount).toBe(5)
    for (const client of clients) client.release()
    await vi.advanceTimersByTimeAsync(5_001)
    expect(adapter.pool.totalCount).toBe(0)
  })
})
