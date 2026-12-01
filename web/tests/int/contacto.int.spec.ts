import { randomBytes } from 'crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import config from '@/payload.config'
import type { User } from '@/payload-types'

// INBAL-309: el formulario de contacto guarda cada consulta, la manda al correo del acervo y
// no deja leer a nadie sin permiso ni los datos de los visitantes ni el correo del acervo.
let payload: Payload
const marca = randomBytes(3).toString('hex')
const slug = `prueba-309-${marca}`
let acervoId: number
const usuarios: User[] = []

async function enviar(
  datos: Record<string, unknown>,
  ip = `10.0.0.${Math.floor(Math.random() * 250)}`,
) {
  const req = await createLocalReq({}, payload)
  req.json = async () => datos
  ;(req as { headers: Headers }).headers = new Headers({ 'x-real-ip': ip })
  const ep = payload.collections.consultas.config.endpoints
  const endpoint = (ep || []).find((e) => e.path === '/enviar' && e.method === 'post')!
  const r = await endpoint.handler(req)
  return { status: r.status, json: (await r.json()) as Record<string, unknown> }
}

const consulta = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Ana Prueba',
  correo: `ana-${marca}@ejemplo.mx`,
  acervo: slug,
  obra: '13154',
  mensaje: `Consulta de prueba ${marca} sobre una obra.`,
  privacidad: true,
  abierto: Date.now() - 10_000,
  ...extra,
})

const guardadas = () =>
  payload.find({
    collection: 'consultas',
    where: { correo: { like: marca } },
    sort: 'createdAt',
    overrideAccess: true,
    pagination: false,
  })

