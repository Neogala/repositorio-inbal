// @vitest-environment node
// Roles por acervo y permisos de aprobación y publicación (INBAL-292), contra Postgres real.
// Crea sus propios usuarios, obras e imagen y los borra al terminar.
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { conteos } from '@/endpoints/obras-panel'
import { revisionObra } from '@/endpoints/revision-obra'
import type { Media, Obra, User } from '@/payload-types'

let payload: Payload
const marca = randomBytes(3).toString('hex')
const correo = (rol: string) =>
  `int-292-${rol}-${marca}-${randomBytes(2).toString('hex')}@coleccion-inbal.test`
const sigropams: string[] = []
const nuevoSigropam = () => {
  const s = `98${Math.floor(100000 + Math.random() * 899999)}`
  sigropams.push(s)
  return s
}

type Rol = User['rol']
const usuarios: User[] = []
async function crearUsuario(rol: Rol, extra: Partial<User> = {}) {
  const u = await payload.create({
    collection: 'users',
    data: { email: correo(rol), password: randomBytes(16).toString('hex'), rol, ...extra },
    overrideAccess: true,
  })
  usuarios.push(u)
  return u
}

const como = (user: User) => ({ user, overrideAccess: false }) as const

function crearObra(museo: string, extra: Partial<Obra> = {}) {
  return payload.create({
    collection: 'obras',
    data: {
      sigropam: nuevoSigropam(),
      titulo: `Prueba 292 ${museo}`,
      autor: 'Prueba',
      museo,
      ...extra,
    },
  })
}
const leer = (id: number) => payload.findByID({ collection: 'obras', id, depth: 0 })

// Llama al endpoint de revisión como lo haría el panel.
async function decidir(user: User, id: number, accion: string, motivo?: string) {
  const req = await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)
  req.routeParams = { id }
  req.json = async () => ({ accion, motivo })
  // Por REST Payload convierte el error (p. ej. 404 de una obra fuera de su acervo) en respuesta.
  const r = await Promise.resolve(revisionObra.handler(req)).catch(
    (e: { status?: number; message?: string }) =>
      Response.json({ error: e.message }, { status: e.status ?? 500 }),
  )
  return { status: r.status, json: (await r.json()) as { error?: string; revision?: string } }
}

let superadmin: User
let contenidos: User
let responsable: User
let otroResponsable: User
let responsableMunal: User
let editor: User
let editorSinAcervo: User
let validador: User

