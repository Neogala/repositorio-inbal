import { describe, expect, it, vi } from 'vitest'

import {
  ExportacionDetenida,
  MAX_ARCHIVOS_ZIP,
  TAMANOS_PANEL,
  TAMANOS_SITIO,
  estadoInicial,
  exportarEnArchivos,
  fechaArchivo,
  nombreArchivo,
  planExportacion,
  type Lote,
} from '@/lib/exportar/partes'

// Reparto de la exportación a Excel en lotes y archivos (INBAL-327 y 328): ninguna ficha se
// pierde ni se duplica, y un corte se retoma donde quedó.
const lote = (desde: number, cantidad: number): Lote => ({
  obras: Array.from({ length: cantidad }, (_, i) => ({ id: String(desde + i) })),
})

describe('planExportacion', () => {
  it('cuenta archivos y lotes; con pocos archivos los junta en un .zip', () => {
    expect(planExportacion(245, { porLote: 100, porArchivo: 1000 })).toEqual({
      total: 245,
      archivos: 1,
      porArchivo: 1000,
      porLote: 100,
      lotes: 3,
      zip: false,
    })
    expect(planExportacion(2500, { porLote: 100, porArchivo: 1000 })).toMatchObject({
      archivos: 3,
      zip: true,
    })
    expect(
      planExportacion((MAX_ARCHIVOS_ZIP + 1) * 10, { porLote: 5, porArchivo: 10 }),
    ).toMatchObject({ archivos: MAX_ARCHIVOS_ZIP + 1, zip: false })
    expect(planExportacion(0, TAMANOS_PANEL.sinMiniaturas)).toMatchObject({ archivos: 0, lotes: 0 })
    // Los lotes caben en un archivo y los del sitio son más chicos.
    for (const t of [TAMANOS_PANEL, TAMANOS_SITIO])
      for (const { porLote, porArchivo } of Object.values(t)) expect(porArchivo % porLote).toBe(0)
    expect(TAMANOS_SITIO.conMiniaturas.porLote).toBeLessThan(TAMANOS_PANEL.conMiniaturas.porLote)
  })

  it('nombra las partes', () => {
    expect(nombreArchivo('obras', 1, 1)).toBe('obras.xlsx')
    expect(nombreArchivo('obras', 2, 12)).toBe('obras-parte-02-de-12.xlsx')
    expect(fechaArchivo(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(fechaArchivo()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('exportarEnArchivos', () => {
  const plan = planExportacion(25, { porLote: 4, porArchivo: 10 })

  it('pide cada posición una vez y arma un archivo por parte', async () => {
    const pedidos: [number, number][] = []
    const archivos: string[][] = []
    const avances: string[] = []
    const r = await exportarEnArchivos({
      plan,
      estado: estadoInicial(),
      pedirLote: async (desde, cantidad) => {
        pedidos.push([desde, cantidad])
        return lote(desde, cantidad)
      },
      armar: async (lotes) => {
        archivos.push(lotes.flatMap((l) => l.obras.map((o) => String(o.id))))
        return new ArrayBuffer(1)
      },
      entregar: vi.fn(),
      alAvanzar: (a) => avances.push(`${a.fase}:${a.archivo}/${a.archivos}:${a.hechas}`),
    })
    expect(r).toEqual({ exportadas: 25, incidencias: [] })
    expect(archivos.map((a) => a.length)).toEqual([10, 10, 5])
    expect(archivos.flat()).toEqual(Array.from({ length: 25 }, (_, i) => String(i)))
    expect(pedidos[0]).toEqual([0, 4])
    expect(pedidos[2]).toEqual([8, 2])
    expect(avances).toContain('archivo:3/3:25')
  })

  it('reintenta un lote que falla y, si sigue fallando, se retoma donde quedó', async () => {
    const estado = estadoInicial()
    const espera = vi.fn(async () => {})
    let fallas = 3
    const pedirLote = vi.fn(async (desde: number, cantidad: number) => {
      if (desde === 14 && fallas-- > 0) throw new Error('Sin conexión')
      return lote(desde, cantidad)
    })
    const armar = vi.fn(async () => new ArrayBuffer(1))
    const entregar = vi.fn()
    await expect(
      exportarEnArchivos({ plan, estado, pedirLote, armar, entregar, espera }),
    ).rejects.toThrow('Sin conexión')
    expect(espera).toHaveBeenCalledTimes(2)
    // El primer archivo ya se entregó; del segundo quedó el primer lote.
    expect(entregar).toHaveBeenCalledTimes(1)
    expect(estado).toMatchObject({ archivo: 1, hechas: 14 })
    const r = await exportarEnArchivos({ plan, estado, pedirLote, armar, entregar, espera })
    expect(r.exportadas).toBe(25)
    expect(entregar).toHaveBeenCalledTimes(3)
    const desdes = pedirLote.mock.calls.map((c) => c[0])
    // Cada posición se pidió con éxito una sola vez.
    expect(desdes.filter((d) => d === 10)).toHaveLength(1)
    expect(desdes.filter((d) => d === 14)).toHaveLength(4)
  })

  it('un lote incompleto se informa como incidencia y no se vuelve a pedir', async () => {
    const pedirLote = vi.fn(async (desde: number, cantidad: number) =>
      desde === 4
        ? { ...lote(desde, cantidad - 1), incidencias: [{ motivo: 'borrada' }] }
        : lote(desde, cantidad),
    )
    const r = await exportarEnArchivos({
      plan: planExportacion(8, { porLote: 4, porArchivo: 8 }),
      estado: estadoInicial(),
      pedirLote,
      armar: async () => new ArrayBuffer(1),
      entregar: () => {},
    })
    expect(r.exportadas).toBe(7)
    expect(r.incidencias.map((i) => i.motivo)).toEqual([
      'borrada',
      expect.stringMatching(/Se pidieron 4 fichas y llegaron 3/),
    ])
    expect(pedirLote).toHaveBeenCalledTimes(2)
  })

  it('cancelar detiene la exportación sin reintentar', async () => {
    const control = new AbortController()
    const pedirLote = vi.fn(async (desde: number, cantidad: number) => {
      if (desde === 4) {
        control.abort()
        throw new Error('abortada')
      }
      return lote(desde, cantidad)
    })
    await expect(
      exportarEnArchivos({
        plan,
        estado: estadoInicial(),
        pedirLote,
        armar: async () => new ArrayBuffer(1),
        entregar: () => {},
        senal: control.signal,
      }),
    ).rejects.toBeInstanceOf(ExportacionDetenida)
    expect(pedirLote).toHaveBeenCalledTimes(2)
  })

  it('espera entre reintentos con su temporizador por omisión', async () => {
    vi.useFakeTimers()
    try {
      let primera = true
      const p = exportarEnArchivos({
        plan: planExportacion(1, { porLote: 1, porArchivo: 1 }),
        estado: estadoInicial(),
        pedirLote: async (d, c) => {
          if (primera) {
            primera = false
            throw new Error('x')
          }
          return lote(d, c)
        },
        armar: async () => new ArrayBuffer(1),
        entregar: () => {},
      })
      await vi.advanceTimersByTimeAsync(1000)
      expect((await p).exportadas).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