describe('contacto con curadurías', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // En una base vacía el primer usuario se vuelve administrador: primero uno de verdad.
    usuarios.push(
      await payload.create({
        collection: 'users',
        data: {
          email: `a309-${marca}@coleccion-inbal.test`,
          password: randomBytes(16).toString('hex'),
          rol: 'admin',
        },
        overrideAccess: true,
      }),
    )
    const acervo = await payload.create({
      collection: 'acervos',
      data: {
        nombre: `Acervo de prueba ${marca}`,
        siglas: 'P309',
        semblanza: 'Prueba',
        slug,
        publicada: true,
        correoContacto: 'curaduria@ejemplo.mx, registro@ejemplo.mx',
      },
      overrideAccess: true,
    })
    acervoId = acervo.id
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.RESEND_API_KEY
    delete process.env.CONTACTO_REMITENTE
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'consultas',
      where: { correo: { like: marca } },
      overrideAccess: true,
    })
    await payload.delete({ collection: 'acervos', id: acervoId, overrideAccess: true })
    await payload.delete({
      collection: 'users',
      where: { id: { in: usuarios.map((u) => u.id) } },
      overrideAccess: true,
    })
  })

  it('guarda la consulta aunque no haya correo configurado para enviar', async () => {
    const r = await enviar(consulta())
    expect(r.status).toBe(200)
    expect(r.json.mensaje).toMatch(/Recibimos tu consulta/)
    const { docs } = await guardadas()
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      nombre: 'Ana Prueba',
      acervo: slug,
      acervoNombre: `Acervo de prueba ${marca}`,
      obra: '13154',
      estado: 'sin-envio',
      destino: 'curaduria@ejemplo.mx, registro@ejemplo.mx',
    })
  })

  it('con Resend configurado la manda al acervo con respuesta a quien escribe', async () => {
    process.env.RESEND_API_KEY = 'clave-de-prueba'
    process.env.CONTACTO_REMITENTE = 'Colección INBAL <consultas@ejemplo.mx>'
    const pedir = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }))
    vi.stubGlobal('fetch', pedir)
    const r = await enviar(consulta({ mensaje: `Segunda consulta ${marca} con correo.` }))
    expect(r.status).toBe(200)
    expect(pedir).toHaveBeenCalledTimes(1)
    const [url, init] = pedir.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(JSON.parse(init.body as string)).toMatchObject({
      to: ['curaduria@ejemplo.mx', 'registro@ejemplo.mx'],
      reply_to: `ana-${marca}@ejemplo.mx`,
    })
    const { docs } = await guardadas()
    expect(docs.at(-1)).toMatchObject({ estado: 'enviada', errorEnvio: null })
  })

  it('si el correo falla, la consulta queda guardada con el motivo', async () => {
    process.env.RESEND_API_KEY = 'clave-de-prueba'
    process.env.CONTACTO_REMITENTE = 'consultas@ejemplo.mx'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('dominio sin verificar', { status: 403 })),
    )
    const r = await enviar(consulta({ mensaje: `Tercera consulta ${marca} sin correo.` }))
    expect(r.status).toBe(200)
    const { docs } = await guardadas()
    expect(docs.at(-1)?.estado).toBe('fallo')
    expect(docs.at(-1)?.errorEnvio).toMatch(/403/)
  })

  it('rechaza campos inválidos con su motivo y no guarda', async () => {
    const antes = (await guardadas()).totalDocs
    const r = await enviar(consulta({ correo: 'mal', acervo: 'no-existe', privacidad: false }))
    expect(r.status).toBe(400)
    expect(Object.keys(r.json.errores as object).sort()).toEqual(['acervo', 'correo', 'privacidad'])
    expect((await guardadas()).totalDocs).toBe(antes)
  })

  it('a un envío automatizado le contesta igual pero no guarda nada', async () => {
    const antes = (await guardadas()).totalDocs
    expect((await enviar(consulta({ sitio: 'http://spam' }))).status).toBe(200)
    expect((await enviar(consulta({ abierto: Date.now() }))).status).toBe(200)
    expect((await guardadas()).totalDocs).toBe(antes)
  })

  it('limita las consultas por hora desde una misma conexión', async () => {
    const ip = `192.168.${Math.floor(Math.random() * 250)}.9`
    const estados: number[] = []
    for (let i = 0; i < 6; i++)
      estados.push(
        (await enviar(consulta({ mensaje: `Consulta repetida ${i} ${marca}.` }), ip)).status,
      )
    expect(estados).toEqual([200, 200, 200, 200, 200, 429])
  })

  it('nadie sin permiso lee las consultas ni el correo del acervo', async () => {
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `e309-${marca}@coleccion-inbal.test`,
        password: randomBytes(16).toString('hex'),
        rol: 'editor',
        acervo: '*',
      },
      overrideAccess: true,
    })
    usuarios.push(editor)
    // Hay consultas guardadas, pero sin sesión y como editor no se ve ninguna.
    expect((await guardadas()).totalDocs).toBeGreaterThan(0)
    const visibles = (user?: User) =>
      payload
        .find({ collection: 'consultas', overrideAccess: false, user, pagination: false })
        .then(
          (r) => r.totalDocs,
          () => 0,
        )
    expect(await visibles()).toBe(0)
    expect(editor.rol).toBe('editor')
    expect(await visibles(editor)).toBe(0)
    // El público ve el acervo pero no su correo ni la huella de la conexión.
    const publico = await payload.findByID({
      collection: 'acervos',
      id: acervoId,
      overrideAccess: false,
    })
    expect(publico.nombre).toBeDefined()
    expect(publico.correoContacto).toBeUndefined()
    const contenidos = await payload.create({
      collection: 'users',
      data: {
        email: `c309-${marca}@coleccion-inbal.test`,
        password: randomBytes(16).toString('hex'),
        rol: 'contenidos',
      },
      overrideAccess: true,
    })
    usuarios.push(contenidos)
    const vistas = await payload.find({
      collection: 'consultas',
      where: { correo: { like: marca } },
      overrideAccess: false,
      user: contenidos,
    })
    expect(vistas.totalDocs).toBeGreaterThan(0)
    expect(vistas.docs[0].huella).toBeUndefined()
    // Contenidos marca el estado pero no cambia lo que escribió el visitante.
    const id = vistas.docs[0].id
    await payload.update({
      collection: 'consultas',
      id,
      data: { estado: 'atendida', mensaje: 'cambiado' },
      overrideAccess: false,
      user: contenidos,
    })
    const despues = await payload.findByID({ collection: 'consultas', id, overrideAccess: true })
    expect(despues.estado).toBe('atendida')
    expect(despues.mensaje).not.toBe('cambiado')
  })
})
