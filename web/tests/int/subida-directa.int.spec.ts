// @vitest-environment node
// JWT y multipart usan los tipos nativos de Node, como el router del servidor.
import { randomUUID, randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { S3Client } from '@aws-sdk/client-s3'
import { createLocalReq, getPayload, handleEndpoints, type Payload } from 'payload'
import type { User } from '../../src/payload-types'
import { LIMITE_IMAGEN_BYTES } from '../../src/lib/limites-imagen'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const memoria = vi.hoisted(() => ({
  archivos: new Map<string, Buffer>(),
  alTransferir: () => {},
  falloBorrado: false,
}))
vi.mock('../../src/lib/almacen-imagen', () => ({
  claveTemporal: (id: string, nombre: string) => `inbal-temporales/${id}/${nombre}`,
  carpetaDefinitiva: (id: string) => `inbal-finales/${id}/`,
  firmarTemporal: async () => 'https://storage.invalid/firma-de-prueba',
  borrarDefinitivos: async (id: string) => {
    for (const k of memoria.archivos.keys())
      if (k.startsWith(`inbal-finales/${id}/`)) memoria.archivos.delete(k)
  },
  almacenImagen: {
    leer: async (k: string) => {
      memoria.alTransferir()
      const bytes = memoria.archivos.get(k)
      if (!bytes) throw Error('No existe')
      return (async function* () {
        yield bytes
      })()
    },
    guardar: async (k: string, b: Buffer) => {
      memoria.alTransferir()
      memoria.archivos.set(k, Buffer.from(b))
    },
    borrar: async (k: string) => {
      if (memoria.falloBorrado) throw new Error('Storage temporalmente no disponible')
      memoria.archivos.delete(k)
    },
  },
}))

describe('subidas directas: permisos, registro y privacidad con Postgres real y Storage simulado', () => {
  let payload: Payload
  let admin: User
  let editor: User
  const passwordEditor = randomBytes(24).toString('hex')
  const passwordAdmin = randomBytes(24).toString('hex')
  const ids: string[] = []
  const mediaIds: number[] = []
  const obraIds: number[] = []
  beforeAll(async () => {
    vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never)
    vi.stubEnv('S3_BUCKET', 'prueba')
    vi.stubEnv('S3_ENDPOINT', 'http://127.0.0.1:1')
    vi.stubEnv('S3_REGION', 'us-east-1')
    vi.stubEnv('S3_ACCESS_KEY_ID', 'prueba')
    vi.stubEnv('S3_SECRET_ACCESS_KEY', 'prueba')
    vi.stubEnv('SLACK_WEBHOOK_URL', '')
    const { default: config } = await import('../../src/payload.config')
    payload = await getPayload({ config })
    memoria.alTransferir = () =>
      expect(payload.db.pool.totalCount - payload.db.pool.idleCount).toBe(0)
    // Users convierte el primer usuario en admin: reservarlo explícitamente.
    admin = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: passwordAdmin,
        rol: 'admin',
      },
    })
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: passwordEditor,
        rol: 'editor',
      },
    })
    expect(editor.rol).toBe('editor')
  })
  afterAll(async () => {
    for (const id of obraIds) await payload.delete({ collection: 'obras', id })
    for (const id of mediaIds)
      await payload.delete({ collection: 'media', id, trash: true }).catch(() => {})
    if (editor) await payload.delete({ collection: 'users', id: editor.id })
    if (admin) await payload.delete({ collection: 'users', id: admin.id })
    for (const id of ids)
      await payload.db.pool.query('DELETE FROM subidas_imagen WHERE id=$1', [id])
    memoria.archivos.clear()
    await payload.db.pool.end()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  async function llamar(
    path: string,
    data: unknown,
    conSesion = true,
    form?: FormData,
    mediaId?: number,
  ) {
    const req = await createLocalReq(
      { user: conSesion ? ({ ...editor, collection: 'users' } as never) : undefined },
      payload,
    )
    req.headers = new Headers(
      form ? { 'content-type': 'multipart/form-data' } : { 'content-type': 'application/json' },
    )
    req.json = async () => data
    if (form) req.formData = async () => form
    if (mediaId) req.routeParams = { id: mediaId }
    const endpoint = payload.collections.media.config.endpoints
    if (!endpoint) throw Error('Faltan endpoints')
    const handler = endpoint.find(
      (e) => e.path === path && e.method === (mediaId ? 'patch' : 'post'),
    )!.handler
    return handler(req)
  }

  async function esperarError(
    respuesta: Promise<Response>,
    status: number,
    mensaje: string | RegExp,
  ) {
    const r = await respuesta
    expect(r.status).toBe(status)
    expect(await r.json()).toEqual({
      errors: [{ message: typeof mensaje === 'string' ? mensaje : expect.stringMatching(mensaje) }],
    })
  }

  it('rechaza subir sin sesión, SVG y archivos sobre el límite con mensaje JSON', async () => {
    await esperarError(
      llamar('/subida/iniciar', {}, false),
      401,
      'Entra de nuevo al panel para subir imágenes.',
    )
    await esperarError(
      llamar('/subida/iniciar', { nombre: 'x.svg', tipo: 'image/svg+xml', tamano: 20 }),
      400,
      /No se aceptan SVG/,
    )
    await esperarError(
      llamar('/subida/iniciar', {
        nombre: 'x.png',
        tipo: 'image/png',
        tamano: LIMITE_IMAGEN_BYTES + 1,
      }),
      400,
      /50 MB/,
    )
  })

  it('cancelar y guardarMedia conservan status y mensajes públicos', async () => {
    await esperarError(llamar('/subida/cancelar', {}, false), 401, /Entra de nuevo/)
    await esperarError(
      llamar('/subida/cancelar', { id: 'incorrecto' }),
      400,
      'No reconocimos esa subida. Elige la imagen de nuevo.',
    )
    await esperarError(
      llamar('/subida/cancelar', { id: randomUUID() }),
      404,
      'No encontramos tu subida; puede que haya caducado. Elige la imagen de nuevo.',
    )
    await esperarError(
      llamar('/subida/limpiar', {}),
      403,
      'Solo el superadministrador puede hacer esto.',
    )
    for (const mediaId of [undefined, 123]) {
      const path = mediaId ? '/:id' : '/'
      await esperarError(llamar(path, {}, false, undefined, mediaId), 401, /Entra de nuevo/)
      const form = new FormData()
      form.set('file', 'no es JSON')
      await esperarError(
        llamar(path, {}, true, form, mediaId),
        400,
        'No reconocimos esa subida. Elige la imagen de nuevo.',
      )
    }
  })

  it('el router de Payload entrega el JSON esperado sin sesión en todas las rutas', async () => {
    for (const [path, method] of [
      ['/subida/iniciar', 'POST'],
      ['/subida/finalizar', 'POST'],
      ['/subida/cancelar', 'POST'],
      ['', 'POST'],
      ['/123', 'PATCH'],
    ]) {
      const response = await handleEndpoints({
        config: payload.config,
        request: new Request(`http://localhost:3085/api/media${path}`, {
          method,
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
      })
      await esperarError(
        Promise.resolve(response),
        401,
        'Entra de nuevo al panel para subir imágenes.',
      )
    }
  })

  it('una subida caducada responde 409 con mensaje y un fallo inesperado no filtra detalles', async () => {
    const inicio = await (
      await llamar('/subida/iniciar', { nombre: 'caducada.png', tipo: 'image/png', tamano: 100 })
    ).json()
    ids.push(inicio.id)
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET creado=now()-interval '11 minutes' WHERE id=$1",
      [inicio.id],
    )
    await esperarError(
      llamar('/subida/finalizar', { id: inicio.id }),
      409,
      'La subida caducó o ya se está procesando. Vuelve a elegir el archivo.',
    )
    const form = new FormData()
    form.set('file', JSON.stringify({ clientUploadContext: { inbalSubida: inicio.id } }))
    await esperarError(
      llamar('/', {}, true, form),
      409,
      'La subida caducó o ya se está guardando. Espera un momento y revisa si quedó; si no, elige la imagen de nuevo.',
    )
    const fallo = new Error('Detalle interno que no debe aparecer en el navegador')
    const consulta = vi.spyOn(payload.db.pool, 'query').mockRejectedValueOnce(fallo as never)
    const log = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
    try {
      await esperarError(
        llamar('/subida/cancelar', { id: inicio.id }),
        500,
        'No se pudo completar la operación. Inténtalo de nuevo más tarde.',
      )
      expect(log).toHaveBeenCalledWith({ err: fallo }, 'Error inesperado en un endpoint de subida.')
    } finally {
      consulta.mockRestore()
      log.mockRestore()
    }
  })

  it('guardarMedia conserva data.errors de alt vacío en la respuesta de Payload', async () => {
    const bytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    const inicio = await (
      await llamar('/subida/iniciar', {
        nombre: 'sin-alt.png',
        tipo: 'image/png',
        tamano: bytes.length,
      })
    ).json()
    ids.push(inicio.id)
    memoria.archivos.set(`inbal-temporales/${inicio.id}/${inicio.nombre}`, bytes)
    await llamar('/subida/finalizar', { id: inicio.id })
    const { token } = await payload.login({
      collection: 'users',
      data: { email: editor.email, password: passwordEditor },
    })
    const form = new FormData()
    form.set('file', JSON.stringify({ clientUploadContext: { inbalSubida: inicio.id } }))
    form.set('_payload', JSON.stringify({ alt: '' }))
    const response = await handleEndpoints({
      config: payload.config,
      request: new Request('http://localhost:3085/api/media', {
        method: 'POST',
        headers: { Authorization: `JWT ${token}` },
        body: form,
      }),
    })
    expect(response.status).toBe(400)
    const body = await response.json()
    expect(body.errors[0]).toMatchObject({
      name: 'ValidationError',
      message: expect.stringContaining('Texto alternativo'),
      data: {
        collection: 'media',
        errors: expect.arrayContaining([
          { path: 'alt', message: expect.any(String), label: 'Texto alternativo' },
        ]),
      },
    })
    // El fallo de validación deja la subida disponible para corregir el formulario.
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [inicio.id]))
        .rows[0].estado,
    ).toBe('lista')
  })

  // INBAL-256: en la nube el formulario de Media pasa por guardarMedia; antes solo guardaba
  // alt y el panel decía "Guardado" sin guardar los permisos de uso.
  it('guardarMedia guarda los permisos de uso de quien valida derechos y no los de un editor', async () => {
    const bytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    const inicio = await (
      await llamar('/subida/iniciar', {
        nombre: 'con-permisos.png',
        tipo: 'image/png',
        tamano: bytes.length,
      })
    ).json()
    ids.push(inicio.id)
    memoria.archivos.set(`inbal-temporales/${inicio.id}/${inicio.nombre}`, bytes)
    await llamar('/subida/finalizar', { id: inicio.id })
    const sesion = async (email: string, password: string) => {
      const { token } = await payload.login({ collection: 'users', data: { email, password } })
      if (!token) throw new Error('Sin token de sesión')
      return token
    }
    const tokenAdmin = await sesion(admin.email, passwordAdmin)
    const tokenEditor = await sesion(editor.email, passwordEditor)
    const enviar = (metodo: string, ruta: string, token: string, form: FormData) =>
      handleEndpoints({
        config: payload.config,
        request: new Request(`http://localhost:3085${ruta}`, {
          method: metodo,
          headers: { Authorization: `JWT ${token}` },
          body: form,
        }),
      })

    // Alta con archivo por el editor: los permisos que mande no se guardan (no valida derechos).
    const alta = new FormData()
    alta.set('file', JSON.stringify({ clientUploadContext: { inbalSubida: inicio.id } }))
    alta.set(
      '_payload',
      JSON.stringify({ alt: 'Imagen con permisos', permisos: { autorizadoPor: 'El editor' } }),
    )
    const creada = await enviar('POST', '/api/media', tokenEditor, alta)
    expect(creada.status).toBe(201)
    const id = (await creada.json()).doc.id as number
    mediaIds.push(id)
    const leer = async () =>
      (await payload.findByID({ collection: 'media', id, depth: 0 })).permisos
    expect((await leer())?.autorizadoPor ?? null).toBeNull()
    expect((await leer())?.uso).toBe('por-confirmar')

    // Edición sin archivo por el superadministrador: se guardan.
    const edicion = new FormData()
    edicion.set(
      '_payload',
      JSON.stringify({
        alt: 'Imagen con permisos',
        permisos: {
          uso: 'autorizado',
          autorizadoPor: 'Coordinación de Artes Visuales',
          restricciones: 'Dar crédito al fotógrafo.',
        },
      }),
    )
    expect((await enviar('PATCH', `/api/media/${id}`, tokenAdmin, edicion)).status).toBe(200)
    expect(await leer()).toMatchObject({
      uso: 'autorizado',
      autorizadoPor: 'Coordinación de Artes Visuales',
      restricciones: 'Dar crédito al fotógrafo.',
    })

    // Un editor sin "valida derechos" puede editar alt, pero no los permisos.
    const intento = new FormData()
    intento.set(
      '_payload',
      JSON.stringify({ alt: 'Imagen con permisos', permisos: { autorizadoPor: 'Otra persona' } }),
    )
    await enviar('PATCH', `/api/media/${id}`, tokenEditor, intento)
    expect((await leer())?.autorizadoPor).toBe('Coordinación de Artes Visuales')

    // INBAL-249: la papelera del panel también pasa por aquí (JSON con deletedAt).
    const json = (ruta: string, token: string, data: object) =>
      handleEndpoints({
        config: payload.config,
        request: new Request(`http://localhost:3085${ruta}`, {
          method: 'PATCH',
          headers: { Authorization: `JWT ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
      })
    const enPapelera = async () =>
      (await payload.findByID({ collection: 'media', id, depth: 0, trash: true })).deletedAt ?? null
    // El editor no puede borrar imágenes: tampoco mandarlas a la papelera.
    await json(`/api/media/${id}`, tokenEditor, { deletedAt: new Date().toISOString() })
    expect(await enPapelera()).toBeNull()
    expect(
      (await json(`/api/media/${id}`, tokenAdmin, { deletedAt: new Date().toISOString() })).status,
    ).toBe(200)
    expect(await enPapelera()).not.toBeNull()
    await expect(payload.findByID({ collection: 'media', id, depth: 0 })).rejects.toThrow()
    // Restaurar: el panel manda deletedAt null con ?trash=true.
    expect(
      (await json(`/api/media/${id}?trash=true`, tokenAdmin, { deletedAt: null })).status,
    ).toBe(200)
    expect(await enPapelera()).toBeNull()
  })

  it('un editor finaliza más de 6 MB, el registro nace privado y repetir no duplica', async () => {
    const bytes = await sharp(randomBytes(2048 * 1024 * 3), {
      raw: { width: 2048, height: 1024, channels: 3 },
    })
      .png({ compressionLevel: 0 })
      .toBuffer()
    const inicio = await (
      await llamar('/subida/iniciar', {
        nombre: `PRUEBA_${Date.now()}.png`,
        tipo: 'image/png',
        tamano: bytes.length,
      })
    ).json()
    ids.push(inicio.id)
    memoria.archivos.set(`inbal-temporales/${inicio.id}/${inicio.nombre}`, bytes)
    // No existe Media durante la transferencia: la ruta pública no tiene registro que autorice.
    expect(
      (
        await payload.find({
          collection: 'media',
          where: { filename: { equals: inicio.nombre } },
          overrideAccess: false,
        })
      ).docs,
    ).toHaveLength(0)
    const antesDeRegistrar = await handleEndpoints({
      config: payload.config,
      request: new Request(`http://localhost:3085/api/media/file/${inicio.nombre}`),
    })
    expect([403, 404]).toContain(antesDeRegistrar.status)
    const fin = await (await llamar('/subida/finalizar', { id: inicio.id })).json()
    expect(memoria.archivos.has(`inbal-temporales/${inicio.id}/${inicio.nombre}`)).toBe(false)
    const form = new FormData()
    form.set('_payload', JSON.stringify({ alt: 'Imagen privada de prueba', privada: false }))
    form.set('file', JSON.stringify({ clientUploadContext: { inbalSubida: fin.id } }))
    const registro = await (await llamar('/', {}, true, form)).json()
    mediaIds.push(registro.doc.id)
    expect(registro.doc.privada).toBe(true)
    const anonimo = await handleEndpoints({
      config: payload.config,
      request: new Request(`http://localhost:3085/api/media/file/${registro.doc.filename}`),
    })
    expect([403, 404]).toContain(anonimo.status)
    expect(registro.doc.filesize).toBe(bytes.length)
    expect(registro.doc.sizes.zoom.width).toBe(2048)
    expect(registro.doc.prefix).toBe('inbal-finales')
    expect(
      (
        await payload.find({
          collection: 'media',
          where: { id: { equals: registro.doc.id } },
          overrideAccess: false,
        })
      ).docs,
    ).toHaveLength(0)
    const repetido = await (await llamar('/', {}, true, form)).json()
    expect(repetido.doc.id).toBe(registro.doc.id)
    // La revisión postfirma termina. Un reemplazo posterior debe reabrirla.
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET actualizado=now()-interval '7 minutes' WHERE id=$1",
      [inicio.id],
    )
    const { limpiarSubidas } = await import('../../src/endpoints/subida-imagen')
    await limpiarSubidas(await createLocalReq({}, payload))
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [inicio.id]))
        .rows[0].estado,
    ).toBe('cerrada')
    expect(
      [...memoria.archivos.keys()].some((k) => k.startsWith(`inbal-finales/${inicio.id}/`)),
    ).toBe(true)
    const sigropam = String(Date.now())
    const obra = await payload.create({
      collection: 'obras',
      data: { sigropam, titulo: 'Privada', autor: 'Prueba', museo: 'MAM', publicada: false },
    })
    obraIds.push(obra.id)
    await payload.update({ collection: 'media', id: registro.doc.id, data: { privada: false } })
    const segunda = await (
      await llamar('/subida/iniciar', {
        nombre: `MAM_${sigropam}.png`,
        tipo: 'image/png',
        tamano: bytes.length,
      })
    ).json()
    ids.push(segunda.id)
    memoria.archivos.set(`inbal-temporales/${segunda.id}/${segunda.nombre}`, bytes)
    await llamar('/subida/finalizar', { id: segunda.id })
    const reemplazo = new FormData()
    reemplazo.set('_payload', JSON.stringify({ alt: 'Reemplazo privado' }))
    reemplazo.set('file', JSON.stringify({ clientUploadContext: { inbalSubida: segunda.id } }))
    const editada = await (await llamar('/:id', {}, true, reemplazo, registro.doc.id)).json()
    expect(editada.doc.privada).toBe(true)
    expect(editada.doc.filename).toBe(segunda.nombre)
    expect(editada.doc.url).toContain(segunda.nombre)
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [inicio.id]))
        .rows[0].estado,
    ).toBe('borrada')
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET actualizado=now()-interval '7 minutes' WHERE id=$1",
      [inicio.id],
    )
    await limpiarSubidas(await createLocalReq({}, payload))
    expect(
      [...memoria.archivos.keys()].some((k) => k.startsWith(`inbal-finales/${inicio.id}/`)),
    ).toBe(false)
    expect(
      [...memoria.archivos.keys()].some((k) => k.startsWith(`inbal-finales/${segunda.id}/`)),
    ).toBe(true)
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [inicio.id]))
        .rows[0].estado,
    ).toBe('cerrada')
  }, 30000)

  it('el límite de procesamiento es global, y no se puede finalizar la subida de otra persona', async () => {
    const a = await (
      await llamar('/subida/iniciar', { nombre: 'uno.png', tipo: 'image/png', tamano: 100 })
    ).json()
    const b = await (
      await llamar('/subida/iniciar', { nombre: 'dos.png', tipo: 'image/png', tamano: 100 })
    ).json()
    ids.push(a.id, b.id)
    await payload.db.pool.query("UPDATE subidas_imagen SET estado='procesando' WHERE id=$1", [a.id])
    try {
      await esperarError(
        llamar('/subida/finalizar', { id: b.id }),
        429,
        'Hay otra imagen procesándose. Espera unos segundos y reintenta.',
      )
      await payload.db.pool.query('UPDATE subidas_imagen SET usuario=-1 WHERE id=$1', [b.id])
      await esperarError(
        llamar('/subida/finalizar', { id: b.id }),
        404,
        'No encontramos tu subida; puede que haya caducado. Elige la imagen de nuevo.',
      )
    } finally {
      await payload.db.pool.query("UPDATE subidas_imagen SET estado='fallida' WHERE id=$1", [a.id])
    }
  })

  it('finalizar recupera un proceso caído tras seis minutos sin otro iniciar', async () => {
    const bytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    const a = await (
      await llamar('/subida/iniciar', {
        nombre: 'caida.png',
        tipo: 'image/png',
        tamano: bytes.length,
      })
    ).json()
    const b = await (
      await llamar('/subida/iniciar', {
        nombre: 'siguiente.png',
        tipo: 'image/png',
        tamano: bytes.length,
      })
    ).json()
    ids.push(a.id, b.id)
    memoria.archivos.set(`inbal-temporales/${b.id}/${b.nombre}`, bytes)
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET estado='procesando',actualizado=now()-interval '5 minutes 59 seconds' WHERE id=$1",
      [a.id],
    )
    await esperarError(
      llamar('/subida/finalizar', { id: b.id }),
      429,
      'Hay otra imagen procesándose. Espera unos segundos y reintenta.',
    )
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET actualizado=now()-interval '6 minutes 1 second' WHERE id=$1",
      [a.id],
    )
    expect((await llamar('/subida/finalizar', { id: b.id })).status).toBe(200)
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [a.id])).rows[0]
        .estado,
    ).toBe('cerrada')
  })

  it('conserva una pendiente de ocho minutos para finalizar y limpia otra a los dieciséis', async () => {
    const bytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    const iniciar = async (nombre: string) => {
      const subida = await (
        await llamar('/subida/iniciar', { nombre, tipo: 'image/png', tamano: bytes.length })
      ).json()
      ids.push(subida.id)
      return subida
    }
    const lenta = await iniciar('lenta.png')
    const vencida = await iniciar('vencida.png')
    const claveVencida = `inbal-temporales/${vencida.id}/${vencida.nombre}`
    memoria.archivos.set(claveVencida, bytes)
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET creado=now()-interval '8 minutes',actualizado=now()-interval '8 minutes' WHERE id=$1",
      [lenta.id],
    )
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET creado=now()-interval '16 minutes',actualizado=now()-interval '16 minutes' WHERE id=$1",
      [vencida.id],
    )
    const { limpiarSubidas } = await import('../../src/endpoints/subida-imagen')
    await limpiarSubidas(await createLocalReq({}, payload))
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [lenta.id]))
        .rows[0].estado,
    ).toBe('pendiente')
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [vencida.id]))
        .rows[0].estado,
    ).toBe('cerrada')
    expect(memoria.archivos.has(claveVencida)).toBe(false)
    // El PUT lento termina después de la limpieza: todavía puede finalizar.
    memoria.archivos.set(`inbal-temporales/${lenta.id}/${lenta.nombre}`, bytes)
    expect((await llamar('/subida/finalizar', { id: lenta.id })).status).toBe(200)
    expect(memoria.archivos.has(`inbal-temporales/${lenta.id}/${lenta.nombre}`)).toBe(false)
  })

  it('la limpieza falla sin bloquear iniciar y las filas cerradas no vuelven a consultarse', async () => {
    const a = await (
      await llamar('/subida/iniciar', { nombre: 'limpieza.png', tipo: 'image/png', tamano: 100 })
    ).json()
    ids.push(a.id)
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET estado='borrada',actualizado=now()-interval '7 minutes' WHERE id=$1",
      [a.id],
    )
    const log = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
    memoria.falloBorrado = true
    try {
      const b = await (
        await llamar('/subida/iniciar', {
          nombre: 'otrapersona.png',
          tipo: 'image/png',
          tamano: 100,
        })
      ).json()
      ids.push(b.id)
      expect(b.id).toBeTruthy()
      expect(log).toHaveBeenCalled()
    } finally {
      memoria.falloBorrado = false
      log.mockRestore()
    }
    const { limpiarSubidas } = await import('../../src/endpoints/subida-imagen')
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET actualizado=now()-interval '7 minutes' WHERE id=$1",
      [a.id],
    )
    await limpiarSubidas(await createLocalReq({}, payload))
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET actualizado=now()-interval '3 days' WHERE id=$1",
      [a.id],
    )
    const buscar = vi.spyOn(payload, 'find')
    await limpiarSubidas(await createLocalReq({}, payload))
    expect(buscar.mock.calls.some(([args]) => JSON.stringify(args.where).includes(a.id))).toBe(
      false,
    )
    buscar.mockRestore()
    expect(
      (await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [a.id])).rows[0]
        .estado,
    ).toBe('cerrada')
  })

  it('registra la causa y distingue dimensiones, contenido inválido y Storage', async () => {
    const grande = await sharp({
      create: { width: 8001, height: 5000, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    const casos = [
      { bytes: grande, status: 400, mensaje: /8001 × 5000.*40 megapíxeles.*8000 × 5000/ },
      { bytes: Buffer.from('contenido inválido'), status: 400, mensaje: /contenido.*no es válido/ },
      { bytes: null, status: 503, mensaje: /almacenamiento temporalmente/ },
    ]
    const log = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
    try {
      for (const caso of casos) {
        const a = await (
          await llamar('/subida/iniciar', {
            nombre: 'error.png',
            tipo: 'image/png',
            tamano: caso.bytes?.length ?? 100,
          })
        ).json()
        ids.push(a.id)
        if (caso.bytes) memoria.archivos.set(`inbal-temporales/${a.id}/${a.nombre}`, caso.bytes)
        await esperarError(llamar('/subida/finalizar', { id: a.id }), caso.status, caso.mensaje)
        expect(log).toHaveBeenLastCalledWith(
          expect.objectContaining({ err: expect.any(Error), subida: a.id }),
          'Falló la finalización de imagen.',
        )
      }
    } finally {
      log.mockRestore()
    }
  })

  it('limpia los abandonados al iniciar otra subida y no borra un definitivo registrado', async () => {
    const viejo = await (
      await llamar('/subida/iniciar', { nombre: 'viejo.png', tipo: 'image/png', tamano: 100 })
    ).json()
    ids.push(viejo.id)
    memoria.archivos.set(`inbal-temporales/${viejo.id}/${viejo.nombre}`, Buffer.alloc(100))
    await payload.db.pool.query(
      "UPDATE subidas_imagen SET creado=now()-interval '16 minutes',actualizado=now()-interval '16 minutes' WHERE id=$1",
      [viejo.id],
    )
    const nuevo = await (
      await llamar('/subida/iniciar', { nombre: 'nuevo.png', tipo: 'image/png', tamano: 100 })
    ).json()
    ids.push(nuevo.id)
    expect(memoria.archivos.has(`inbal-temporales/${viejo.id}/${viejo.nombre}`)).toBe(false)
    const estado = await payload.db.pool.query('SELECT estado FROM subidas_imagen WHERE id=$1', [
      viejo.id,
    ])
    expect(estado.rows[0].estado).toBe('cerrada')
    expect(memoria.archivos.size).toBeGreaterThan(0)
  })
})
