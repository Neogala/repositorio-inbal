// @vitest-environment node
import { randomBytes } from 'crypto'
import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { ASUNTO_RECUPERAR } from '@/lib/correo-panel'

// INBAL-90: pedir recuperar la contraseña manda un correo en español con la liga para
// elegir otra. Sin Resend configurado Payload usa su adaptador de consola; aquí se
// intercepta el envío para revisar lo que saldría.
let payload: Payload
const email = `int-recuperar-${randomBytes(4).toString('hex')}@coleccion-inbal.test`

describe('Recuperar contraseña', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({
      collection: 'users',
      data: { email, password: randomBytes(16).toString('hex'), rol: 'editor', acervo: 'MAM' },
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    vi.restoreAllMocks()
    await payload.delete({
      collection: 'users',
      where: { email: { equals: email } },
      overrideAccess: true,
    })
  })

  it('manda el correo en español con la liga del ambiente', async () => {
    const enviar = vi.spyOn(payload.email, 'sendEmail').mockResolvedValue(undefined)
    const token = await payload.forgotPassword({ collection: 'users', data: { email } })
    expect(token).toBeTruthy()
    expect(enviar).toHaveBeenCalledTimes(1)
    const [mensaje] = enviar.mock.calls[0] as [{ to: string; subject: string; html: string }]
    expect(mensaje.to).toBe(email)
    expect(mensaje.subject).toBe(ASUNTO_RECUPERAR)
    expect(mensaje.html).toContain(`/admin/reset/${token}`)
    expect(mensaje.html).toContain('vence en una hora')
  })
})
