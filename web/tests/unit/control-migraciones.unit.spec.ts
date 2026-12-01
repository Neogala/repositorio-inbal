import { describe, expect, it, vi } from 'vitest'
import {
  comprobarMigraciones,
  conBloqueoMigraciones,
  validarConexionMigraciones,
} from '@/lib/control-migraciones'

describe('migraciones fuera del runtime', () => {
  it('rechaza la conexión transaccional y exige configuración', () => {
    expect(() => validarConexionMigraciones(undefined)).toThrow('Falta')
    expect(() => validarConexionMigraciones('valor-privado-invalido')).toThrow('URL válida')
    expect(() => validarConexionMigraciones('https://localhost')).toThrow('protocolo')
    expect(() => validarConexionMigraciones('postgres://localhost:6543/test')).toThrow('5432')
    expect(validarConexionMigraciones('postgres://localhost:5432/test')).toContain('5432')
  })
  it('impide compilar con esquema vacío, atrasado o con push de desarrollo', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ existe: null }] })
    await expect(comprobarMigraciones(query, ['inicial'])).rejects.toThrow('inicial')
    query
      .mockResolvedValueOnce({ rows: [{ existe: 'payload_migrations' }] })
      .mockResolvedValueOnce({ rows: [{ name: 'inicial', batch: 1 }] })
    await expect(comprobarMigraciones(query, ['inicial', 'segunda'])).rejects.toThrow('segunda')
    query
      .mockResolvedValueOnce({ rows: [{ existe: 'payload_migrations' }] })
      .mockResolvedValueOnce({ rows: [{ name: 'dev', batch: -1 }] })
    await expect(comprobarMigraciones(query, ['inicial'])).rejects.toThrow('push')
  })
  it('acepta el historial completo sin escribir en la base', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ existe: 'payload_migrations' }] })
      .mockResolvedValueOnce({ rows: [{ name: 'inicial', batch: 1 }] })
    await expect(comprobarMigraciones(query, ['inicial'])).resolves.toBeUndefined()
    expect(query.mock.calls.every(([sql]) => sql.startsWith('SELECT'))).toBe(true)
  })
  it('no ejecuta una segunda migración y libera el bloqueo incluso al fallar', async () => {
    const run = vi.fn().mockRejectedValue(new Error('fallo'))
    const query = vi.fn().mockResolvedValue({ rows: [{ adquirido: false }] })
    await expect(conBloqueoMigraciones(query, run)).rejects.toThrow('otra migración')
    expect(run).not.toHaveBeenCalled()
    query.mockResolvedValue({ rows: [{ adquirido: true }] })
    await expect(conBloqueoMigraciones(query, run)).rejects.toThrow('fallo')
    expect(query).toHaveBeenLastCalledWith('SELECT pg_advisory_unlock(193628, 1)')
    run.mockResolvedValue('ok')
    await expect(conBloqueoMigraciones(query, run)).resolves.toBe('ok')
  })
})