describe('roles por acervo', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    superadmin = await crearUsuario('admin')
    contenidos = await crearUsuario('contenidos')
    responsable = await crearUsuario('responsable', { acervo: 'MAM' })
    otroResponsable = await crearUsuario('responsable', { acervo: 'MAM' })
    responsableMunal = await crearUsuario('responsable', { acervo: 'MUNAL' })
    editor = await crearUsuario('editor', { acervo: 'MAM' })
    editorSinAcervo = await crearUsuario('editor')
    validador = await crearUsuario('editor', { acervo: 'MAM', validaDerechos: true })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: sigropams } },
      overrideAccess: true,
    })
    const cuentas = usuarios.map((u) => u.email)
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: {
        or: [
          { sigropam: { in: sigropams } },
          { usuario: { in: usuarios.map((u) => u.id) } },
          { cuenta: { in: cuentas } },
        ],
      },
    })
    await payload.delete({
      collection: 'users',
      where: { id: { in: usuarios.map((u) => u.id) } },
      overrideAccess: true,
    })
  })

  it('al guardar, contenidos y superadministrador no conservan acervo', async () => {
    const c = await crearUsuario('contenidos', { acervo: 'MAM' })
    expect(c.acervo).toBeNull()
  })

  describe('alcance en la API', () => {
    it('editor y responsable solo leen obras de su acervo', async () => {
      const mam = await crearObra('MAM')
      const munal = await crearObra('MUNAL')
      for (const u of [editor, responsable]) {
        const { docs } = await payload.find({
          collection: 'obras',
          where: { sigropam: { in: [mam.sigropam, munal.sigropam] } },
          ...como(u),
        })
        expect(docs.map((d) => d.museo)).toEqual(['MAM'])
        await expect(
          payload.findByID({ collection: 'obras', id: munal.id, ...como(u) }),
        ).rejects.toThrow()
      }
      // Contenidos y superadministrador ven todo.
      for (const u of [contenidos, superadmin]) {
        const { totalDocs } = await payload.find({
          collection: 'obras',
          where: { sigropam: { in: [mam.sigropam, munal.sigropam] } },
          ...como(u),
        })
        expect(totalDocs).toBe(2)
      }
    })

    it('sin acervo no ve ninguna obra (antes veía todas)', async () => {
      await expect(
        payload.find({ collection: 'obras', ...como(editorSinAcervo) }),
      ).rejects.toThrow()
      await expect(
        payload.create({
          collection: 'obras',
          data: { sigropam: nuevoSigropam(), titulo: 'X', autor: 'X', museo: 'MAM' },
          ...como(editorSinAcervo),
        }),
      ).rejects.toThrow()
    })

    it('los conteos del panel también respetan el acervo', async () => {
      const req = await createLocalReq(
        { user: { ...editor, collection: 'users' } as never },
        payload,
      )
      Object.assign(req, { searchParams: new URLSearchParams() })
      const { acervos } = await (await conteos.handler(req)).json()
      expect(Object.keys(acervos).filter((k) => k && k !== 'MAM')).toEqual([])
      const sin = await createLocalReq(
        { user: { ...editorSinAcervo, collection: 'users' } as never },
        payload,
      )
      Object.assign(sin, { searchParams: new URLSearchParams() })
      expect((await (await conteos.handler(sin)).json()).estados.todas).toBe(0)
    })

    it('no crea en otro acervo ni pasa una obra a otro acervo', async () => {
      await expect(
        payload.create({
          collection: 'obras',
          data: { sigropam: nuevoSigropam(), titulo: 'X', autor: 'X', museo: 'MUNAL' },
          ...como(editor),
        }),
      ).rejects.toThrow()
      const obra = await crearObra('MAM')
      await expect(
        payload.update({
          collection: 'obras',
          id: obra.id,
          data: { museo: 'MUNAL' },
          ...como(editor),
        }),
      ).rejects.toThrow()
      // En lote tampoco: la obra de otro acervo queda fuera del filtro.
      const ajena = await crearObra('MUNAL')
      const lote = await payload.update({
        collection: 'obras',
        where: { id: { in: [obra.id, ajena.id] } },
        data: { tecnica: 'Óleo' },
        ...como(editor),
      })
      expect(lote.docs.map((d) => d.id)).toEqual([obra.id])
      expect((await leer(ajena.id)).tecnica).toBeFalsy()
    })

    it('solo el superadministrador borra obras', async () => {
      const obra = await crearObra('MAM')
      for (const u of [editor, responsable, contenidos]) {
        await expect(
          payload.delete({ collection: 'obras', id: obra.id, ...como(u) }),
        ).rejects.toThrow()
      }
      await payload.delete({ collection: 'obras', id: obra.id, ...como(superadmin) })
    })

    it('portada, textos y curadurías: contenidos sí, responsable y editor no', async () => {
      for (const u of [editor, responsable]) {
        await expect(
          payload.updateGlobal({ slug: 'sitio', data: {}, ...como(u) }),
        ).rejects.toThrow()
      }
      await expect(
        payload.updateGlobal({ slug: 'sitio', data: {}, ...como(contenidos) }),
      ).resolves.toBeTruthy()
    })

    it('usuarios y bitácora: solo el superadministrador', async () => {
      for (const u of [contenidos, responsable, editor]) {
        const { docs } = await payload.find({ collection: 'users', ...como(u) })
        expect(docs.map((d) => d.id)).toEqual([u.id])
        await expect(payload.find({ collection: 'bitacora', ...como(u) })).rejects.toThrow()
      }
      await expect(
        payload.find({ collection: 'bitacora', ...como(superadmin) }),
      ).resolves.toBeTruthy()
    })
  })

  describe('flujo de aprobación y publicación', () => {
    it('editor envía, responsable aprueba, contenidos publica', async () => {
      const obra = await payload.create({
        collection: 'obras',
        data: { sigropam: nuevoSigropam(), titulo: 'Flujo', autor: 'Prueba', museo: 'MAM' },
        ...como(editor),
      })
      // El editor no publica ni aprueba.
      await expect(
        payload.update({
          collection: 'obras',
          id: obra.id,
          data: { publicada: true },
          ...como(editor),
        }),
      ).rejects.toThrow()
      expect((await decidir(editor, obra.id, 'enviar')).status).toBe(200)
      expect((await decidir(editor, obra.id, 'aprobar')).status).toBe(403)
      // Contenidos no aprueba fichas ni publica lo que no está aprobado.
      expect((await decidir(contenidos, obra.id, 'aprobar')).status).toBe(403)
      await expect(
        payload.update({
          collection: 'obras',
          id: obra.id,
          data: { publicada: true },
          ...como(contenidos),
        }),
      ).rejects.toThrow()
      // El responsable de otro acervo no la ve.
      expect((await decidir(responsableMunal, obra.id, 'aprobar')).status).toBe(404)

      expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
      expect(await leer(obra.id)).toMatchObject({ revision: 'aprobada', publicada: false })

      // El responsable tampoco publica.
      await expect(
        payload.update({
          collection: 'obras',
          id: obra.id,
          data: { publicada: true },
          ...como(responsable),
        }),
      ).rejects.toThrow()
      // Con los derechos por confirmar tampoco se publica (INBAL-314): primero los valida
      // quien tiene ese permiso, y eso no la regresa a revisión.
      await expect(
        payload.update({
          collection: 'obras',
          id: obra.id,
          data: { publicada: true },
          ...como(contenidos),
        }),
      ).rejects.toThrow(/Derechos de imagen/)
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { derechos: 'autorizada' },
        ...como(validador),
      })
      expect(await leer(obra.id)).toMatchObject({ revision: 'aprobada', derechos: 'autorizada' })
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { publicada: true },
        ...como(contenidos),
      })
      expect((await leer(obra.id)).publicada).toBe(true)
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { publicada: false },
        ...como(contenidos),
      })
      expect((await leer(obra.id)).publicada).toBe(false)

      // Bitácora: envío decidido por el responsable, publicación y ocultamiento por contenidos.
      const { docs } = await payload.find({
        collection: 'bitacora',
        where: { obra: { equals: obra.id } },
        sort: 'createdAt',
        overrideAccess: true,
      })
      const envio = docs.find((d) => d.accion === 'envio')
      expect(envio).toMatchObject({ estado: 'aprobada', usuario: { id: editor.id } })
      expect(typeof envio?.decidio === 'object' ? envio?.decidio?.id : envio?.decidio).toBe(
        responsable.id,
      )
      expect(envio?.decidioEn).toBeTruthy()
      expect(
        docs.filter((d) => ['publico', 'oculto'].includes(d.accion)).map((d) => d.accion),
      ).toEqual(['publico', 'oculto'])
    })

    it('nadie aprueba sus propios cambios', async () => {
      const obra = await payload.create({
        collection: 'obras',
        data: { sigropam: nuevoSigropam(), titulo: 'Propia', autor: 'Prueba', museo: 'MAM' },
        ...como(responsable),
      })
      expect((await decidir(responsable, obra.id, 'enviar')).status).toBe(200)
      const propia = await decidir(responsable, obra.id, 'aprobar')
      expect(propia.status).toBe(403)
      expect(propia.json.error).toMatch(/^Tú creaste esta ficha y la enviaste a revisión\./)
      expect((await decidir(responsable, obra.id, 'rechazar', 'No')).status).toBe(403)
      // Otra persona responsable del mismo acervo sí.
      expect((await decidir(otroResponsable, obra.id, 'aprobar')).status).toBe(200)
    })

    it('si se edita una ficha aprobada, vuelve a revisión', async () => {
      const obra = await crearObra('MAM')
      expect((await decidir(editor, obra.id, 'enviar')).status).toBe(200)
      expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { tecnica: 'Grabado' },
        ...como(editor),
      })
      expect((await leer(obra.id)).revision).toBe('enviada')
      // Y quien la editó ya no puede aprobarla aunque fuera responsable.
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { tecnica: 'Dibujo' },
        ...como(otroResponsable),
      })
      expect((await decidir(otroResponsable, obra.id, 'aprobar')).status).toBe(403)
      expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
    })

    it('lo editado en una obra publicada espera aprobación y el responsable lo aplica', async () => {
      const obra = await crearObra('MAM', { publicada: true, revision: 'aprobada' })
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { titulo: 'Nuevo' },
        ...como(editor),
      })
      const espera = await leer(obra.id)
      expect(espera).toMatchObject({ titulo: 'Prueba 292 MAM', revision: 'enviada' })
      expect((await decidir(responsable, obra.id, 'aprobar')).status).toBe(200)
      expect(await leer(obra.id)).toMatchObject({
        titulo: 'Nuevo',
        revision: 'aprobada',
        publicada: true,
      })
    })

    it('contenidos no edita la ficha', async () => {
      const obra = await crearObra('MAM')
      await expect(
        payload.update({
          collection: 'obras',
          id: obra.id,
          data: { titulo: 'Otro' },
          ...como(contenidos),
        }),
      ).rejects.toThrow()
    })
  })

  describe('validación de derechos', () => {
    it('confirmar derechos es un permiso aparte de aprobar', async () => {
      const obra = await crearObra('MAM', { derechos: 'por-confirmar' })
      for (const u of [editor, responsable]) {
        await expect(
          payload.update({
            collection: 'obras',
            id: obra.id,
            data: { derechos: 'libre' },
            ...como(u),
          }),
        ).rejects.toThrow()
      }
      await payload.update({
        collection: 'obras',
        id: obra.id,
        data: { derechos: 'libre' },
        ...como(validador),
      })
      expect((await leer(obra.id)).derechos).toBe('libre')
    })

    it('derechos por confirmar no dejan publicar una obra con imagen', async () => {
      const data = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
      const imagen: Media = await payload.create({
        collection: 'media',
        data: { alt: 'Prueba 292' },
        file: { data, mimetype: 'image/png', name: `prueba-292-${marca}.png`, size: data.length },
      })
      const obra = await crearObra('MAM', {
        derechos: 'por-confirmar',
        imagen: imagen.id,
        revision: 'aprobada',
      })
      const munal = await crearObra('MUNAL', { imagen: imagen.id })
      try {
        await expect(
          payload.update({
            collection: 'obras',
            id: obra.id,
            data: { publicada: true },
            ...como(contenidos),
          }),
        ).rejects.toThrow(/derechos/i)
        // La imagen también es de una obra de otro acervo: el editor no la cambia.
        await expect(
          payload.update({
            collection: 'media',
            id: imagen.id,
            data: { alt: 'Otro' },
            ...como(editor),
          }),
        ).rejects.toThrow()
        await payload.delete({ collection: 'obras', id: munal.id, overrideAccess: true })
        await payload.update({
          collection: 'media',
          id: imagen.id,
          data: { alt: 'Otro' },
          ...como(editor),
        })
      } finally {
        await payload.delete({
          collection: 'obras',
          where: { id: { in: [obra.id, munal.id] } },
          overrideAccess: true,
        })
        await payload.delete({ collection: 'media', id: imagen.id, overrideAccess: true })
      }
    })
  })

  describe('reemplazar el archivo de una imagen (INBAL-291)', () => {
    const png = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
    const archivo = (nombre: string) => ({
      data: png,
      mimetype: 'image/png',
      name: `${nombre}-${marca}.png`,
      size: png.length,
    })

    it('en una obra publicada solo lo hace quien publica; sin publicar, el editor sí', async () => {
      const imagen: Media = await payload.create({
        collection: 'media',
        data: { alt: 'Prueba 291' },
        file: archivo('prueba-291'),
      })
      const obra = await crearObra('MAM', {
        imagen: imagen.id,
        derechos: 'libre',
        revision: 'aprobada',
        publicada: true,
      })
      try {
        expect((await leer(obra.id)).publicada).toBe(true)
        // El texto alternativo no cambia la imagen: el editor de su acervo lo corrige.
        await payload.update({
          collection: 'media',
          id: imagen.id,
          data: { alt: 'Prueba 291 corregida' },
          ...como(editor),
        })
        for (const u of [editor, responsable]) {
          await expect(
            payload.update({
              collection: 'media',
              id: imagen.id,
              data: {},
              file: archivo('reemplazo-291'),
              ...como(u),
            }),
          ).rejects.toMatchObject({
            data: {
              errors: [
                expect.objectContaining({ message: expect.stringMatching(/obra publicada/) }),
              ],
            },
          })
        }
        expect((await payload.findByID({ collection: 'media', id: imagen.id })).filename).toBe(
          imagen.filename,
        )
        // Quien publica sí la reemplaza.
        const nueva = await payload.update({
          collection: 'media',
          id: imagen.id,
          data: {},
          file: archivo('contenidos-291'),
          ...como(contenidos),
        })
        expect(nueva.filename).not.toBe(imagen.filename)
        // Con la obra oculta el reemplazo no se ve en el sitio: el editor puede hacerlo.
        await payload.update({
          collection: 'obras',
          id: obra.id,
          data: { publicada: false },
          overrideAccess: true,
        })
        const delEditor = await payload.update({
          collection: 'media',
          id: imagen.id,
          data: {},
          file: archivo('editor-291'),
          ...como(editor),
        })
        expect(delEditor.filename).not.toBe(nueva.filename)
      } finally {
        await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
        await payload.delete({ collection: 'media', id: imagen.id, overrideAccess: true })
      }
    })
  })

  describe('usuarios', () => {
    it('cada cambio de permisos queda en la bitácora con quién lo hizo', async () => {
      const cuenta = await crearUsuario('editor', { acervo: 'MAM' })
      await payload.update({
        collection: 'users',
        id: cuenta.id,
        data: { rol: 'responsable', acervo: 'MUNAL', validaDerechos: true },
        ...como(superadmin),
      })
      const { docs } = await payload.find({
        collection: 'bitacora',
        where: { and: [{ accion: { equals: 'permisos' } }, { cuenta: { equals: cuenta.email } }] },
        overrideAccess: true,
      })
      expect(docs).toHaveLength(1)
      expect(docs[0].resumen).toBe(
        'Rol: Editor de acervo → Responsable de acervo\nAcervo: MAM → MUNAL\nValida derechos: No → Sí',
      )
      expect(typeof docs[0].usuario === 'object' ? docs[0].usuario?.id : docs[0].usuario).toBe(
        superadmin.id,
      )
    })

    it('nadie se asigna rol, acervo ni validación a sí mismo', async () => {
      await payload.update({
        collection: 'users',
        id: editor.id,
        data: { rol: 'admin', acervo: 'MUNAL', validaDerechos: true },
        ...como(editor),
      })
      const yo = await payload.findByID({ collection: 'users', id: editor.id })
      expect(yo).toMatchObject({ rol: 'editor', acervo: 'MAM', validaDerechos: false })
    })

    it('no acepta un acervo que no existe', async () => {
      await expect(
        payload.update({
          collection: 'users',
          id: editor.id,
          data: { acervo: 'NOEXISTE' },
          ...como(superadmin),
          req: { payloadAPI: 'REST' } as never,
        }),
      ).rejects.toThrow()
    })
  })
})
