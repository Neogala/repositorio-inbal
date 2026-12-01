// @vitest-environment node
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { conteos } from '@/endpoints/obras-panel'
import type { User } from '@/payload-types'

// INBAL-249: borrar manda a la papelera; desde ahí se restaura y lo vencido se borra solo.
let payload: Payload
const marca = randomBytes(3).toString('hex')
const base = 6_000_000 + Math.floor(Math.random() * 900_000)
const sig = (n: number) => String(base + n)
const usuarios: User[] = []
let admin: User
let editor: User
let contenidos: User

const usuario = async (rol: User['rol'], extra: Partial<User> = {}) => {
  const u = await payload.create({
    collection: 'users',
    data: {
      email: `${rol}-249-${marca}@coleccion-inbal.test`,
      password: randomBytes(16).toString('hex'),
      rol,
      ...extra,
    },
    overrideAccess: true,
  })
  usuarios.push(u)
  return u
}

const obra = (n: number, extra: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'obras',
    data: {
      sigropam: sig(n),
      titulo: `Papelera ${n} ${marca}`,
      autor: 'Prueba',
      fechaTexto: 'S/F',
      tecnica: 'Óleo',
      disciplina: 'Pintura',
      museo: 'MAM',
      derechos: 'libre',
      revision: 'aprobada',
      publicada: true,
      ...extra,
    },
  })

const como = (user: User) => ({ user, overrideAccess: false }) as const
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString()

describe('papelera', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // En una base vacía el primer usuario se vuelve administrador: primero uno de verdad.
    admin = await usuario('admin')
    editor = await usuario('editor', { acervo: 'MAM' })
    contenidos = await usuario('contenidos')
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3, 4].map(sig) } },
      trash: true,
      overrideAccess: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { sigropam: { in: [1, 2, 3, 4].map(sig) } },
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { usuario: { in: usuarios.map((u) => u.id) } },
    })
    await payload.delete({
      collection: 'users',
      where: { id: { in: usuarios.map((u) => u.id) } },
      overrideAccess: true,
    })
  })

  it('el superadministrador la manda a la papelera: se oculta y deja de contar', async () => {
    const o = await obra(1)
    // Solo quien puede borrar obras la manda a la papelera.
    await expect(
      payload.update({
        collection: 'obras',
        id: o.id,
        data: { deletedAt: new Date().toISOString() },
        ...como(editor),
      }),
    ).rejects.toThrow()
    // Filtra por la marca de esta prueba: otras pruebas crean obras al mismo tiempo.
    expect((await conteosDe(admin, marca)).estados.todas).toBe(1)

    await payload.update({
      collection: 'obras',
      id: o.id,
      data: { deletedAt: new Date().toISOString() },
      ...como(admin),
    })
    const enPapelera = await payload.findByID({ collection: 'obras', id: o.id, trash: true })
    expect(enPapelera.deletedAt).toBeTruthy()
    expect(enPapelera.publicada).toBe(false)
    // No aparece en las listas, ni para el público ni en los conteos del panel.
    const lista = await payload.find({
      collection: 'obras',
      where: { sigropam: { equals: sig(1) } },
      ...como(admin),
    })
    expect(lista.totalDocs).toBe(0)
    await expect(
      payload.findByID({ collection: 'obras', id: o.id, overrideAccess: false }),
    ).rejects.toThrow()
    expect((await conteosDe(admin, marca)).estados.todas).toBe(0)
    const bitacora = await payload.find({
      collection: 'bitacora',
      where: { sigropam: { equals: sig(1) } },
      sort: '-createdAt',
      limit: 1,
    })
    expect(bitacora.docs[0].accion).toBe('papelera')
  })

  it('se restaura oculta, para revisarla antes de publicarla', async () => {
    const { docs } = await payload.find({
      collection: 'obras',
      where: { sigropam: { equals: sig(1) } },
      trash: true,
    })
    await payload.update({
      collection: 'obras',
      id: docs[0].id,
      data: { deletedAt: null },
      trash: true,
      ...como(admin),
    })
    const restaurada = await payload.findByID({ collection: 'obras', id: docs[0].id })
    expect(restaurada.deletedAt ?? null).toBeNull()
    expect(restaurada.publicada).toBe(false)
    const bitacora = await payload.find({
      collection: 'bitacora',
      where: { sigropam: { equals: sig(1) } },
      sort: '-createdAt',
      limit: 1,
    })
    expect(bitacora.docs[0].accion).toBe('restauro')
  })

  it('al abrir la papelera se borra para siempre lo que lleva más de 30 días', async () => {
    const vieja = await obra(2)
    const reciente = await obra(3)
    // Como si llevaran 40 y 5 días en la papelera (directo en la base, sin hooks).
    await payload.db.updateOne({ collection: 'obras', id: vieja.id, data: { deletedAt: hace(40) } })
    await payload.db.updateOne({
      collection: 'obras',
      id: reciente.id,
      data: { deletedAt: hace(5) },
    })

    const papelera = await payload.find({
      collection: 'obras',
      where: { sigropam: { in: [sig(2), sig(3)] } },
      trash: true,
      ...como(admin),
    })
    expect(papelera.docs.map((d) => d.sigropam)).toEqual([sig(3)])
    await expect(
      payload.findByID({ collection: 'obras', id: vieja.id, trash: true }),
    ).rejects.toThrow()
    // El borrado definitivo queda en la bitácora.
    const borrado = await payload.find({
      collection: 'bitacora',
      where: { and: [{ sigropam: { equals: sig(2) } }, { accion: { equals: 'borro' } }] },
    })
    expect(borrado.totalDocs).toBe(1)
  })

  it('imágenes: contenidos las manda a la papelera y las restaura', async () => {
    const png = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
    const imagen = await payload.create({
      collection: 'media',
      overrideAccess: true,
      data: { alt: `Papelera ${marca}` },
      file: { data: png, mimetype: 'image/png', name: `papelera-${marca}.png`, size: png.length },
    })
    try {
      await payload.update({
        collection: 'media',
        id: imagen.id,
        data: { deletedAt: new Date().toISOString() },
        ...como(contenidos),
      })
      const visibles = await payload.find({
        collection: 'media',
        where: { id: { equals: imagen.id } },
      })
      expect(visibles.totalDocs).toBe(0)
      await payload.update({
        collection: 'media',
        id: imagen.id,
        data: { deletedAt: null },
        trash: true,
        ...como(contenidos),
      })
      expect((await payload.findByID({ collection: 'media', id: imagen.id })).id).toBe(imagen.id)
    } finally {
      await payload.delete({
        collection: 'media',
        id: imagen.id,
        trash: true,
        overrideAccess: true,
      })
    }
  })
})

async function conteosDe(user: User, q: string) {
  const req = await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)
  Object.assign(req, { searchParams: new URLSearchParams({ q }) })
  return (await (await conteos.handler(req)).json()) as { estados: { todas: number } }
}
