// @vitest-environment node
// INBAL-330: obras de Pago en Especie sin No. SIGROPAM, contra Postgres real. La casilla deja el
// SIGROPAM vacío y vuelve obligatorio el No. de Pago en Especie, que pasa a ser la clave pública
// (URL de la ficha, imagen, llave de la carga por Excel). Las obras con SIGROPAM siguen igual.
// Crea sus propios datos: el CI corre esto sin semillas.
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLocalReq, getPayload, type Payload } from 'payload'

import type { User } from '../../src/payload-types'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const s = randomBytes(3).toString('hex')
const base = 8_900_000 + Math.floor(Math.random() * 90_000)
const sig = (n: number) => String(base + n)
const pe0 = 10_000 + Math.floor(Math.random() * 80_000)
const pe = (n: number) => `PE-${String(pe0 + n).padStart(5, '0')}`

describe('obras sin No. SIGROPAM', () => {
  let payload: Payload
  let admin: User
  let editor: User
  const terminos: { coleccion: 'autores' | 'tecnicas' | 'disciplinas'; id: number }[] = []
  const importaciones: string[] = []
  const nombres = {
    autores: `Prueba, Sin Sigropam ${s}`,
    tecnicas: `Óleo sin sigropam ${s}`,
    disciplinas: `Pintura sin sigropam ${s}`,
  }

  const usuario = (u: User) => ({ ...u, collection: 'users' }) as never
  const ficha = (extra: Record<string, unknown>) => ({
    titulo: `Sin SIGROPAM ${s}`,
    autor: nombres.autores,
    autorCat: terminos[0].id,
    tecnicaCat: terminos[1].id,
    disciplinaCat: terminos[2].id,
    fechaTexto: '1960',
    museo: 'MAM',
    ...extra,
  })
  const crear = (data: Record<string, unknown>, u: User = admin) =>
    payload.create({
      collection: 'obras',
      data: data as never,
      user: usuario(u),
      overrideAccess: false,
      depth: 0,
    })
  const porClave = async (clave: string) =>
    (
      await payload.find({
        collection: 'obras',
        where: { clavePublica: { equals: clave } },
        depth: 0,
        limit: 1,
        trash: true,
      })
    ).docs[0]
  const mensaje = async (p: Promise<unknown>) => {
    try {
      await p
    } catch (e) {
      return ((e as { data?: { errors?: { message: string }[] } }).data?.errors ?? [])
        .map((x) => x.message)
        .join(' ')
    }
    throw new Error('Debió rechazarse')
  }

  beforeAll(async () => {
    vi.stubEnv('SLACK_WEBHOOK_URL', '')
    const { default: config } = await import('../../src/payload.config')
    payload = await getPayload({ config })
    const nuevo = (rol: string, acervo?: string) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${randomUUID()}@pruebas.invalid`,
          password: randomBytes(24).toString('hex'),
          rol,
          ...(acervo ? { acervo } : {}),
        } as never,
      })
    admin = await nuevo('admin')
    editor = await nuevo('editor', 'MAM')
    for (const coleccion of Object.keys(nombres) as (keyof typeof nombres)[]) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `SS-${s}-${coleccion}`, nombre: nombres[coleccion] },
      })
      terminos.push({ coleccion, id: t.id })
    }
  })

  afterAll(async () => {
    await payload.db.pool.query('DELETE FROM importaciones WHERE id = ANY($1)', [importaciones])
    const claves = [
      ...Array.from({ length: 30 }, (_, i) => sig(i)),
      ...Array.from({ length: 30 }, (_, i) => pe(i)),
    ]
    await payload.delete({
      collection: 'obras',
      where: {
        or: [{ clavePublica: { in: claves } }, { pagoEspecie: { in: claves } }],
      },
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { usuario: { in: [admin.id, editor.id] } },
    })
    for (const t of terminos) await payload.delete({ collection: t.coleccion, id: t.id })
    for (const u of [editor, admin]) await payload.delete({ collection: 'users', id: u.id })
    await payload.db.pool.end()
    vi.unstubAllEnvs()
  })

  it('con la casilla se guarda sin SIGROPAM y su clave es el No. de Pago en Especie', async () => {
    const o = await crear(ficha({ sinSigropam: true, pagoEspecie: pe(1) }))
    expect(o).toMatchObject({ sigropam: null, sinSigropam: true, clavePublica: pe(1) })
    const { rows } = await payload.db.pool.query(
      'SELECT sigropam, sin_sigropam, clave_publica, busqueda FROM obras WHERE id=$1',
      [o.id],
    )
    expect(rows[0]).toMatchObject({ sigropam: null, sin_sigropam: true, clave_publica: pe(1) })
    // El buscador (público y del panel) la encuentra por la clave de su URL.
    expect(rows[0].busqueda).toContain(pe(1).toLowerCase())
    // La bitácora la nombra por su No. de Pago en Especie.
    const { docs } = await payload.find({
      collection: 'bitacora',
      where: { obra: { equals: o.id } },
      depth: 0,
    })
    expect(docs[0]?.sigropam).toBe(pe(1))
  })

  it('con la casilla, el No. de Pago en Especie es obligatorio', async () => {
    expect(await mensaje(crear(ficha({ sinSigropam: true })))).toBe(
      'Esta obra no tiene No. SIGROPAM: escribe su No. de Pago en Especie, que la identifica.',
    )
  })

  it('sin la casilla el No. SIGROPAM sigue siendo obligatorio, con un mensaje que explica la casilla', async () => {
    expect(await mensaje(crear(ficha({ pagoEspecie: pe(2) })))).toMatch(
      /Escribe el No. SIGROPAM. Si la obra no tiene, marca "No se cuenta con No. SIGROPAM"/,
    )
    expect(await porClave(pe(2))).toBeUndefined()
  })

  it('marcada, un SIGROPAM que venga se vacía', async () => {
    const o = await crear(ficha({ sinSigropam: true, sigropam: sig(3), pagoEspecie: pe(3) }))
    expect(o).toMatchObject({ sigropam: null, clavePublica: pe(3) })
  })

  it('varias obras sin SIGROPAM no chocan con el índice único', async () => {
    await crear(ficha({ sinSigropam: true, pagoEspecie: pe(4) }))
    await crear(ficha({ sinSigropam: true, pagoEspecie: pe(5) }))
    const { rows } = await payload.db.pool.query(
      'SELECT count(*)::int AS n FROM obras WHERE sigropam IS NULL AND clave_publica = ANY($1)',
      [[pe(4), pe(5)]],
    )
    expect(rows[0].n).toBe(2)
  })

  it('su No. de Pago en Especie no se repite; el aviso dice que ya está en otra obra', async () => {
    expect(await mensaje(crear(ficha({ sinSigropam: true, pagoEspecie: pe(1) })))).toBe(
      `El No. de Pago en Especie ${pe(1)} ya está registrado en otra obra («Sin SIGROPAM ${s}»).`,
    )
    expect(await mensaje(crear(ficha({ sigropam: sig(6), pagoEspecie: pe(1) })))).toMatch(
      /ya está registrado en otra obra/,
    )
  })

  it('las obras con SIGROPAM siguen igual: su clave es el SIGROPAM, aunque tengan PE', async () => {
    const o = await crear(ficha({ sigropam: sig(7), pagoEspecie: pe(7) }))
    expect(o).toMatchObject({ sigropam: sig(7), sinSigropam: false, clavePublica: sig(7) })
    const sinPe = await crear(ficha({ sigropam: sig(8) }))
    expect(sinPe.clavePublica).toBe(sig(8))
  })

  it('al darle su SIGROPAM a una obra que no lo tenía, se desmarca y cambia su clave', async () => {
    const o = await crear(ficha({ sinSigropam: true, pagoEspecie: pe(9) }))
    const despues = await payload.update({
      collection: 'obras',
      id: o.id,
      data: { sigropam: sig(9) },
      user: usuario(admin),
      overrideAccess: false,
      depth: 0,
    })
    expect(despues).toMatchObject({
      sigropam: sig(9),
      sinSigropam: false,
      clavePublica: sig(9),
      pagoEspecie: pe(9),
    })
    // Y al revés: marcar la casilla vacía el SIGROPAM y la clave pasa al PE.
    const otra = await payload.update({
      collection: 'obras',
      id: o.id,
      data: { sinSigropam: true },
      user: usuario(admin),
      overrideAccess: false,
      depth: 0,
    })
    expect(otra).toMatchObject({ sigropam: null, clavePublica: pe(9) })
  })

  it('una obra publicada sin SIGROPAM se lee en el sitio por su clave, sin el campo interno', async () => {
    const o = await payload.create({
      collection: 'obras',
      data: ficha({ sinSigropam: true, pagoEspecie: pe(10), publicada: true }) as never,
    })
    const { docs } = await payload.find({
      collection: 'obras',
      where: { and: [{ clavePublica: { equals: pe(10) } }, { publicada: { equals: true } }] },
      overrideAccess: false,
      depth: 0,
    })
    expect(docs.map((d) => d.id)).toEqual([o.id])
    expect(docs[0].clavePublica).toBe(pe(10))
    expect(docs[0]).not.toHaveProperty('pagoEspecie')
  })

  it('el editor en una obra publicada: quitar el SIGROPAM queda en la propuesta; la clave sigue', async () => {
    const o = await payload.create({
      collection: 'obras',
      data: ficha({ sigropam: sig(11), pagoEspecie: pe(11), publicada: true }) as never,
    })
    await payload.update({
      collection: 'obras',
      id: o.id,
      data: { sinSigropam: true },
      user: usuario(editor),
      overrideAccess: false,
      depth: 0,
    })
    const guardada = await porClave(sig(11))
    expect(guardada).toMatchObject({ sigropam: sig(11), clavePublica: sig(11), revision: 'enviada' })
    expect(Object.keys((guardada.propuesta as { cambios: object }).cambios)).toEqual(
      expect.arrayContaining(['sinSigropam']),
    )
  })

  describe('carga por Excel', () => {
    const ENCABEZADOS = [
      'No. SIGROPAM',
      'No. de Pago en Especie',
      'Título',
      'Autor',
      'Fecha de creación',
      'Técnica',
      'Disciplina',
      'Acervo',
    ]
    const fila = (sigropam: string, pago: string, titulo: string) => [
      sigropam,
      pago,
      titulo,
      nombres.autores,
      '1955',
      nombres.tecnicas,
      nombres.disciplinas,
      'MAM',
    ]

    async function llamar(
      ruta: string,
      metodo: 'get' | 'post',
      datos: unknown,
      id?: string,
      q = '',
    ) {
      const req = await createLocalReq({ user: usuario(admin) }, payload)
      req.json = async () => datos
      req.routeParams = id ? { id } : {}
      ;(req as { searchParams: URLSearchParams }).searchParams = new URLSearchParams(q)
      const e = payload.config.endpoints.find((x) => x.path === ruta && x.method === metodo)!
      const r = await e.handler(req)
      return { status: r.status, json: await r.json() }
    }

    // Valida y aplica un archivo; regresa las filas por acción.
    async function cargar(filas: unknown[][], hash: string) {
      const inicio = await llamar('/importar-obras/iniciar', 'post', {
        archivo: `sin-sigropam-${hash[0]}.xlsx`,
        hash,
        encabezados: ENCABEZADOS,
        total: filas.length,
      })
      expect(inicio.status).toBe(200)
      const id = inicio.json.id as string
      importaciones.push(id)
      const lote = await llamar(
        '/importar-obras/:id/filas',
        'post',
        { filas: filas.map((celdas, i) => ({ fila: i + 2, celdas })) },
        id,
      )
      expect(lote.status).toBe(200)
      expect((await llamar('/importar-obras/:id/validado', 'post', {}, id)).status).toBe(200)
      const ver = async (accion: string) =>
        (await llamar('/importar-obras/:id/filas', 'get', {}, id, `accion=${accion}`)).json
          .docs as {
          fila: number
          sigropam: string
          errores?: { columna: string; mensaje: string; ayuda?: string }[]
        }[]
      const resultado = {
        nuevas: await ver('nueva'),
        sinCambios: await ver('sin-cambios'),
        errores: await ver('error'),
      }
      if (resultado.nuevas.length) {
        expect((await llamar('/importar-obras/:id/confirmar', 'post', {}, id)).status).toBe(200)
        for (let i = 0; i < 10; i++) {
          const r = await llamar('/importar-obras/:id/aplicar', 'post', {}, id)
          if (r.json.estado === 'terminada') {
            expect(r.json.resultado).toMatchObject({ fallidas: 0 })
            break
          }
        }
      }
      return resultado
    }

    it('crea la obra sin SIGROPAM con su PE, la reconoce al volver a cargar y rechaza la fila sin ninguno', async () => {
      const filas = [
        fila('', pe(20), `Carga sin SIGROPAM ${s}`),
        fila('', '', `Carga sin nada ${s}`),
        fila(sig(21), '', `Carga con SIGROPAM ${s}`),
        // El PE de una obra que sí tiene SIGROPAM: hay que escribir su SIGROPAM.
        fila('', pe(7), `Carga ajena ${s}`),
      ]
      const r = await cargar(filas, 'c'.repeat(64))
      expect(r.nuevas.map((f) => [f.fila, f.sigropam])).toEqual([
        [2, pe(20)],
        [4, sig(21)],
      ])
      expect(r.errores.map((f) => [f.fila, f.errores![0].columna])).toEqual([
        [3, 'No. SIGROPAM'],
        [5, 'No. de Pago en Especie'],
      ])
      expect(r.errores[0].errores![0].mensaje).toMatch(/Falta el No. SIGROPAM/)
      expect(r.errores[1].errores![0]).toMatchObject({
        mensaje: `El No. de Pago en Especie ${pe(7)} ya está registrado en otra obra (No. SIGROPAM ${sig(7)}).`,
        ayuda: expect.stringMatching(new RegExp(`tiene No. SIGROPAM ${sig(7)}: escríbelo`)),
      })
      expect(await porClave(pe(20))).toMatchObject({
        sigropam: null,
        sinSigropam: true,
        pagoEspecie: pe(20),
        origen: 'excel',
        publicada: false,
      })
      expect((await porClave(sig(21))).sinSigropam).toBe(false)

      // Volver a cargar: por su PE es la misma obra; no se duplica.
      const otra = await cargar([fila('', pe(20), `Carga sin SIGROPAM ${s}`)], 'd'.repeat(64))
      expect(otra.nuevas).toEqual([])
      expect(otra.sinCambios.map((f) => f.sigropam)).toEqual([pe(20)])
      const { rows } = await payload.db.pool.query(
        'SELECT count(*)::int AS n FROM obras WHERE pago_especie = $1',
        [pe(20)],
      )
      expect(rows[0].n).toBe(1)
    })
  })
})
