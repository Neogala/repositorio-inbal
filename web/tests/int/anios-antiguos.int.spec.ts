// @vitest-environment node
// INBAL-18: la base final trae obras antiguas (16393, "Siglo VIII", 700-799). La ficha acepta
// años desde el 1; el año 0 o negativo se sigue rechazando.
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getPayload, type Payload } from 'payload'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const sig = String(9_600_000 + Math.floor(Math.random() * 90_000))
const s = randomBytes(3).toString('hex')

describe('Años antiguos en la ficha de obra', () => {
  let payload: Payload
  const ficha = (extra: Record<string, unknown>) => ({
    sigropam: sig,
    titulo: `Pieza antigua ${s}`,
    autor: 'Prueba',
    fechaTexto: 'Siglo VIII',
    museo: 'MAM',
    ...extra,
  })

  beforeAll(async () => {
    vi.stubEnv('SLACK_WEBHOOK_URL', '')
    const { default: config } = await import('../../src/payload.config')
    payload = await getPayload({ config })
  })

  afterAll(async () => {
    await payload.delete({ collection: 'obras', where: { sigropam: { equals: sig } }, trash: true })
    await payload.db.pool.end()
    vi.unstubAllEnvs()
  })

  it('guarda una obra del siglo VIII y rechaza el año 0', async () => {
    await expect(
      payload.create({
        collection: 'obras',
        data: ficha({ anioInicio: 0, anioFin: 799 }) as never,
      }),
    ).rejects.toThrow()
    const o = await payload.create({
      collection: 'obras',
      data: ficha({ anioInicio: 700, anioFin: 799 }) as never,
    })
    expect([o.anioInicio, o.anioFin]).toEqual([700, 799])
  })
})
