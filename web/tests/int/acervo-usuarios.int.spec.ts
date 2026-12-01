// @vitest-environment node
// INBAL-325: un acervo recién guardado (sin obras y sin publicar) se puede asignar a un
// editor; la asignación va por la clave del acervo y el editor trabaja solo en él. Crea sus
// propios acervos, usuarios y obras y los borra al terminar.
import { randomBytes } from 'crypto'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { acervoDeUsuario } from '@/collections/Users'
import { opcionesDeAcervos } from '@/lib/claves-acervo'
import config from '@/payload.config'
import type { Acervo, User } from '@/payload-types'

let payload: Payload
const marca = randomBytes(3).toString('hex').toUpperCase()
const rest = { payloadAPI: 'REST' } as Partial<PayloadRequest>
const acervos: number[] = []
const usuarios: number[] = []
const obras: number[] = []

async function crearAcervo(nombre: string, extra: Partial<Acervo> = {}) {
  const a = await payload.create({
    collection: 'acervos',
    data: {
      nombre,
      siglas: `QA${marca}`,
      semblanza: 'Semblanza de prueba.',
      slug: `qa-325-${marca.toLowerCase()}-${acervos.length}`,
      publicada: false,
      ...extra,
    },
    overrideAccess: true,
  })
  acervos.push(a.id)
  return a
}

async function crearUsuario(rol: User['rol'], acervo: string | null) {
  const u = await payload.create({
    collection: 'users',
    data: {
      email: `int-325-${rol}-${marca}-${usuarios.length}@coleccion-inbal.test`.toLowerCase(),
      password: randomBytes(16).toString('hex'),
      rol,
      acervo,
    },
    overrideAccess: true,
    req: rest,
  })
  usuarios.push(u.id)
  return u
}

describe('Acervo de Usuarios desde el catálogo de Acervos', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // En una base vacía el primer usuario se vuelve administrador.
    await crearUsuario('admin', null)
  })

  afterAll(async () => {
    await payload.delete({ collection: 'obras', where: { id: { in: obras } }, trash: true })
    await payload.delete({ collection: 'users', where: { id: { in: usuarios } } })
    await payload.delete({ collection: 'acervos', where: { id: { in: acervos } } })
  })

  it('un acervo nuevo sin clave recibe una propia y aparece en el selector con su nombre', async () => {
    const nuevo = await crearAcervo('QA-PRUEBA Nuevo acervo')
    expect(nuevo.claveObras).toBe(`QA${marca}`)

    const { docs } = await payload.find({
      collection: 'acervos',
      pagination: false,
      depth: 0,
      sort: 'orden',
    })
    const opciones = opcionesDeAcervos(docs)
    expect(opciones.filter((o) => o.value === nuevo.claveObras)).toEqual([
      { value: nuevo.claveObras, label: 'QA-PRUEBA Nuevo acervo' },
    ])
    expect(new Set(opciones.map((o) => o.value)).size).toBe(opciones.length)

    // Con el nombre actualizado, el selector muestra el nuevo.
    await payload.update({
      collection: 'acervos',
      id: nuevo.id,
      data: { nombre: 'QA-PRUEBA Acervo renombrado' },
      overrideAccess: true,
    })
    const despues = await payload.find({ collection: 'acervos', pagination: false, depth: 0 })
    expect(opcionesDeAcervos(despues.docs).find((o) => o.value === nuevo.claveObras)?.label).toBe(
      'QA-PRUEBA Acervo renombrado',
    )
  })

  it('se asigna a un editor, persiste y solo le abre su acervo', async () => {
    const nuevo = await crearAcervo('QA-PRUEBA Asignable', { siglas: `QB${marca}` })
    const clave = nuevo.claveObras as string
    const editor = await crearUsuario('editor', clave)
    const leido = await payload.findByID({ collection: 'users', id: editor.id, depth: 0 })
    expect(leido.acervo).toBe(clave)

    // Crea una obra en su acervo nuevo; no en otro.
    const como = { user: { ...leido, collection: 'users' } as never, overrideAccess: false }
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: `325${Math.floor(100000 + Math.random() * 899999)}`,
        titulo: 'Obra de prueba 325',
        autor: 'Prueba',
        museo: clave,
      },
      ...como,
    })
    obras.push(obra.id)
    expect(obra.museo).toBe(clave)
    const ajena = await payload
      .create({
        collection: 'obras',
        data: { sigropam: `325${marca}`, titulo: 'Ajena', autor: 'Prueba', museo: `OTRO${marca}` },
        ...como,
      })
      .catch((e) => e)
    expect(ajena).toMatchObject({ status: 403 })

    // Que el acervo exista en el selector no abre nada a otros editores.
    // Otro acervo propio de la prueba: en el CI no hay semillas (ni MAM ni los demás).
    const vecino = await crearAcervo('QA-PRUEBA Vecino', { siglas: `QV${marca}` })
    const otro = await crearUsuario('editor', vecino.claveObras ?? null)
    const vistas = await payload.find({
      collection: 'obras',
      where: { museo: { equals: clave } },
      user: { ...otro, collection: 'users' } as never,
      overrideAccess: false,
    })
    expect(vistas.totalDocs).toBe(0)
  })

  it('al editar a un usuario existente se le puede reasignar al acervo nuevo', async () => {
    const nuevo = await crearAcervo('QA-PRUEBA Reasignado', { siglas: `QC${marca}` })
    const anterior = await crearAcervo('QA-PRUEBA Anterior', { siglas: `QR${marca}` })
    const responsable = await crearUsuario('responsable', anterior.claveObras ?? null)
    const editado = await payload.update({
      collection: 'users',
      id: responsable.id,
      data: { acervo: nuevo.claveObras },
      overrideAccess: true,
      req: rest,
    })
    expect(editado.acervo).toBe(nuevo.claveObras)
  })

  it('valida contra el catálogo y conserva la asignación que ya tenía', async () => {
    const req = { ...rest, payload } as unknown as PayloadRequest
    const opciones = { req } as unknown as Parameters<typeof acervoDeUsuario>[1]
    const nuevo = await crearAcervo('QA-PRUEBA Validado', { siglas: `QD${marca}` })
    expect(await acervoDeUsuario(nuevo.claveObras, opciones)).toBe(true)
    expect(await acervoDeUsuario('*', opciones)).toBe(true)
    expect(await acervoDeUsuario(`NO${marca}`, opciones)).toBe(
      'Ese acervo no existe en la colección Acervos.',
    )
    expect(await acervoDeUsuario(`NO${marca}`, { ...opciones, previousValue: `NO${marca}` })).toBe(
      true,
    )
  })

  it('no deja cambiar la clave de un acervo que ya tiene usuarios', async () => {
    const nuevo = await crearAcervo('QA-PRUEBA Con usuarios', { siglas: `QE${marca}` })
    await crearUsuario('editor', nuevo.claveObras ?? null)
    const error = await payload
      .update({
        collection: 'acervos',
        id: nuevo.id,
        data: { claveObras: `QF${marca}` },
        overrideAccess: true,
      })
      .catch((e) => e)
    expect(error).toMatchObject({ name: 'ValidationError' })
    const leido = await payload.findByID({ collection: 'acervos', id: nuevo.id, depth: 0 })
    expect(leido.claveObras).toBe(`QE${marca}`)
  })
})
