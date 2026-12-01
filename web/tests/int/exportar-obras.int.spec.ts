// @vitest-environment node
// Exportación de fichas de obra a Excel desde el panel (INBAL-327) contra Postgres real:
// permisos y acervo en cada paso, mismo alcance que la galería, miniaturas reales desde la
// variante ya generada, bitácora y que nada de las obras cambie. Llama a los endpoints como
// el panel, con el usuario en la petición.
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import ExcelJS from 'exceljs'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLocalReq, getPayload, type Payload, type Where } from 'payload'

import { armarLibro } from '../../src/lib/exportar/libro'
import { condicionesGaleria, leerFiltrosGaleria } from '../../src/lib/filtros-galeria'
import { hojasPanel } from '../../src/lib/exportar/obras'
import type { Lote } from '../../src/lib/exportar/partes'
import type { User } from '../../src/payload-types'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const s = randomBytes(3).toString('hex')
const base = 8_000_000 + Math.floor(Math.random() * 900_000)
const sig = (n: number) => String(base + n)
const marca = `Exportable ${s}`
const variante = path.resolve(process.cwd(), 'media', `exportar-${s}-480.webp`)

describe('exportar fichas a Excel', () => {
  let payload: Payload
  let admin: User
  let contenidos: User
  let editor: User
  let sinAcervo: User
  // INBAL-327: sin la casilla "Puede exportar a Excel".
  let editorSinPermiso: User
  let contenidosSinPermiso: User
  let adminSinCasilla: User
  let imagen: number
  let rota: number
  const terminos: { coleccion: 'autores' | 'tecnicas' | 'disciplinas'; id: number }[] = []
  const obras: Record<number, number> = {}

  beforeAll(async () => {
    vi.stubEnv('SLACK_WEBHOOK_URL', '')
    const { default: config } = await import('../../src/payload.config')
    payload = await getPayload({ config })
    const usuario = (rol: User['rol'], acervo?: string, exportaExcel = true) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${randomUUID()}@pruebas.invalid`,
          password: randomBytes(24).toString('hex'),
          rol,
          exportaExcel,
          ...(acervo ? { acervo } : {}),
        },
      })
    admin = await usuario('admin')
    contenidos = await usuario('contenidos')
    editor = await usuario('editor', 'MAM')
    sinAcervo = await usuario('editor')
    editorSinPermiso = await usuario('editor', 'MAM', false)
    contenidosSinPermiso = await usuario('contenidos', undefined, false)
    adminSinCasilla = await usuario('admin', undefined, false)

    for (const [coleccion, nombre, activo] of [
      ['autores', `Exportada, Autora ${s}`, true],
      ['tecnicas', `Técnica retirada ${s}`, false],
      ['disciplinas', `Disciplina ${s}`, true],
    ] as const) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `EXP-${s}-${coleccion}`, nombre, activo },
      })
      terminos.push({ coleccion, id: t.id })
    }
    // Imágenes propias, sin depender de las semillas: una con su variante en media/ (lo que lee
    // la exportación en local) y otra cuyo archivo no existe.
    await mkdir(path.dirname(variante), { recursive: true })
    await sharp({ create: { width: 480, height: 320, channels: 3, background: '#1e5b4f' } })
      .webp()
      .toFile(variante)
    imagen = (
      await payload.db.create({
        collection: 'media',
        data: {
          alt: `Exportable ${s}`,
          filename: `exportar-${s}.jpg`,
          mimeType: 'image/jpeg',
          width: 1200,
          height: 800,
          sizes: {
            miniatura: {
              filename: path.basename(variante),
              width: 480,
              height: 320,
              mimeType: 'image/webp',
            },
          },
        },
      })
    ).id as number
    rota = (
      await payload.db.create({
        collection: 'media',
        data: {
          alt: `Rota ${s}`,
          filename: `no-existe-${s}.jpg`,
          mimeType: 'image/jpeg',
          sizes: {
            miniatura: {
              filename: `no-existe-${s}-480.webp`,
              width: 480,
              height: 300,
              mimeType: 'image/webp',
            },
          },
        },
      })
    ).id as number

    const ficha = (n: number, extra: Record<string, unknown> = {}) => ({
      sigropam: sig(n),
      titulo: `${marca} ${n}`,
      autor: `Exportada, Autora ${s}`,
      autorCat: terminos[0].id,
      tecnicaCat: terminos[1].id,
      disciplinaCat: terminos[2].id,
      fechaTexto: 'ca. 1930',
      anioInicio: 1930,
      museo: 'MAM',
      publicada: false,
      ...extra,
    })
    for (const [n, extra] of [
      [1, { publicada: true, imagen: imagen, galeria: [rota] }],
      [2, { imagen: rota, descripcion: '=HYPERLINK("http://x","y")\nsegunda línea' }],
      [3, {}],
      [4, { museo: 'MUNAL', imagen: imagen }],
      [5, { publicada: true }],
    ] as const) {
      const o = await payload.create({ collection: 'obras', data: ficha(n, extra) as never })
      obras[n] = o.id
    }
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3, 4, 5].map(sig) } },
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { usuario: { in: [admin.id, contenidos.id, editor.id, adminSinCasilla.id] } },
    })
    for (const id of [rota, imagen])
      await payload.db.deleteOne({ collection: 'media', where: { id: { equals: id } } })
    await rm(variante, { force: true })
    for (const t of terminos) await payload.delete({ collection: t.coleccion, id: t.id })
    for (const u of [
      admin,
      contenidos,
      editor,
      sinAcervo,
      editorSinPermiso,
      contenidosSinPermiso,
      adminSinCasilla,
    ])
      await payload.delete({ collection: 'users', id: u.id })
    await payload.db.pool.end()
    vi.unstubAllEnvs()
  })

  async function llamar(usuario: User | null, ruta: string, datos: unknown = {}, id?: number) {
    const req = await createLocalReq(
      { user: usuario ? ({ ...usuario, collection: 'users' } as never) : undefined },
      payload,
    )
    req.json = async () => datos
    req.routeParams = id ? { id: String(id) } : {}
    const endpoint = payload.config.endpoints.find((e) => e.path === ruta && e.method === 'post')
    if (!endpoint) throw new Error(`Falta ${ruta}`)
    const r = await endpoint.handler(req)
    return { status: r.status, json: await r.json() }
  }

  const filtros = (extra = {}) => ({
    q: marca,
    acervo: '',
    estado: 'todas',
    orden: 'titulo',
    ...extra,
  })

  it('pide sesión y permiso de exportar', async () => {
    expect((await llamar(null, '/exportar-obras/contar', { alcance: 'todo' })).status).toBe(401)
    for (const ruta of [
      '/exportar-obras/contar',
      '/exportar-obras/iniciar',
      '/exportar-obras/lote',
    ])
      expect((await llamar(sinAcervo, ruta, { alcance: 'todo', ids: [obras[1]] })).status).toBe(403)
    const r = await llamar(admin, '/exportar-obras/contar', { alcance: 'cualquiera' })
    expect(r.status).toBe(400)
    expect(r.json.errors[0].message).toMatch(/Elige qué obras/)
    expect(
      (await llamar(admin, '/exportar-obras/contar', { alcance: 'seleccion', ids: [] })).status,
    ).toBe(400)
  })

  it('exportar es un permiso por usuario en el botón y en cada paso', async () => {
    const pasos = [
      '/exportar-obras/contar',
      '/exportar-obras/iniciar',
      '/exportar-obras/lote',
    ] as const
    for (const u of [editorSinPermiso, contenidosSinPermiso])
      for (const ruta of pasos) {
        const r = await llamar(u, ruta, { alcance: 'todo', ids: [obras[1]] })
        expect(r.status).toBe(403)
        expect(r.json.errors[0].message).toMatch(/No tienes permiso para exportar/)
      }
    // El superadministrador siempre puede, aunque su casilla esté apagada.
    expect(
      (await llamar(adminSinCasilla, '/exportar-obras/contar', { alcance: 'todo' })).status,
    ).toBe(200)

    // Si el permiso se quita a la mitad, el siguiente lote y el cierre ya no salen.
    const inicio = await llamar(editor, '/exportar-obras/iniciar', {
      alcance: 'seleccion',
      ids: [obras[1]],
    })
    expect(inicio.status).toBe(200)
    await payload.update({ collection: 'users', id: editor.id, data: { exportaExcel: false } })
    try {
      const sinPermiso = { ...editor, exportaExcel: false }
      expect(
        (await llamar(sinPermiso, '/exportar-obras/lote', { ids: [obras[1]], miniaturas: false }))
          .status,
      ).toBe(403)
      expect(
        (await llamar(sinPermiso, '/exportar-obras/:id/terminar', {}, inicio.json.registro)).status,
      ).toBe(403)
    } finally {
      await payload.update({ collection: 'users', id: editor.id, data: { exportaExcel: true } })
      await payload.delete({ collection: 'bitacora', id: inicio.json.registro })
    }
  })

  it('solo el superadministrador cambia la casilla de exportar', async () => {
    // Un editor no se la puede dar a sí mismo (el campo se ignora).
    const yo = await payload.update({
      collection: 'users',
      id: editorSinPermiso.id,
      data: { exportaExcel: true },
      user: editorSinPermiso,
      overrideAccess: false,
    })
    expect(yo.exportaExcel).toBe(false)
    const dado = await payload.update({
      collection: 'users',
      id: editorSinPermiso.id,
      data: { exportaExcel: true },
      user: admin,
      overrideAccess: false,
    })
    expect(dado.exportaExcel).toBe(true)
    await payload.update({
      collection: 'users',
      id: editorSinPermiso.id,
      data: { exportaExcel: false },
      overrideAccess: true,
    })
    // Las cuentas nuevas empiezan sin el permiso.
    const nueva = await payload.create({
      collection: 'users',
      data: {
        email: `${randomUUID()}@pruebas.invalid`,
        password: randomBytes(24).toString('hex'),
        rol: 'contenidos',
      },
    })
    expect(nueva.exportaExcel).toBe(false)
    await payload.delete({ collection: 'users', id: nueva.id })
  })

  it('filtra por autor del catálogo, también las obras aún sin ligar', async () => {
    const autor = terminos[0].id
    const sinLigar = await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig(9),
        titulo: `Sin ligar ${s}`,
        autor: `Exportada, Autora ${s}`,
        fechaTexto: 'S/F',
        museo: 'MAM',
      },
    })
    try {
      // El nombre sale del catálogo, no de lo que mande el navegador.
      const porAutor = {
        q: '',
        acervo: '',
        estado: 'todas',
        orden: 'titulo',
        autor: { id: autor, nombre: 'otro' },
      }
      const r = await llamar(admin, '/exportar-obras/contar', {
        alcance: 'filtros',
        filtros: porAutor,
      })
      expect(r.json.total).toBe(6)
      expect(
        (await llamar(editor, '/exportar-obras/contar', { alcance: 'filtros', filtros: porAutor }))
          .json.total,
      ).toBe(5)
      const otro = { ...porAutor, autor: { id: 999_999_999, nombre: `Exportada, Autora ${s}` } }
      expect(
        (await llamar(admin, '/exportar-obras/contar', { alcance: 'filtros', filtros: otro })).json
          .total,
      ).toBe(0)

      const inicio = await llamar(admin, '/exportar-obras/iniciar', {
        alcance: 'filtros',
        filtros: { ...porAutor, q: marca },
      })
      expect(inicio.json.ids).toHaveLength(5)
      expect(inicio.json.filtros).toContain(`autor Exportada, Autora ${s}`)
      const registro = await payload.findByID({ collection: 'bitacora', id: inicio.json.registro })
      expect(registro.resumen).toContain(`autor Exportada, Autora ${s}`)
      await payload.delete({ collection: 'bitacora', id: registro.id })

      // Los conteos de la galería usan el mismo filtro.
      const conteos = payload.config.endpoints.find((e) => e.path === '/obras-panel/conteos')!
      const req = await createLocalReq(
        { user: { ...admin, collection: 'users' } as never },
        payload,
      )
      Object.defineProperty(req, 'searchParams', {
        value: new URLSearchParams({
          q: '',
          acervo: '',
          estado: 'todas',
          autor: String(autor),
        }),
      })
      const c = await (await conteos.handler(req)).json()
      expect(c.estados.todas).toBe(6)
      expect(c.acervos).toMatchObject({ '': 6, MAM: 5, MUNAL: 1 })
    } finally {
      await payload.delete({ collection: 'obras', id: sinLigar.id, trash: true })
    }
  })

  it('cuenta lo mismo que la galería y respeta el acervo de cada quien', async () => {
    const contar = async (u: User, d: Record<string, unknown>) =>
      (await llamar(u, '/exportar-obras/contar', d)).json
    // Resultados filtrados: la búsqueda de la galería, todas las páginas.
    expect((await contar(admin, { alcance: 'filtros', filtros: filtros() })).total).toBe(5)
    expect((await contar(contenidos, { alcance: 'filtros', filtros: filtros() })).total).toBe(5)
    expect((await contar(editor, { alcance: 'filtros', filtros: filtros() })).total).toBe(4)
    expect(
      (await contar(admin, { alcance: 'filtros', filtros: filtros({ estado: 'publicadas' }) }))
        .total,
    ).toBe(2)
    expect(
      (await contar(admin, { alcance: 'filtros', filtros: filtros({ acervo: 'MUNAL' }) })).total,
    ).toBe(1)
    // Selección: una obra de otro acervo no entra para el editor.
    const sel = { alcance: 'seleccion', ids: [obras[1], obras[4], obras[1]] }
    expect((await contar(admin, sel)).total).toBe(2)
    expect((await contar(editor, sel)).total).toBe(1)
    // Todo lo autorizado: el editor solo su acervo.
    const todoEditor = (await contar(editor, { alcance: 'todo' })).total
    const mam = await payload.count({ collection: 'obras', where: { museo: { equals: 'MAM' } } })
    expect(todoEditor).toBe(mam.totalDocs)
    const r = await contar(admin, { alcance: 'filtros', filtros: filtros() })
    expect(r.conMiniaturas).toMatchObject({ total: 5, archivos: 1 })
    expect(r.sinMiniaturas).toMatchObject({ total: 5, archivos: 1 })
  })

  it('iniciar fija las mismas fichas y en el mismo orden que la galería, sin la papelera', async () => {
    const enPapelera = await payload.create({
      collection: 'obras',
      data: {
        sigropam: sig(6),
        titulo: `${marca} 6`,
        autor: `Exportada, Autora ${s}`,
        museo: 'MAM',
        publicada: true,
      } as never,
    })
    await payload.update({
      collection: 'obras',
      id: enPapelera.id,
      data: { deletedAt: new Date().toISOString() },
    })
    // Lo que devolvía antes: payload.find con el acceso del usuario.
    const comoGaleria = async (u: User, where: Where, orden: string) =>
      (
        await payload.find({
          collection: 'obras',
          where,
          sort: [orden, 'id'],
          select: { sigropam: true },
          depth: 0,
          pagination: false,
          overrideAccess: false,
          user: u,
        })
      ).docs.map((d) => d.id)
    const iniciar = async (u: User, d: Record<string, unknown>) => {
      const r = await llamar(u, '/exportar-obras/iniciar', d)
      expect(r.status).toBe(200)
      await payload.delete({ collection: 'bitacora', id: r.json.registro })
      return r.json.ids as number[]
    }
    try {
      for (const orden of ['autor', 'titulo', '-updatedAt', 'anioInicio']) {
        const f = filtros({ orden })
        const where = { and: condicionesGaleria(leerFiltrosGaleria(f)) } as Where
        for (const u of [admin, editor]) {
          const ids = await iniciar(u, { alcance: 'filtros', filtros: f })
          expect(ids).toEqual(await comoGaleria(u, where, orden))
          expect(ids).not.toContain(enPapelera.id)
        }
      }
      // Todo lo autorizado: el editor solo su acervo, el administrador todo.
      for (const u of [admin, editor]) {
        const ids = await iniciar(u, { alcance: 'todo', filtros: filtros({ orden: 'autor' }) })
        expect(ids).toEqual(await comoGaleria(u, {}, 'autor'))
        expect(ids).not.toContain(enPapelera.id)
      }
      expect(await iniciar(editor, { alcance: 'seleccion', ids: [obras[1], obras[4]] })).toEqual(
        [obras[1]],
      )
    } finally {
      await payload.delete({ collection: 'obras', id: enPapelera.id, trash: true })
    }
  })

  it('sin resultados no inicia ni registra nada', async () => {
    const r = await llamar(admin, '/exportar-obras/iniciar', {
      alcance: 'filtros',
      filtros: filtros({ q: `nada-${s}` }),
    })
    expect(r.status).toBe(404)
    expect(r.json.errors[0].message).toMatch(/No hay fichas de obra para exportar/)
    const { totalDocs } = await payload.count({
      collection: 'bitacora',
      where: { and: [{ usuario: { equals: admin.id } }, { accion: { equals: 'exportar' } }] },
    })
    expect(totalDocs).toBe(0)
  })

  it('exporta los datos y miniaturas de lo confirmado sin cambiar las obras y lo registra', async () => {
    const antes = await payload.find({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3, 4, 5].map(sig) } },
      depth: 0,
      limit: 10,
    })
    const inicio = await llamar(editor, '/exportar-obras/iniciar', {
      alcance: 'filtros',
      filtros: filtros(),
      miniaturas: true,
    })
    expect(inicio.status).toBe(200)
    // En el orden de la galería (título) y sin la obra de otro acervo.
    expect(inicio.json.ids).toEqual([obras[1], obras[2], obras[3], obras[5]])
    expect(inicio.json.plan).toMatchObject({ total: 4, archivos: 1 })
    const registro = await payload.findByID({ collection: 'bitacora', id: inicio.json.registro })
    expect(registro).toMatchObject({ accion: 'exportar', usuarioNombre: editor.email })
    expect(registro.cambios).toMatchObject({
      alcance: 'filtros',
      miniaturas: true,
      total: 4,
      estado: 'iniciada',
      filtros: { q: marca, orden: 'titulo' },
    })

    // Se pide también la de otro acervo: no sale y se informa.
    const lote = await llamar(editor, '/exportar-obras/lote', {
      ids: [...inicio.json.ids, obras[4]],
      miniaturas: true,
    })
    expect(lote.status).toBe(200)
    const datos = lote.json as Lote
    expect(datos.obras.map((o) => o['No. SIGROPAM'] ?? o.sigropam)).toEqual([1, 2, 3, 5].map(sig))
    expect(datos.obras[0]).toMatchObject({
      id: String(obras[1]),
      titulo: `${marca} 1`,
      autor: `Exportada, Autora ${s}`,
      tecnica: `Técnica retirada ${s}`,
      inactivos: `Técnica: Técnica retirada ${s}`,
      clave_autores: `EXP-${s}-autores`,
      fecha: 'ca. 1930',
      estado: 'Publicada',
      imagenes: 2,
    })
    expect(datos.obras[1].descripcion).toBe('=HYPERLINK("http://x","y")\nsegunda línea')
    expect(datos.miniaturas!.map((m) => m.estado)).toEqual(['ok', 'fallo', 'sin', 'sin'])
    const ok = datos.miniaturas![0] as { ancho: number; alto: number }
    expect(Math.max(ok.ancho, ok.alto)).toBeLessThanOrEqual(150)
    expect(datos.incidencias!.map((i) => i.motivo)).toEqual([
      expect.stringMatching(/1 ficha ya no está disponible/),
      expect.stringMatching(/^Imagen no disponible/),
    ])
    expect(datos.incidencias![1]).toMatchObject({ sigropam: sig(2) })
    // Hoja Imágenes: la principal y la galería, con su orden.
    expect(datos.imagenes!.filter((i) => i.obra === String(obras[1]))).toMatchObject([
      { orden: 1, principal: 'Sí', media: String(imagen) },
      { orden: 2, principal: 'No', media: String(rota) },
    ])
    expect(String(datos.imagenes![0].url)).toMatch(/^https?:\/\/[^/]+\/api\/media\/file\//)
    expect(JSON.stringify(datos)).not.toMatch(/password|hash|salt|token/i)

    // Sin miniaturas: los mismos datos y nada de imágenes incrustadas.
    const sin = (await llamar(editor, '/exportar-obras/lote', { ids: inicio.json.ids })).json
    expect(sin.miniaturas).toBeUndefined()
    expect(sin.obras).toEqual(datos.obras)

    // El archivo se arma y la miniatura queda en la fila de su obra.
    const archivo = await armarLibro(
      () => new ExcelJS.Workbook(),
      hojasPanel([datos], { miniaturas: true, notas: [] }),
    )
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(archivo)
    const hoja = libro.getWorksheet('Obras')!
    expect(hoja.rowCount).toBe(5)
    expect(hoja.getImages()).toHaveLength(1)
    expect((hoja.getImages()[0].range.tl as unknown as { nativeRow: number }).nativeRow).toBe(1)
    expect(hoja.getCell('A3').value).toBe('Imagen no disponible')
    expect(hoja.getCell('A4').value).toBe('Sin imagen')

    const terminar = await llamar(
      editor,
      '/exportar-obras/:id/terminar',
      { estado: 'terminada', exportadas: 4, archivos: 1, incidencias: 2 },
      inicio.json.registro,
    )
    expect(terminar.status).toBe(200)
    const final = await payload.findByID({ collection: 'bitacora', id: inicio.json.registro })
    expect(final.resumen).toMatch(/^Exportó 4 de 4 fichas \(resultados de los filtros actuales/)
    expect(final.cambios).toMatchObject({ estado: 'terminada', exportadas: 4, incidencias: 2 })
    // Otro usuario no puede cerrar esa exportación; repetir no la cambia.
    expect(
      (await llamar(admin, '/exportar-obras/:id/terminar', {}, inicio.json.registro)).status,
    ).toBe(404)
    await llamar(
      editor,
      '/exportar-obras/:id/terminar',
      { estado: 'fallida' },
      inicio.json.registro,
    )
    expect(
      (
        (await payload.findByID({ collection: 'bitacora', id: inicio.json.registro })).cambios as {
          estado: string
        }
      ).estado,
    ).toBe('terminada')

    // Nada de las obras cambió.
    const despues = await payload.find({
      collection: 'obras',
      where: { sigropam: { in: [1, 2, 3, 4, 5].map(sig) } },
      depth: 0,
      limit: 10,
    })
    expect(despues.docs.map((o) => [o.id, o.updatedAt, o.publicada, o.revision])).toEqual(
      antes.docs.map((o) => [o.id, o.updatedAt, o.publicada, o.revision]),
    )
  })

  it('un lote no pasa del tope y la selección no pasa de su máximo', async () => {
    const muchos = Array.from({ length: 201 }, (_, i) => i + 1)
    const r = await llamar(admin, '/exportar-obras/lote', { ids: muchos, miniaturas: true })
    expect(r.status).toBe(400)
    expect((await llamar(admin, '/exportar-obras/lote', { ids: [] })).status).toBe(400)
    expect(
      (
        await llamar(admin, '/exportar-obras/contar', {
          alcance: 'seleccion',
          ids: Array.from({ length: 5001 }, (_, i) => i + 1),
        })
      ).status,
    ).toBe(400)
    expect((await llamar(admin, '/exportar-obras/:id/terminar', {}, 0)).status).toBe(400)
  })
})
