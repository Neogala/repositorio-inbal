// @vitest-environment node
// Carga de obras por Excel (INBAL-294) contra Postgres real: validar sin tocar obras, confirmar,
// repetir sin duplicar y respetar acervo y revisión del editor. Llama a los endpoints como lo
// hace el panel, con el usuario en la petición.
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLocalReq, getPayload, type Payload } from 'payload'

import type { User } from '../../src/payload-types'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const s = randomBytes(3).toString('hex')
const base = 7_000_000 + Math.floor(Math.random() * 900_000)
const sig = (n: number) => String(base + n)
const ENCABEZADOS = [
  'No. SIGROPAM',
  'Título',
  'Autor',
  'Fecha de creación',
  'Técnica',
  'Disciplina',
  'Acervo',
]

type Resumen = {
  importacion: { estado: string; resultado: Record<string, number> | null }
  porAccion: Record<string, number>
  porResultado: Record<string, number>
  pendientes: number
}

describe('carga de obras por Excel', () => {
  let payload: Payload
  let admin: User
  let editor: User
  let contenidos: User
  let sinAcervo: User
  const terminos: { coleccion: 'autores' | 'tecnicas' | 'disciplinas'; id: number }[] = []
  const importaciones: string[] = []
  let autor = ''
  let tecnica = ''
  let disciplina = ''

  beforeAll(async () => {
    vi.stubEnv('SLACK_WEBHOOK_URL', '')
    const { default: config } = await import('../../src/payload.config')
    payload = await getPayload({ config })
    admin = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: randomBytes(24).toString('hex'),
        rol: 'admin',
      },
    })
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: randomBytes(24).toString('hex'),
        rol: 'editor',
        acervo: 'MAM',
      },
    })
    expect(editor.rol).toBe('editor')
    contenidos = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: randomBytes(24).toString('hex'),
        rol: 'contenidos',
      },
    })
    sinAcervo = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: randomBytes(24).toString('hex'),
        rol: 'editor',
      },
    })
    for (const [coleccion, nombre] of [
      ['autores', `Prueba, Autora ${s}`],
      ['tecnicas', `Óleo de carga ${s}`],
      ['disciplinas', `Pintura de carga ${s}`],
    ] as const) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `INT-${s}-${coleccion}`, nombre },
      })
      terminos.push({ coleccion, id: t.id })
    }
    ;[autor, tecnica, disciplina] = [
      `Prueba, Autora ${s}`,
      `Óleo de carga ${s}`,
      `Pintura de carga ${s}`,
    ]
    const ficha = (n: number, museo: string, publicada: boolean, extra = {}) => ({
      sigropam: sig(n),
      titulo: `Existente ${n}`,
      autor,
      autorCat: terminos[0].id,
      tecnicaCat: terminos[1].id,
      disciplinaCat: terminos[2].id,
      fechaTexto: '1940',
      anioInicio: 1940,
      museo,
      publicada,
      ...extra,
    })
    await payload.create({ collection: 'obras', data: ficha(1, 'MAM', true) })
    await payload.create({ collection: 'obras', data: ficha(2, 'MUNAL', false) })
    // Aprobada por su responsable y aún oculta.
    await payload.create({
      collection: 'obras',
      data: ficha(8, 'MAM', false, { revision: 'aprobada' }),
    })
  })

  afterAll(async () => {
    await payload.db.pool.query('DELETE FROM importaciones WHERE id = ANY($1)', [importaciones])
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(sig) } },
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { usuario: { in: [admin.id, editor.id] } },
    })
    for (const u of [contenidos, sinAcervo]) await payload.delete({ collection: 'users', id: u.id })
    for (const t of terminos) await payload.delete({ collection: t.coleccion, id: t.id })
    await payload.delete({ collection: 'users', id: editor.id })
    await payload.delete({ collection: 'users', id: admin.id })
    await payload.db.pool.end()
    vi.unstubAllEnvs()
  })

  async function llamar(
    usuario: User | null,
    metodo: 'get' | 'post',
    ruta: string,
    datos: unknown = {},
    id?: string,
    query = '',
  ) {
    const req = await createLocalReq(
      { user: usuario ? ({ ...usuario, collection: 'users' } as never) : undefined },
      payload,
    )
    req.json = async () => datos
    req.routeParams = id ? { id } : {}
    ;(req as { searchParams: URLSearchParams }).searchParams = new URLSearchParams(query)
    const endpoint = payload.config.endpoints.find((e) => e.path === ruta && e.method === metodo)
    if (!endpoint) throw new Error(`Falta ${metodo} ${ruta}`)
    const r = await endpoint.handler(req)
    return {
      status: r.status,
      json: r.headers.get('content-type')?.includes('json') ? await r.json() : null,
      r,
    }
  }

  const fila = (n: number, extra: Partial<Record<string, string>> = {}) => {
    const d = {
      sigropam: sig(n),
      titulo: `Obra ${n}`,
      autor,
      fecha: '1950',
      tecnica,
      disciplina,
      acervo: 'MAM',
      ...extra,
    }
    return [d.sigropam, d.titulo, d.autor, d.fecha, d.tecnica, d.disciplina, d.acervo]
  }

  async function validar(usuario: User, filas: string[][]) {
    const inicio = await llamar(usuario, 'post', '/importar-obras/iniciar', {
      archivo: 'prueba.xlsx',
      hash: 'a'.repeat(64),
      encabezados: ENCABEZADOS,
      total: filas.length,
    })
    expect(inicio.status).toBe(200)
    const id = inicio.json.id as string
    importaciones.push(id)
    const lote = filas.map((celdas, i) => ({ fila: i + 2, celdas }))
    expect(
      (await llamar(usuario, 'post', '/importar-obras/:id/filas', { filas: lote }, id)).status,
    ).toBe(200)
    // Reenviar el mismo lote (corte de red) no duplica filas.
    expect(
      (await llamar(usuario, 'post', '/importar-obras/:id/filas', { filas: lote }, id)).status,
    ).toBe(200)
    expect((await llamar(usuario, 'post', '/importar-obras/:id/validado', {}, id)).status).toBe(200)
    const resumen = (await llamar(usuario, 'get', '/importar-obras/:id', {}, id)).json as Resumen
    return { id, resumen }
  }

  async function aplicar(usuario: User, id: string) {
    expect((await llamar(usuario, 'post', '/importar-obras/:id/confirmar', {}, id)).status).toBe(
      200,
    )
    for (let i = 0; i < 10; i++) {
      const r = await llamar(usuario, 'post', '/importar-obras/:id/aplicar', {}, id)
      expect(r.status).toBe(200)
      if (r.json.estado === 'terminada') return r.json.resultado as Record<string, number>
    }
    throw new Error('La carga no terminó')
  }

  const obra = async (n: number) =>
    (
      await payload.find({
        collection: 'obras',
        where: { sigropam: { equals: sig(n) } },
        depth: 0,
        limit: 1,
      })
    ).docs[0]

  it('valida sesión y estructura antes de abrir la carga', async () => {
    expect((await llamar(null, 'post', '/importar-obras/iniciar')).status).toBe(401)
    // Contenidos no edita fichas y un editor sin acervo no tiene dónde cargar.
    for (const u of [contenidos, sinAcervo]) {
      expect((await llamar(u, 'get', '/importar-obras/plantilla')).status).toBe(403)
      expect((await llamar(u, 'post', '/importar-obras/iniciar', {})).status).toBe(403)
    }
    const r = await llamar(admin, 'post', '/importar-obras/iniciar', {
      archivo: 'x.xlsx',
      encabezados: ['No. SIGROPAM', 'Título'],
      total: 1,
    })
    expect(r.status).toBe(400)
    expect(r.json.errors[0].message).toMatch(
      /Faltan columnas obligatorias: Autor, Fecha de creación, Técnica, Disciplina, Acervo/,
    )
    const plantilla = await llamar(admin, 'get', '/importar-obras/plantilla')
    expect(plantilla.status).toBe(200)
    expect((await plantilla.r.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  })

  it('la vista previa cuenta y explica sin tocar obras; cancelar no modifica nada', async () => {
    const { id, resumen } = await validar(admin, [
      fila(3),
      fila(1, { titulo: 'Título nuevo' }),
      fila(4, { tecnica: 'Técnica inexistente' }),
      fila(3, { titulo: 'Repetida' }),
      fila(5, { acervo: 'BAJA DEL ACERVO INBAL' }),
    ])
    expect(resumen.porAccion).toEqual({
      nueva: 1,
      actualizar: 1,
      'sin-cambios': 0,
      omitida: 1,
      error: 2,
    })
    const errores = await llamar(admin, 'get', '/importar-obras/:id/filas', {}, id, 'accion=error')
    expect(
      errores.json.docs.map(
        (f: { fila: number; errores: { columna: string; mensaje: string }[] }) => [
          f.fila,
          f.errores[0].columna,
        ],
      ),
    ).toEqual([
      [4, 'Técnica'],
      [5, 'No. SIGROPAM'],
    ])
    const cambios = await llamar(
      admin,
      'get',
      '/importar-obras/:id/filas',
      {},
      id,
      'accion=actualizar',
    )
    expect(cambios.json.docs[0].cambios).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          campo: 'titulo',
          etiqueta: 'Título',
          antes: 'Existente 1',
          ahora: 'Título nuevo',
        }),
      ]),
    )
    expect(await obra(3)).toBeUndefined()
    expect((await obra(1)).titulo).toBe('Existente 1')
    expect((await llamar(admin, 'post', '/importar-obras/:id/cancelar', {}, id)).json.estado).toBe(
      'cancelada',
    )
    const { rows } = await payload.db.pool.query(
      'SELECT count(*)::int AS n FROM importaciones_filas WHERE importacion=$1',
      [id],
    )
    expect(rows[0].n).toBe(0)
    expect(await obra(3)).toBeUndefined()
    // Otro usuario no ve ni confirma la carga ajena.
    expect((await llamar(editor, 'post', '/importar-obras/:id/confirmar', {}, id)).status).toBe(404)
  })

  it('confirmar crea ocultas, actualiza, registra en la bitácora y repetir no duplica', async () => {
    const filas = [
      fila(3),
      fila(1, { titulo: 'Título nuevo' }),
      fila(4, { tecnica: 'Inexistente' }),
    ]
    const { id } = await validar(admin, filas)
    const resultado = await aplicar(admin, id)
    // INBAL-310: la fila con error cuenta como rechazada, aparte de las omitidas.
    expect(resultado).toMatchObject({
      procesadas: 3,
      creadas: 1,
      actualizadas: 1,
      fallidas: 0,
      rechazadas: 1,
      omitidas: 0,
    })
    const nueva = await obra(3)
    expect(nueva).toMatchObject({
      publicada: false,
      origen: 'excel',
      tecnica,
      disciplina,
      fechaTexto: '1950',
      museo: 'MAM',
    })
    // La carga nunca confirma derechos: eso es de quien valida derechos.
    expect(['por-confirmar', 'restringida']).toContain(nueva.derechos)
    expect((await obra(1)).titulo).toBe('Título nuevo')
    const bitacora = await payload.find({
      collection: 'bitacora',
      where: { usuario: { equals: admin.id } },
      depth: 0,
    })
    expect(bitacora.docs.map((b) => b.accion)).toEqual(['importo'])
    expect(bitacora.docs[0]).toMatchObject({ obraTitulo: 'Carga de Excel: prueba.xlsx' })
    expect(bitacora.docs[0].resumen).toMatch(
      /^3 filas procesadas: creadas 1, actualizadas 1.*rechazadas por errores 1/,
    )

    const otra = await validar(admin, filas)
    expect(otra.resumen.porAccion).toMatchObject({
      nueva: 0,
      actualizar: 0,
      'sin-cambios': 2,
      error: 1,
    })
    const repetida = await aplicar(admin, otra.id)
    expect(repetida).toMatchObject({ creadas: 0, actualizadas: 0, sinCambios: 2 })
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { sigropam: { equals: sig(3) } },
    })
    expect(totalDocs).toBe(1)
  })

  it('no pisa una obra que cambió después de la vista previa', async () => {
    const { id } = await validar(admin, [fila(1, { titulo: 'Desde el Excel' })])
    await payload.update({
      collection: 'obras',
      id: (await obra(1)).id,
      data: { titulo: 'Editada en el panel' },
    })
    const resultado = await aplicar(admin, id)
    expect(resultado).toMatchObject({ fallidas: 1, actualizadas: 0 })
    expect((await obra(1)).titulo).toBe('Editada en el panel')
  })

  it('el editor solo carga en su acervo y lo publicado pasa a revisión', async () => {
    const { id, resumen } = await validar(editor, [
      fila(6, { acervo: 'MUNAL' }),
      fila(2, { titulo: 'Cambio en MUNAL' }),
      fila(1, { titulo: 'Propuesta del editor' }),
      fila(7),
      fila(8, { titulo: 'Corrección tras aprobar' }),
    ])
    expect(resumen.porAccion).toMatchObject({ error: 2, actualizar: 2, nueva: 1 })
    const errores = await llamar(editor, 'get', '/importar-obras/:id/filas', {}, id, 'accion=error')
    expect(
      errores.json.docs.map((f: { errores: { mensaje: string }[] }) => f.errores[0].mensaje),
    ).toEqual([
      expect.stringMatching(/El acervo MUNAL no está asignado a tu usuario/),
      // La obra de otro acervo no la ve, pero tampoco se puede duplicar ni tocar.
      expect.stringMatching(/Ya existe una obra con este No. SIGROPAM en un acervo que no/),
    ])
    const resultado = await aplicar(editor, id)
    expect(resultado).toMatchObject({ creadas: 1, actualizadas: 2, porAprobar: 1, fallidas: 0 })
    const publicada = await obra(1)
    expect(publicada.titulo).toBe('Editada en el panel')
    expect(publicada.revision).toBe('enviada')
    expect((publicada.propuesta as { cambios: Record<string, unknown> }).cambios).toEqual({
      titulo: 'Propuesta del editor',
    })
    const nueva = await obra(7)
    expect(nueva.publicada).toBe(false)
    // Quien la preparó no puede aprobarla.
    expect(nueva.revisionAutores).toEqual([{ id: editor.id, como: ['creo'] }])
    expect((await obra(2)).titulo).toBe('Existente 2')
    // Editar una obra aprobada y oculta la regresa a revisión, como en el panel.
    const aprobada = await obra(8)
    expect(aprobada).toMatchObject({ titulo: 'Corrección tras aprobar', revision: 'enviada' })
    expect(aprobada.revisionAutores).toEqual([{ id: editor.id, como: ['edito'] }])
    const pendiente = await payload.find({
      collection: 'bitacora',
      where: { and: [{ usuario: { equals: editor.id } }, { estado: { equals: 'pendiente' } }] },
      depth: 0,
    })
    // Por aprobar: la propuesta de la publicada y la aprobada que regresó a revisión.
    expect(pendiente.docs.map((b) => b.obra).sort()).toEqual(
      [(await obra(1)).id, aprobada.id].sort(),
    )
  })

  // INBAL-249: una obra en la papelera sigue ocupando su No. SIGROPAM.
  it('una obra en la papelera no se vuelve a crear: pide restaurarla', async () => {
    const enPapelera = await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig(9),
        titulo: 'En la papelera',
        autor,
        museo: 'MAM',
        fechaTexto: 'S/F',
        tecnica,
        disciplina,
      },
    })
    await payload.update({
      collection: 'obras',
      id: enPapelera.id,
      data: { deletedAt: new Date().toISOString() },
    })
    const { id, resumen } = await validar(admin, [fila(9, { titulo: 'Otra vez' })])
    expect(resumen.porAccion).toMatchObject({ error: 1 })
    const errores = await llamar(admin, 'get', '/importar-obras/:id/filas', {}, id, 'accion=error')
    expect(errores.json.docs[0].errores[0].mensaje).toMatch(/está en la papelera/)
    const sigue = await payload.findByID({ collection: 'obras', id: enPapelera.id, trash: true })
    expect(sigue.titulo).toBe('En la papelera')
  })
})
