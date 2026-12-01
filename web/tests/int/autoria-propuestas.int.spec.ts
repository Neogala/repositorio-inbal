// @vitest-environment node
// INBAL-322: publicar u ocultar una obra no se apropia de la propuesta de otra persona, y el
// bloqueo de autoaprobación explica qué hizo quien no puede decidir. Contra Postgres real,
// con los cuatro roles. Crea sus propios usuarios y obras y los borra al terminar.
import { randomBytes } from 'crypto'
import { createLocalReq, getPayload, type Endpoint, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { Preparo } from '@/endpoints/historial-obra'
import { historialObra } from '@/endpoints/historial-obra'
import { revisionObra } from '@/endpoints/revision-obra'
import type { Obra, User } from '@/payload-types'

let payload: Payload
const marca = randomBytes(3).toString('hex')
const sigropams: string[] = []
const nuevoSigropam = () => {
  const s = `97${Math.floor(100000 + Math.random() * 899999)}`
  sigropams.push(s)
  return s
}

const usuarios: User[] = []
async function crearUsuario(rol: User['rol'], nombre: string, extra: Partial<User> = {}) {
  const u = await payload.create({
    collection: 'users',
    data: {
      email: `int-322-${rol}-${marca}-${randomBytes(2).toString('hex')}@coleccion-inbal.test`,
      password: randomBytes(16).toString('hex'),
      rol,
      nombre: `${nombre} ${marca}`,
      ...extra,
    },
    overrideAccess: true,
  })
  usuarios.push(u)
  return u
}

const como = (user: User) => ({ user, overrideAccess: false }) as const
const leer = (id: number) => payload.findByID({ collection: 'obras', id, depth: 0 })
const idDe = (v: unknown) => (v && typeof v === 'object' ? (v as { id: number }).id : v)

// Llama a un endpoint de obras como lo haría el panel.
async function llamar(endpoint: Endpoint, user: User, id: number, cuerpo?: object) {
  const req = await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)
  req.routeParams = { id }
  req.json = async () => cuerpo
  const r = await Promise.resolve(endpoint.handler(req)).catch(
    (e: { status?: number; message?: string }) =>
      Response.json({ error: e.message }, { status: e.status ?? 500 }),
  )
  return { status: r.status, json: await r.json() }
}
const decidir = (user: User, id: number, accion: string, motivo?: string) =>
  llamar(revisionObra, user, id, { accion, motivo }) as Promise<{
    status: number
    json: { error?: string; revision?: string }
  }>
const historial = async (user: User, id: number) =>
  (await llamar(historialObra, user, id)).json as {
    cambios: { accion: string; quien: string | null }[]
    prepararon: Preparo[]
  }

async function bitacora(id: number) {
  const { docs } = await payload.find({
    collection: 'bitacora',
    where: { obra: { equals: id } },
    sort: 'createdAt',
    overrideAccess: true,
  })
  return docs
}

// Obra aprobada y publicada, como la del reporte, con un título propuesto por el editor.
async function publicadaConPropuesta(): Promise<Obra> {
  const obra = await payload.create({
    collection: 'obras',
    data: {
      sigropam: nuevoSigropam(),
      titulo: 'Título publicado',
      autor: 'Prueba',
      museo: 'MAM',
      derechos: 'restringida',
      publicada: true,
      revision: 'aprobada',
    },
  })
  await payload.update({
    collection: 'obras',
    id: obra.id,
    data: { titulo: 'Título propuesto' },
    ...como(editor),
  })
  return leer(obra.id)
}

// Lo que manda el formulario del panel al guardar: la ficha completa como la ve quien guarda
// (contenidos y superadministrador ven lo publicado) con "Publicada en el sitio" cambiada.
async function guardarVisibilidad(user: User, id: number, publicada: boolean) {
  const actual = await payload.findByID({ collection: 'obras', id, depth: 0, ...como(user) })
  const { titulo, autor, museo, derechos, tecnica } = actual
  return payload.update({
    collection: 'obras',
    id,
    data: { titulo, autor, museo, derechos, tecnica, publicada },
    ...como(user),
  })
}

let superadmin: User
let contenidos: User
let responsable: User
let otroResponsable: User
let editor: User

