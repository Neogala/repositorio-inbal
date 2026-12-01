// @vitest-environment node
// jose (firma del JWT al iniciar sesión) falla con el Uint8Array de jsdom.
import { randomBytes } from 'crypto'
import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { errorDeContrasena } from '@/lib/contrasena'

let payload: Payload
const correo = () => `int-${randomBytes(4).toString('hex')}@coleccion-inbal.test`
const contrasena = () => randomBytes(16).toString('hex')
const creados: string[] = []

async function crear(
  email: string,
  password: string,
  rol: 'admin' | 'contenidos' | 'responsable' | 'editor' = 'editor',
  acervo: string | null = 'MAM',
) {
  creados.push(email)
  return payload.create({
    collection: 'users',
    data: { email, password, rol, acervo },
    overrideAccess: true,
  })
}

describe('Usuarios del panel', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // En una base vacía el primer usuario se vuelve administrador: uno de relleno
    // para que los editores de estas pruebas sigan siendo editores.
    await crear(correo(), contrasena(), 'admin')
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'users',
      where: { email: { in: creados } },
      overrideAccess: true,
    })
  })

  it('la regla de contraseñas pide al menos 12 caracteres', () => {
    expect(errorDeContrasena('corta')).toMatch(/12 caracteres/)
    expect(errorDeContrasena('suficientemente-larga')).toBeNull()
    expect(errorDeContrasena(undefined)).toBeNull()
  })

  it('no deja crear un usuario con contraseña corta', async () => {
    // El mensaje de cada campo viaja en data.errors; el panel lo muestra bajo el campo.
    const error = await crear(correo(), 'corta123').catch((e) => e)
    expect(error?.data?.errors?.[0]).toMatchObject({
      path: 'password',
      message: expect.stringMatching(/12 caracteres/),
    })
  })

  it('una cuenta desactivada no entra y pierde sus sesiones', async () => {
    const email = correo()
    const password = contrasena()
    const usuario = await crear(email, password)
    await payload.login({ collection: 'users', data: { email, password } })

    await payload.update({
      collection: 'users',
      id: usuario.id,
      data: { activo: false },
      overrideAccess: true,
    })
    const despues = await payload.findByID({
      collection: 'users',
      id: usuario.id,
      overrideAccess: true,
      showHiddenFields: true,
    })
    expect(despues.sessions ?? []).toHaveLength(0)
    const error = await payload
      .login({ collection: 'users', data: { email, password } })
      .catch((e) => e)
    expect(error?.message).toMatch(/desactivada/)
    // Con nombre y marcado como público, el build de producción muestra el mensaje
    // en lugar de "An unknown error occurred.".
    expect(error).toMatchObject({ name: 'APIError', status: 403, isPublic: true })

    await payload.update({
      collection: 'users',
      id: usuario.id,
      data: { activo: true },
      overrideAccess: true,
    })
    await expect(
      payload.login({ collection: 'users', data: { email, password } }),
    ).resolves.toHaveProperty('token')
  })

  it('un administrador no puede desactivar su propia cuenta', async () => {
    const admin = await crear(correo(), contrasena(), 'admin')
    const error = await payload
      .update({
        collection: 'users',
        id: admin.id,
        data: { activo: false },
        user: admin,
        overrideAccess: false,
      })
      .catch((e) => e)
    expect(error?.data?.errors?.[0]).toMatchObject({ path: 'activo' })
    const sigue = await payload.findByID({
      collection: 'users',
      id: admin.id,
      overrideAccess: true,
    })
    expect(sigue.activo).toBe(true)
  })

  it('nadie cambia su propio rol', async () => {
    const admin = await crear(correo(), contrasena(), 'admin')
    const error = await payload
      .update({
        collection: 'users',
        id: admin.id,
        data: { rol: 'editor' },
        user: admin,
        overrideAccess: false,
      })
      .catch((e) => e)
    expect(error?.data?.errors?.[0]).toMatchObject({ path: 'rol' })
  })

  it('solo un administrador desbloquea cuentas', async () => {
    const editor = await crear(correo(), contrasena())
    const admin = await crear(correo(), contrasena(), 'admin')
    const otro = await crear(correo(), contrasena())
    // Los tipos generados piden password, pero desbloquear solo usa el correo.
    const desbloquear = (quien: typeof editor) =>
      payload.unlock({
        collection: 'users',
        data: { email: otro.email, password: '' },
        req: { user: { ...quien, collection: 'users' } },
        overrideAccess: false,
      })
    const error = await desbloquear(editor).catch((e) => e)
    expect(error?.status).toBe(403)
    await expect(desbloquear(admin)).resolves.toBe(true)
  })

  it('bloquea la cuenta tras 5 intentos fallidos', async () => {
    const email = correo()
    const password = contrasena()
    await crear(email, password)
    for (let i = 0; i < 5; i++) {
      await expect(
        payload.login({ collection: 'users', data: { email, password: 'equivocada-123' } }),
      ).rejects.toThrow()
    }
    // Ya bloqueada, ni la contraseña correcta sirve.
    await expect(
      payload.login({ collection: 'users', data: { email, password } }),
    ).rejects.toThrow()
  })

  it('una cuenta bloqueada responde igual que una contraseña equivocada', async () => {
    const email = correo()
    const password = contrasena()
    await crear(email, password)
    const intentar = (p: string, e = email) =>
      payload.login({ collection: 'users', data: { email: e, password: p } }).catch((e) => e)
    const equivocada = await intentar('equivocada-123')
    const inexistente = await intentar('equivocada-123', correo())
    for (let i = 0; i < 5; i++) await intentar('equivocada-123')
    const bloqueada = await intentar(password)
    for (const error of [inexistente, bloqueada]) {
      expect(error?.status).toBe(equivocada?.status)
      expect(error?.message).toBe(equivocada?.message)
    }
  })

  it('no deja eliminar a quien tiene registros en las obras, sí a quien no', async () => {
    const admin = await crear(correo(), contrasena(), 'admin')
    const conRegistros = await crear(correo(), contrasena())
    const sinRegistros = await crear(correo(), contrasena())
    const sigropam = `99${Math.floor(1000 + Math.random() * 9000)}`
    const obra = await payload.create({
      collection: 'obras',
      data: { sigropam, titulo: 'Con autor', autor: 'Prueba', museo: 'MAM' },
      user: conRegistros,
    })
    try {
      await expect(
        payload.delete({ collection: 'users', id: conRegistros.id, user: admin }),
      ).rejects.toThrow('Desactiva su cuenta')
      await payload.delete({ collection: 'users', id: sinRegistros.id, user: admin })
      await expect(
        payload.findByID({ collection: 'users', id: conRegistros.id }),
      ).resolves.toBeTruthy()
    } finally {
      await payload.delete({ collection: 'obras', id: obra.id })
      await payload.db.deleteMany({ collection: 'bitacora', where: { sigropam: { equals: sigropam } } })
    }
  })
})
