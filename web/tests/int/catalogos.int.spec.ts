// @vitest-environment node
import { randomBytes } from 'crypto'
import {
  createLocalReq,
  getPayload,
  type Endpoint,
  type Payload,
  type PayloadRequest,
} from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { respuestaDeError } from '@/lib/mensajes-error'
import type { User } from '@/payload-types'

// Catálogos de INBAL-284: la obra guarda la relación y una copia del nombre que el
// término mantiene al día. INBAL-326: desactivar conserva las fichas; sustituir es aparte.
let payload: Payload
const sufijo = randomBytes(3).toString('hex')
const base = Math.floor(1000 + Math.random() * 8000)
let n = 0
const terminos: number[] = []
const obras: number[] = []
const usuarios: number[] = []
const rest = { payloadAPI: 'REST' } as Partial<PayloadRequest>

const termino = async (nombre: string) => {
  const t = await payload.create({
    collection: 'tecnicas',
    data: { clave: `TEC-INT-${sufijo}-${terminos.length}`, nombre: `${nombre} ${sufijo}` },
  })
  terminos.push(t.id)
  return t
}

const datosObra = (tecnicaCat: number) => ({
  sigropam: `98${base}${n++}`,
  titulo: `Prueba catálogo ${sufijo}`,
  autor: 'Prueba',
  fechaTexto: '1940',
  disciplina: 'Pintura',
  museo: 'MAM',
  derechos: 'libre' as const,
  publicada: false,
  tecnicaCat,
})

const crearObra = async (tecnicaCat: number, extra: Record<string, unknown> = {}) => {
  const obra = await payload.create({
    collection: 'obras',
    data: { ...datosObra(tecnicaCat), ...extra },
  })
  obras.push(obra.id)
  return obra
}

const crearUsuario = async (rol: 'admin' | 'editor') => {
  const u = await payload.create({
    collection: 'users',
    data: {
      email: `int-326-${rol}-${sufijo}-${randomBytes(2).toString('hex')}@coleccion-inbal.test`,
      password: randomBytes(16).toString('hex'),
      rol,
      ...(rol === 'editor' ? { acervo: 'MAM' } : {}),
    } as never,
    overrideAccess: true,
  })
  usuarios.push(u.id)
  return u as User
}

async function llamar(usuario: User | null, ruta: string, id: number, datos?: unknown) {
  const endpoints = payload.collections.tecnicas.config.endpoints as Endpoint[]
  const endpoint = endpoints.find((e) => e.path === ruta)!
  const req = await createLocalReq(
    { user: usuario ? ({ ...usuario, collection: 'users' } as never) : undefined },
    payload,
  )
  req.routeParams = { id: String(id) }
  req.json = async () => datos
  const r = await endpoint.handler(req)
  return { status: r.status, json: (await r.json()) as Record<string, unknown> }
}

const tecnicaDe = (id: number) =>
  payload.findByID({ collection: 'obras', id, depth: 0, trash: true })