describe('autoría de propuestas (INBAL-322)', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    superadmin = await crearUsuario('admin', 'Super')
    contenidos = await crearUsuario('contenidos', 'Contenidos')
    responsable = await crearUsuario('responsable', 'Responsable', { acervo: 'MAM' })
    otroResponsable = await crearUsuario('responsable', 'Otro responsable', { acervo: 'MAM' })
    editor = await crearUsuario('editor', 'Editor', { acervo: 'MAM' })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: sigropams } },
      overrideAccess: true,
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: {
        or: [{ sigropam: { in: sigropams } }, { usuario: { in: usuarios.map((u) => u.id) } }],
      },
    })
    await payload.delete({
      collection: 'users',
      where: { id: { in: usuarios.map((u) => u.id) } },
      overrideAccess: true,
    })
  })

  it('el superadministrador oculta sin quedarse con la propuesta del editor y luego la aprueba', async () => {
    const obra = await publicadaConPropuesta()
    expect(obra.revision).toBe('enviada')

    await guardarVisibilidad(superadmin, obra.id, false)
    const oculta = await leer(obra.id)
    expect(oculta).toMatchObject({ publicada: false, revision: 'enviada', titulo: 'Título publicado' })
    // Ocultar queda a su nombre, pero la propuesta sigue siendo del editor.
    expect(idDe(oculta.editadoPor)).toBe(superadmin.id)
    expect(oculta.revisionAutores).toEqual([{ id: editor.id, como: ['edito'] }])

    // El encabezado nombra al editor; el historial, al superadministrador como quien ocultó.
    const h = await historial(superadmin, obra.id)
    expect(h.prepararon).toEqual([{ nombre: editor.nombre, como: ['edito'] }])
    expect(h.cambios.slice(0, 2).map((c) => [c.accion, c.quien])).toEqual([
      ['Ocultó', superadmin.nombre],
      ['Envió a revisión', editor.nombre],
    ])

    // La bitácora: envío del editor, pendiente, y ocultamiento aparte del superadministrador.
    const antes = await bitacora(obra.id)
    expect(antes.map((d) => [d.accion, d.estado ?? null, idDe(d.usuario)])).toEqual([
      ['envio', 'pendiente', editor.id],
      ['oculto', null, superadmin.id],
    ])

    // Sigue sin poder aprobar su propio cambio quien lo propuso; el superadministrador sí.
    expect((await decidir(editor, obra.id, 'aprobar')).status).toBe(403)
    expect((await decidir(superadmin, obra.id, 'aprobar')).status).toBe(200)
    expect(await leer(obra.id)).toMatchObject({ titulo: 'Título propuesto', revision: 'aprobada' })
    const despues = await bitacora(obra.id)
    const envio = despues.find((d) => d.accion === 'envio')
    expect(envio).toMatchObject({ estado: 'aprobada' })
    expect(idDe(envio?.usuario)).toBe(editor.id)
    expect(idDe(envio?.decidio)).toBe(superadmin.id)
  })

  it('contenidos oculta y vuelve a publicar sin cambiar quién propuso; el responsable decide', async () => {
    const obra = await publicadaConPropuesta()
    await guardarVisibilidad(contenidos, obra.id, false)
    expect((await leer(obra.id)).revisionAutores).toEqual([{ id: editor.id, como: ['edito'] }])
    expect((await historial(responsable, obra.id)).prepararon).toEqual([
      { nombre: editor.nombre, como: ['edito'] },
    ])
    expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
    // Ya aprobada, contenidos la vuelve a publicar con el título aprobado.
    await guardarVisibilidad(contenidos, obra.id, true)
    expect(await leer(obra.id)).toMatchObject({ publicada: true, titulo: 'Título propuesto' })
    const acciones = (await bitacora(obra.id)).map((d) => [d.accion, idDe(d.usuario)])
    expect(acciones).toEqual([
      ['envio', editor.id],
      ['oculto', contenidos.id],
      ['publico', contenidos.id],
    ])
  })

  it('el superadministrador que propone en una obra oculta no aprueba lo suyo', async () => {
    const obra = await publicadaConPropuesta()
    await guardarVisibilidad(superadmin, obra.id, false)
    // Con la obra oculta, el superadministrador modifica la ficha: eso sí es participación.
    await payload.update({
      collection: 'obras',
      id: obra.id,
      data: { tecnica: 'Óleo' },
      ...como(superadmin),
    })
    const r = await decidir(superadmin, obra.id, 'aprobar')
    expect(r.status).toBe(403)
    expect(r.json.error).toMatch(/^Tú propusiste estos cambios\. Por eso no puedes aprobarla/)
    expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
  })

  it('la ficha creada por el responsable y modificada por el editor: la creación cuenta', async () => {
    const obra = await payload.create({
      collection: 'obras',
      data: { sigropam: nuevoSigropam(), titulo: 'Nueva', autor: 'Prueba', museo: 'MAM' },
      ...como(responsable),
    })
    await payload.update({
      collection: 'obras',
      id: obra.id,
      data: { tecnica: 'Grabado' },
      ...como(editor),
    })
    expect((await decidir(editor, obra.id, 'enviar')).status).toBe(200)
    expect((await leer(obra.id)).revisionAutores).toEqual([
      { id: responsable.id, como: ['creo'] },
      { id: editor.id, como: ['edito', 'envio'] },
    ])

    // El encabezado nombra a los dos con lo que hizo cada uno.
    expect((await historial(otroResponsable, obra.id)).prepararon).toEqual([
      { nombre: responsable.nombre, como: ['creo'] },
      { nombre: editor.nombre, como: ['edito', 'envio'] },
    ])

    // El responsable que la creó no la aprueba ni la devuelve, y el mensaje dice por qué.
    const propia = await decidir(responsable, obra.id, 'aprobar')
    expect(propia.status).toBe(403)
    expect(propia.json.error).toMatch(
      /^Tú creaste esta ficha\. Mientras la ficha no se apruebe por primera vez/,
    )
    expect((await decidir(responsable, obra.id, 'rechazar', 'No')).status).toBe(403)

    // Otro responsable del acervo la devuelve; al reenviarla siguen los dos como autores.
    expect((await decidir(otroResponsable, obra.id, 'rechazar', 'Falta la fecha')).status).toBe(
      200,
    )
    expect((await decidir(editor, obra.id, 'enviar')).status).toBe(200)
    expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(403)
    expect((await decidir(otroResponsable, obra.id, 'aprobar')).status).toBe(200)

    // Ya aprobada, la creación deja de contar: si el editor vuelve a cambiarla, el responsable
    // que la creó sí puede revisar ese cambio.
    await payload.update({
      collection: 'obras',
      id: obra.id,
      data: { tecnica: 'Dibujo' },
      ...como(editor),
    })
    expect((await leer(obra.id)).revisionAutores).toEqual([{ id: editor.id, como: ['edito'] }])
    expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
  })

  it('el editor no aprueba aunque nadie más haya tocado la propuesta', async () => {
    const obra = await publicadaConPropuesta()
    const r = await decidir(editor, obra.id, 'aprobar')
    expect(r.status).toBe(403)
    expect(r.json.error).toMatch(/responsable de su acervo/)
  })
})
