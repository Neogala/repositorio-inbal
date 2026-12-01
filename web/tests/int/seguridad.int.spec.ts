// @vitest-environment node
// Lo que ve un visitante anónimo: la Local API con overrideAccess: false y sin usuario
// aplica las mismas reglas que la API REST. Con req.payloadAPI = 'REST' se simula
// además una petición REST para el tope de consultas públicas.
import { randomBytes } from 'crypto'
import path from 'path'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { tokenValido } from '@/endpoints/revalidar'
import { limitarConsultasPublicas, TOPE_PUBLICO } from '@/hooks/limitar-consultas-publicas'
import config from '@/payload.config'

let payload: Payload
const sufijo = String(Date.now()).slice(-6)
const sigropam = (n: number) => `88${sufijo}${n}`
const obras: number[] = []
const imagenes: number[] = []
const anonimo = { overrideAccess: false } as const
const rest = { payloadAPI: 'REST' } as Partial<PayloadRequest>

const CAMPOS_INTERNOS = [
  'localizacion',
  'observaciones',
  'original',
  'editadoPor',
  'autorMuerte',
  'origen',
] as const

async function crearObra(n: number, datos: Record<string, unknown> = {}) {
  const obra = await payload.create({
    collection: 'obras',
    overrideAccess: true,
    data: {
      titulo: `Seguridad ${n}`,
      autor: 'Autor de prueba',
      museo: 'MUNAL',
      sigropam: sigropam(n),
      publicada: true,
      derechos: 'libre',
      localizacion: `Bodega ${n}`,
      observaciones: 'Nota interna',
      autorMuerte: 1950,
      origen: 'excel',
      original: { autor: 'AUTOR ORIGINAL' },
      ...datos,
    },
  })
  obras.push(obra.id)
  return obra
}

