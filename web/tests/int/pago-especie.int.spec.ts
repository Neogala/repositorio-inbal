// @vitest-environment node
// INBAL-330: No. de Pago en Especie contra Postgres real. Se guarda junto al No. SIGROPAM, es
// opcional, valida PE- y cinco dígitos, no se repite, sigue el flujo de propuestas del editor,
// no sale al público, se busca en el panel y la carga por Excel lo valida igual.
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLocalReq, getPayload, type Payload } from 'payload'

import type { User } from '../../src/payload-types'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const s = randomBytes(3).toString('hex')
const base = 8_100_000 + Math.floor(Math.random() * 800_000)
const sig = (n: number) => String(base + n)
// Cinco dígitos que no choquen entre corridas.
const pe0 = 10_000 + Math.floor(Math.random() * 80_000)
const pe = (n: number) => `PE-${String(pe0 + n).padStart(5, '0')}`

describe('No. de Pago en Especie', () => {
  let payload: Payload
  let admin: User
  let editor: User
  const terminos: { coleccion: 'autores' | 'tecnicas' | 'disciplinas'; id: number }[] = []
  const importaciones: string[] = []
  let autor = ''
  let tecnica = ''
  let disciplina = ''

  const usuario = (u: User) => ({ ...u, collection: 'users' }) as never
  const ficha = (n: number, extra: Record<string, unknown> = {}) => ({
    sigropam: sig(n),
    titulo: `Pago en especie ${n}`,
    autor,
    autorCat: terminos[0].id,
    tecnicaCat: terminos[1].id,
    disciplinaCat: terminos[2].id,
    fechaTexto: '1960',
    museo: 'MAM',
    ...extra,
  })
  // Como guarda el panel: con la persona y sus permisos.
  const crear = (u: User, data: Record<string, unknown>) =>
    payload.create({
      collection: 'obras',
      data: data as never,
      user: usuario(u),
      overrideAccess: false,
    })
  const obra = async (n: number) =>
    (
      await payload.find({
        collection: 'obras',
        where: { sigropam: { equals: sig(n) } },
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
    for (const [coleccion, nombre] of [
      ['autores', `Prueba, Pago ${s}`],
      ['tecnicas', `Óleo de pago ${s}`],
      ['disciplinas', `Pintura de pago ${s}`],
    ] as const) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `PE-${s}-${coleccion}`, nombre },
      })
      terminos.push({ coleccion, id: t.id })
    }
    ;[autor, tecnica, disciplina] = [
      `Prueba, Pago ${s}`,
      `Óleo de pago ${s}`,
      `Pintura de pago ${s}`,
    ]
  })

  afterAll(async () => {
    await payload.db.pool.query('DELETE FROM importaciones WHERE id = ANY($1)', [importaciones])
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: Array.from({ length: 20 }, (_, i) => sig(i)) } },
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

  it('guarda el No. SIGROPAM y el de Pago en Especie juntos, con sus ceros', async () => {
    const o = await crear(admin, ficha(1, { pagoEspecie: pe(1) }))
    expect(o.sigropam).toBe(sig(1))
    expect(o.pagoEspecie).toBe(pe(1))
    const { rows } = await payload.db.pool.query(
      'SELECT sigropam, pago_especie FROM obras WHERE id=$1',
      [o.id],
    )
    expect(rows[0]).toEqual({ sigropam: sig(1), pago_especie: pe(1) })
    // Se escribe en minúsculas o con espacios: se guarda normalizado.
    const o2 = await crear(admin, ficha(2, { pagoEspecie: ` ${pe(2).toLowerCase()} ` }))
    expect(o2.pagoEspecie).toBe(pe(2))
  })

  it('es opcional: sin él o vacío la obra se guarda con el campo vacío', async () => {
    expect((await crear(admin, ficha(3))).pagoEspecie ?? null).toBeNull()
    expect((await crear(admin, ficha(4, { pagoEspecie: '' }))).pagoEspecie).toBeNull()
    // Varias obras sin número no chocan con el índice único.
    expect((await obra(3)).pagoEspecie ?? null).toBeNull()
  })

  it('rechaza un valor incompleto o con otro formato con un mensaje claro', async () => {
    expect(await mensaje(crear(admin, ficha(5, { pagoEspecie: 'PE-125' })))).toMatch(
      /incompleto: lleva cinco dígitos después de PE-, por ejemplo PE-00125/,
    )
    expect(await mensaje(crear(admin, ficha(5, { pagoEspecie: 'PE-0012A' })))).toMatch(
      /lleva PE- y cinco dígitos, por ejemplo PE-00125/,
    )
    expect(await obra(5)).toBeUndefined()
  })

  it('no se repite entre obras, aunque la otra esté en la papelera', async () => {
    expect(await mensaje(crear(admin, ficha(6, { pagoEspecie: pe(1) })))).toBe(
      `El No. de Pago en Especie ${pe(1)} ya está registrado en otra obra (No. SIGROPAM ${sig(1)}).`,
    )
    const enPapelera = await crear(admin, ficha(7, { pagoEspecie: pe(7) }))
    await payload.update({
      collection: 'obras',
      id: enPapelera.id,
      data: { deletedAt: new Date().toISOString() },
    })
    expect(await mensaje(crear(admin, ficha(6, { pagoEspecie: pe(7) })))).toMatch(
      new RegExp(`No. SIGROPAM ${sig(7)}`),
    )
  })

  it('editarlo no altera el No. SIGROPAM ni los demás datos', async () => {
    const antes = await obra(2)
    const despues = await payload.update({
      collection: 'obras',
      id: antes.id,
      data: { pagoEspecie: pe(12) },
      user: usuario(admin),
      overrideAccess: false,
      depth: 0,
    })
    expect(despues.pagoEspecie).toBe(pe(12))
    for (const c of ['sigropam', 'titulo', 'autor', 'museo', 'fechaTexto'] as const)
      expect(despues[c]).toEqual(antes[c])
    // Volver a guardar con su mismo número no lo cuenta como repetido.
    const otraVez = await payload.update({
      collection: 'obras',
      id: antes.id,
      data: { titulo: 'Mismo número', pagoEspecie: pe(12) },
      user: usuario(admin),
      overrideAccess: false,
      depth: 0,
    })
    expect(otraVez.pagoEspecie).toBe(pe(12))
  })

  it('en una obra publicada lo del editor queda en la propuesta hasta que se apruebe', async () => {
    const publicada = await payload.create({
      collection: 'obras',
      data: ficha(8, { publicada: true }) as never,
    })
    await payload.update({
      collection: 'obras',
      id: publicada.id,
      data: { pagoEspecie: pe(8) },
      user: usuario(editor),
      overrideAccess: false,
      depth: 0,
    })
    const guardada = await obra(8)
    expect(guardada.pagoEspecie ?? null).toBeNull()
    expect(guardada.revision).toBe('enviada')
    expect((guardada.propuesta as { cambios: Record<string, unknown> }).cambios).toEqual({
      pagoEspecie: pe(8),
    })
    // El editor sigue viendo lo que propuso.
    const suya = await payload.findByID({
      collection: 'obras',
      id: publicada.id,
      user: usuario(editor),
      overrideAccess: false,
      depth: 0,
    })
    expect(suya.pagoEspecie).toBe(pe(8))
  })

  it('el sitio público no lo recibe ni deja buscar por él', async () => {
    const publica = await payload.create({
      collection: 'obras',
      data: ficha(9, { publicada: true, pagoEspecie: pe(9) }) as never,
    })
    const vista = await payload.findByID({
      collection: 'obras',
      id: publica.id,
      overrideAccess: false,
      depth: 0,
    })
    expect(vista.sigropam).toBe(sig(9))
    expect(vista).not.toHaveProperty('pagoEspecie')
    await expect(
      payload.find({
        collection: 'obras',
        where: { pagoEspecie: { equals: pe(9) } },
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('el panel encuentra la obra por su No. de Pago en Especie', async () => {
    // Como la galería de Obras: título, autor, técnica o SIGROPAM, o el No. de Pago en Especie.
    const buscar = (q: string) =>
      payload.find({
        collection: 'obras',
        where: { or: [{ busqueda: { like: q.toLowerCase() } }, { pagoEspecie: { like: q } }] },
        user: usuario(admin),
        overrideAccess: false,
        depth: 0,
      })
    for (const q of [pe(1), pe(1).slice(3), pe(1).toLowerCase()])
      expect((await buscar(q)).docs.map((d) => d.sigropam)).toEqual([sig(1)])
    // Los conteos de los filtros de la galería cuentan igual.
    const req = await createLocalReq({ user: usuario(admin) }, payload)
    ;(req as { searchParams: URLSearchParams }).searchParams = new URLSearchParams({ q: pe(1) })
    const conteos = payload.config.endpoints.find((e) => e.path === '/obras-panel/conteos')!
    const r = await (await conteos.handler(req)).json()
    expect(r.estados.todas).toBe(1)
    expect(r.acervos.MAM).toBe(1)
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
    const fila = (n: number, pago: string | number) => [
      sig(n),
      pago,
      `Carga ${n}`,
      autor,
      '1955',
      tecnica,
      disciplina,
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

    it('crea con su columna propia y rechaza formato malo, ocupado o repetido', async () => {
      const inicio = await llamar('/importar-obras/iniciar', 'post', {
        archivo: 'pago-especie.xlsx',
        hash: 'b'.repeat(64),
        encabezados: ENCABEZADOS,
        total: 6,
      })
      expect(inicio.status).toBe(200)
      const id = inicio.json.id as string
      importaciones.push(id)
      const filas = [
        fila(10, pe(10)),
        fila(11, 'PE-125'),
        fila(13, 125),
        fila(14, pe(1)),
        fila(15, pe(10)),
        fila(16, ''),
      ]
      expect(
        (
          await llamar(
            '/importar-obras/:id/filas',
            'post',
            { filas: filas.map((celdas, i) => ({ fila: i + 2, celdas })) },
            id,
          )
        ).status,
      ).toBe(200)
      expect((await llamar('/importar-obras/:id/validado', 'post', {}, id)).status).toBe(200)
      const errores = await llamar('/importar-obras/:id/filas', 'get', {}, id, 'accion=error')
      expect(
        errores.json.docs.map(
          (f: {
            fila: number
            errores: { columna: string; mensaje: string; celda?: string }[]
          }) => [f.fila, f.errores[0].columna, f.errores[0].celda, f.errores[0].mensaje],
        ),
      ).toEqual([
        [3, 'No. de Pago en Especie', 'B3', expect.stringMatching(/incompleto/)],
        [4, 'No. de Pago en Especie', 'B4', expect.stringMatching(/incompleto/)],
        [
          5,
          'No. de Pago en Especie',
          'B5',
          `El No. de Pago en Especie ${pe(1)} ya está registrado en otra obra (No. SIGROPAM ${sig(1)}).`,
        ],
        [
          6,
          'No. de Pago en Especie',
          'B6',
          expect.stringMatching(/Repetido en el archivo; ya viene en la fila 2/),
        ],
      ])

      expect((await llamar('/importar-obras/:id/confirmar', 'post', {}, id)).status).toBe(200)
      for (let i = 0; i < 10; i++) {
        const r = await llamar('/importar-obras/:id/aplicar', 'post', {}, id)
        if (r.json.estado === 'terminada') {
          expect(r.json.resultado).toMatchObject({ creadas: 2, fallidas: 0 })
          break
        }
      }
      expect((await obra(10)).pagoEspecie).toBe(pe(10))
      expect((await obra(16)).pagoEspecie ?? null).toBeNull()
      for (const n of [11, 13, 14, 15]) expect(await obra(n)).toBeUndefined()
    })
  })
})
