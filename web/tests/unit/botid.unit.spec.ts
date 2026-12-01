import { afterEach, describe, expect, it, vi } from 'vitest'

const checkBotId = vi.fn()
vi.mock('botid/server', () => ({ checkBotId: () => checkBotId() }))

import { esBot } from '@/lib/botid'
import { RUTAS_BOTID } from '@/lib/botid-rutas'

describe('esBot', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    checkBotId.mockReset()
  })

  it('fuera de Vercel no consulta a BotID y deja pasar', async () => {
    vi.stubEnv('VERCEL', '')
    expect(await esBot()).toBe(false)
    expect(checkBotId).not.toHaveBeenCalled()
  })

  it('en Vercel responde lo que diga BotID', async () => {
    vi.stubEnv('VERCEL', '1')
    checkBotId.mockResolvedValueOnce({ isBot: true })
    expect(await esBot()).toBe(true)
    checkBotId.mockResolvedValueOnce({ isBot: false })
    expect(await esBot()).toBe(false)
  })

  it('si BotID falla, deja pasar', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    checkBotId.mockRejectedValueOnce(new Error('sin token OIDC'))
    expect(await esBot()).toBe(false)
  })
})

describe('RUTAS_BOTID', () => {
  it('protege el inicio de sesión, la recuperación, el contacto y la exportación', () => {
    expect(RUTAS_BOTID.map((r) => `${r.method} ${r.path}`)).toEqual([
      'POST /api/users/login',
      'POST /api/users/forgot-password',
      'POST /api/consultas/enviar',
      'GET /investigacion/exportar',
    ])
  })
})