describe('Lo que ve un visitante anónimo', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const media = await payload.create({
      collection: 'media',
      data: { alt: 'Imagen de prueba de seguridad' },
      filePath: path.resolve('tests/fixtures/PRUEBA_999001.png'),
      overrideAccess: true,
    })
    imagenes.push(media.id)
    await crearObra(1)
    await crearObra(2, { publicada: false })
    // Restringida: su imagen se vuelve privada (hooks/privacidad-media.ts).
    await crearObra(3, { derechos: 'restringida', imagen: media.id })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { id: { in: obras } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'media',
      where: { id: { in: imagenes } },
      overrideAccess: true,
    })
  })

  it('no recibe obras sin publicar, ni pidiéndolas', async () => {
    const { docs } = await payload.find({
      collection: 'obras',
      where: { publicada: { equals: false } },
      ...anonimo,
    })
    expect(docs.some((o) => o.sigropam === sigropam(2))).toBe(false)
    const oculta = await payload
      .findByID({ collection: 'obras', id: obras[1], ...anonimo })
      .catch((e) => e)
    expect(oculta?.status).toBe(404)
  })

  it('no recibe los campos internos de una obra publicada', async () => {
    const obra = await payload.findByID({ collection: 'obras', id: obras[0], ...anonimo })
    expect(obra.titulo).toBe('Seguridad 1')
    for (const campo of CAMPOS_INTERNOS) expect(obra).not.toHaveProperty(campo)
  })

  it('no puede filtrar por un campo interno', async () => {
    const error = await payload
      .find({ collection: 'obras', where: { localizacion: { equals: 'Bodega 1' } }, ...anonimo })
      .catch((e) => e)
    expect(error?.status).toBe(400)
  })

  it('no lee la lista de usuarios', async () => {
    const error = await payload.find({ collection: 'users', ...anonimo }).catch((e) => e)
    expect(error?.status).toBe(403)
  })

  it('no lee el historial de versiones', async () => {
    const error = await payload.findVersions({ collection: 'obras', ...anonimo }).catch((e) => e)
    expect(error?.status).toBe(403)
  })

  it('no lee la imagen privada de una obra restringida', async () => {
    const media = await payload.findByID({
      collection: 'media',
      id: imagenes[0],
      overrideAccess: true,
    })
    expect(media.privada).toBe(true)
    const error = await payload
      .findByID({ collection: 'media', id: imagenes[0], ...anonimo })
      .catch((e) => e)
    expect(error?.status).toBe(404)
    const { docs } = await payload.find({
      collection: 'media',
      where: { id: { equals: imagenes[0] } },
      ...anonimo,
    })
    expect(docs).toHaveLength(0)
  })

  it('por REST recibe a lo más 100 registros por página y siempre paginado', async () => {
    for (const pedido of [{ limit: 100000 }, { limit: 0 }, { pagination: false }]) {
      const r = await payload.find({ collection: 'obras', ...pedido, req: rest, ...anonimo })
      expect(r.limit).toBeLessThanOrEqual(TOPE_PUBLICO)
      expect(r.limit).toBeGreaterThan(0)
      expect(r.docs.length).toBeLessThanOrEqual(TOPE_PUBLICO)
    }
  })

  it.each(['borrar', 'desvincular', 'sustituir'] as const)(
    'conserva privada la imagen restringida al %s su obra',
    async (accion) => {
      const media = await payload.create({
        collection: 'media',
        data: { alt: `Privacidad al ${accion}` },
        filePath: path.resolve('tests/fixtures/PRUEBA_999001.png'),
        overrideAccess: true,
      })
      imagenes.push(media.id)
      const obra = await crearObra(
        10 + ['borrar', 'desvincular', 'sustituir'].indexOf(accion),
        { derechos: 'restringida', imagen: media.id },
      )
      if (accion === 'borrar') {
        await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      } else {
        await payload.update({
          collection: 'obras',
          id: obra.id,
          data: { imagen: accion === 'sustituir' ? imagenes[0] : null },
          overrideAccess: true,
        })
      }
      const conservada = await payload.findByID({
        collection: 'media', id: media.id, overrideAccess: true,
      })
      expect(conservada.privada).toBe(true)
      const { docs } = await payload.find({
        collection: 'media', where: { id: { equals: media.id } }, ...anonimo,
      })
      expect(docs).toHaveLength(0)
    },
  )

  it('la Local API del sitio y los usuarios del panel no tienen tope', async () => {
    const local = await payload.find({ collection: 'obras', limit: 500, ...anonimo })
    expect(local.limit).toBe(500)
    const usuario = {
      id: 1,
      rol: 'editor',
      acervo: 'MAM',
      collection: 'users',
    } as unknown as PayloadRequest['user']
    const panel = await payload.find({
      collection: 'obras',
      limit: 500,
      req: { ...rest, user: usuario },
      ...anonimo,
    })
    expect(panel.limit).toBe(500)
  })

  it('por REST no ordena por campos internos', () => {
    const hook = limitarConsultasPublicas({ camposInternos: ['localizacion', 'original'] })
    const args = { sort: '-localizacion,titulo,original.autor', limit: 10 }
    hook({
      args,
      operation: 'read',
      req: { payloadAPI: 'REST' },
    } as unknown as Parameters<typeof hook>[0])
    expect(args.sort).toEqual(['titulo'])
  })

  it('en producción no crea usuarios por REST sin sesión (first-register)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      const email = `int-${randomBytes(4).toString('hex')}@coleccion-inbal.test`
      const datos = { email, password: randomBytes(16).toString('hex'), rol: 'admin' as const }
      // registerFirstUser llama a create con overrideAccess y la petición REST.
      const error = await payload
        .create({ collection: 'users', data: datos, overrideAccess: true, req: rest })
        .catch((e) => e)
      expect(error).toMatchObject({ name: 'APIError', status: 403, isPublic: true })
      // npm run crear:admin usa la Local API y sigue funcionando.
      const creado = await payload.create({
        collection: 'users',
        data: datos,
        overrideAccess: true,
      })
      await payload.delete({ collection: 'users', id: creado.id, overrideAccess: true })
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('Token de /api/revalidar', () => {
  it('acepta solo el token exacto', () => {
    expect(tokenValido('Bearer secreto', 'secreto')).toBe(true)
    expect(tokenValido('Bearer secret', 'secreto')).toBe(false)
    expect(tokenValido('Bearer secreto-y-mas', 'secreto')).toBe(false)
    expect(tokenValido(null, 'secreto')).toBe(false)
    expect(tokenValido('Bearer ', undefined)).toBe(false)
  })
})