describe('Catálogos', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    if (obras.length)
      await payload.delete({ collection: 'obras', where: { id: { in: obras } }, trash: true })
    await payload.db.deleteMany({ collection: 'bitacora', where: { obra: { in: obras } } })
    await payload.delete({ collection: 'tecnicas', where: { id: { in: terminos } } })
    await payload.delete({
      collection: 'users',
      where: { id: { in: usuarios } },
      overrideAccess: true,
    })
  })

  it('copia el nombre a la obra y lo corrige en todas', async () => {
    const oleo = await termino('Óleo de prueba')
    const obra = await crearObra(oleo.id)
    expect(obra.tecnica).toBe(oleo.nombre)
    expect(obra.busqueda).toContain('oleo de prueba')

    await payload.update({
      collection: 'tecnicas',
      id: oleo.id,
      data: { nombre: `Óleo corregido ${sufijo}` },
    })
    const actual = await tecnicaDe(obra.id)
    expect(actual.tecnica).toBe(`Óleo corregido ${sufijo}`)
    expect(actual.busqueda).toContain('oleo corregido')
  })

  it('desactivar conserva las fichas, deja guardarlas y no permite asignarlo a otras', async () => {
    const admin = await crearUsuario('admin')
    const valor = await termino('Temple')
    const otro = await termino('Acuarela')
    const vinculadas = [await crearObra(valor.id), await crearObra(valor.id)]
    const ajena = await crearObra(otro.id)

    // Número real de fichas que lo usan (el que muestra el aviso del panel).
    expect((await llamar(admin, '/:id/fichas', valor.id)).json).toEqual({ total: 2, papelera: 0 })
    expect((await llamar(null, '/:id/fichas', valor.id)).status).toBe(401)

    await payload.update({ collection: 'tecnicas', id: valor.id, data: { activo: false } })
    for (const o of vinculadas) {
      const actual = await tecnicaDe(o.id)
      expect(actual.tecnicaCat).toBe(valor.id)
      expect(actual.tecnica).toBe(valor.nombre)
    }

    // Editar otro campo de una ficha vinculada (como en el panel) no pide sustituirlo.
    const editada = await payload.update({
      collection: 'obras',
      id: vinculadas[0].id,
      data: { titulo: `Editada ${sufijo}`, tecnicaCat: valor.id },
      depth: 0,
      req: rest,
    })
    expect(editada).toMatchObject({
      titulo: `Editada ${sufijo}`,
      tecnicaCat: valor.id,
      tecnica: valor.nombre,
    })

    // Ni una ficha nueva ni una que cambia pueden recibir el valor inactivo.
    await expect(
      payload.create({ collection: 'obras', data: datosObra(valor.id), req: rest }),
    ).rejects.toThrow(/Técnica/)
    await expect(
      payload.update({
        collection: 'obras',
        id: ajena.id,
        data: { tecnicaCat: valor.id },
        req: rest,
      }),
    ).rejects.toThrow(/Técnica/)
    expect((await tecnicaDe(ajena.id)).tecnicaCat).toBe(otro.id)

    // Reactivar vuelve a permitirlo sin duplicar el valor ni tocar las fichas.
    await payload.update({ collection: 'tecnicas', id: valor.id, data: { activo: true } })
    const nueva = await payload.create({
      collection: 'obras',
      data: datosObra(valor.id),
      depth: 0,
      req: rest,
    })
    obras.push(nueva.id)
    expect(nueva.tecnicaCat).toBe(valor.id)
    expect(
      (await payload.count({ collection: 'tecnicas', where: { nombre: { equals: valor.nombre } } }))
        .totalDocs,
    ).toBe(1)
    expect((await tecnicaDe(vinculadas[1].id)).tecnicaCat).toBe(valor.id)
  })

  it('no elimina un valor con fichas, tampoco si están en la papelera', async () => {
    const valor = await termino('Gouache')
    const obra = await crearObra(valor.id)
    await expect(payload.delete({ collection: 'tecnicas', id: valor.id })).rejects.toThrow(
      'No se puede eliminar: este valor está asociado a 1 ficha de obra.',
    )
    await payload.update({
      collection: 'obras',
      id: obra.id,
      data: { deletedAt: new Date().toISOString() },
    })
    await expect(payload.delete({ collection: 'tecnicas', id: valor.id })).rejects.toThrow(
      '1 ficha de obra en la papelera',
    )
    expect((await tecnicaDe(obra.id)).tecnicaCat).toBe(valor.id)
  })

  it('sustituir es aparte: pide destino activo, mueve solo esas fichas y no desactiva', async () => {
    const admin = await crearUsuario('admin')
    const editor = await crearUsuario('editor')
    const duplicado = await termino('Oleo dup')
    const correcto = await termino('Óleo bueno')
    const inactivo = await termino('Óleo viejo')
    await payload.update({ collection: 'tecnicas', id: inactivo.id, data: { activo: false } })
    const fichas = [await crearObra(duplicado.id), await crearObra(duplicado.id)]
    const ajena = await crearObra(correcto.id)

    // Guardar el término con un destino elegido no mueve nada (ya no unifica al guardar).
    const guardado = await payload.update({
      collection: 'tecnicas',
      id: duplicado.id,
      data: { unificarCon: correcto.id },
    })
    expect(guardado.unificarCon).toBeNull()
    expect(guardado.activo).toBe(true)
    expect((await tecnicaDe(fichas[0].id)).tecnicaCat).toBe(duplicado.id)

    // Desactivar tampoco sustituye.
    await payload.update({ collection: 'tecnicas', id: duplicado.id, data: { activo: false } })
    expect((await tecnicaDe(fichas[0].id)).tecnicaCat).toBe(duplicado.id)

    expect(
      (await llamar(editor, '/:id/sustituir', duplicado.id, { destino: correcto.id })).status,
    ).toBe(403)
    expect(
      await llamar(admin, '/:id/sustituir', duplicado.id, { destino: inactivo.id }),
    ).toMatchObject({
      status: 400,
      json: { error: 'El valor que lo sustituye debe estar activo.' },
    })
    expect(
      (await llamar(admin, '/:id/sustituir', duplicado.id, { destino: duplicado.id })).status,
    ).toBe(400)
    expect((await llamar(admin, '/:id/sustituir', duplicado.id, {})).status).toBe(400)
    // Un destino de otro catálogo no existe en este.
    expect(
      (await llamar(admin, '/:id/sustituir', duplicado.id, { destino: 999999999 })).status,
    ).toBe(400)
    expect((await tecnicaDe(fichas[0].id)).tecnicaCat).toBe(duplicado.id)

    const r = await llamar(admin, '/:id/sustituir', duplicado.id, { destino: correcto.id })
    expect(r).toMatchObject({
      status: 200,
      json: { total: 2, origen: duplicado.nombre, destino: correcto.nombre },
    })
    for (const f of fichas) {
      const actual = await tecnicaDe(f.id)
      expect(actual.tecnicaCat).toBe(correcto.id)
      expect(actual.tecnica).toBe(correcto.nombre)
    }
    expect((await tecnicaDe(ajena.id)).tecnicaCat).toBe(correcto.id)
    const origen = await payload.findByID({ collection: 'tecnicas', id: duplicado.id, depth: 0 })
    expect(origen.activo).toBe(false)
    expect((await llamar(admin, '/:id/fichas', duplicado.id)).json).toEqual({
      total: 0,
      papelera: 0,
    })
    // Sin fichas ya se puede eliminar.
    await payload.delete({ collection: 'tecnicas', id: duplicado.id })
  })
  it('asignar un valor inactivo dice cuál es y de qué catálogo, también en una propuesta', async () => {
    const valor = await termino('Pastel')
    const activo = await termino('Carbón')
    await payload.update({ collection: 'tecnicas', id: valor.id, data: { activo: false } })
    const aviso = `«${valor.nombre}» está inactivo en el catálogo de técnicas: elige un valor activo.`
    const detalle = (e: { data?: { errors?: { path: string; message: string }[] } }) =>
      e?.data?.errors?.find((x) => x.path === 'tecnicaCat')?.message

    // Por la API (como el panel): ficha nueva y ficha que cambia.
    const nueva = await payload
      .create({ collection: 'obras', data: datosObra(valor.id), req: rest })
      .catch((e) => e)
    expect(detalle(nueva)).toBe(aviso)
    const ajena = await crearObra(activo.id)
    const cambio = await payload
      .update({ collection: 'obras', id: ajena.id, data: { tecnicaCat: valor.id }, req: rest })
      .catch((e) => e)
    expect(detalle(cambio)).toBe(aviso)

    // El editor en una obra publicada guarda una propuesta: tampoco puede proponerlo.
    const editor = await crearUsuario('editor')
    const publicada = await crearObra(activo.id, { publicada: true })
    const como = { user: { ...editor, collection: 'users' } as never, overrideAccess: false }
    const propuesta = await payload
      .update({ collection: 'obras', id: publicada.id, data: { tecnicaCat: valor.id }, ...como })
      .catch((e) => e)
    expect(propuesta).toMatchObject({ name: 'ValidationError' })
    expect(detalle(propuesta)).toBe(aviso)
    const sinCambio = await payload.findByID({
      collection: 'obras',
      id: publicada.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(sinCambio.propuesta ?? null).toBeNull()

    // Una publicada que ya lo tiene: el editor propone otros cambios sin sustituirlo.
    const conInactivo = await crearObra(valor.id, { publicada: true })
    const editada = await payload.update({
      collection: 'obras',
      id: conInactivo.id,
      data: { titulo: `Propuesta ${sufijo}`, tecnicaCat: valor.id },
      depth: 0,
      ...como,
    })
    expect(editada.tecnicaCat).toBe(valor.id)
  })

  it('el motivo de no poder eliminar llega tal cual en la respuesta de la API', async () => {
    const valor = await termino('Sanguina')
    await crearObra(valor.id)
    const error = await payload.delete({ collection: 'tecnicas', id: valor.id }).catch((e) => e)
    const motivo =
      'No se puede eliminar: este valor está asociado a 1 ficha de obra. Sustitúyelo en la ficha vinculada o desactívalo.'
    expect(error.message).toBe(motivo)
    // Aunque Payload pierda el mensaje (build), el afterError lo recupera del error.
    expect(
      respuestaDeError(error, { errors: [{ message: 'Something went wrong.' }] }, 'tecnicas')
        .errors?.[0]?.message,
    ).toBe(motivo)
  })
})
