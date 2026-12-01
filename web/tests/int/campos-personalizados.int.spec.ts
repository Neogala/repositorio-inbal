// @vitest-environment node
// INBAL-334: campos personalizados de la ficha de obra contra Postgres real. Solo el
// superadministrador los crea, cambia o quita; se guardan por obra, varios por ficha, se
// conservan al volver a abrirla y el sitio público no los recibe.
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getPayload, type Payload } from 'payload'

import type { User } from '../../src/payload-types'

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<typeof import('@vercel/functions')>()),
  dangerouslyDeleteBySrcImage: vi.fn(),
}))

const s = randomBytes(3).toString('hex')
const base = 8_900_000 + Math.floor(Math.random() * 90_000)
const sig = (n: number) => String(base + n)

describe('Campos personalizados de la ficha de obra', () => {
  let payload: Payload
  let admin: User
  let contenidos: User
  let editor: User
  const terminos: { coleccion: 'autores' | 'tecnicas' | 'disciplinas'; id: number }[] = []
  let autor = ''

  const usuario = (u: User) => ({ ...u, collection: 'users' }) as never
  const ficha = (n: number, extra: Record<string, unknown> = {}) => ({
    sigropam: sig(n),
    titulo: `Campos personalizados ${n}`,
    autor,
    autorCat: terminos[0].id,
    tecnicaCat: terminos[1].id,
    disciplinaCat: terminos[2].id,
    fechaTexto: '1985',
    museo: 'MAM',
    ...extra,
  })
  const guardar = (u: User, id: number, data: Record<string, unknown>) =>
    payload.update({
      collection: 'obras',
      id,
      data: data as never,
      user: usuario(u),
      overrideAccess: false,
      depth: 0,
    })
  const leer = (id: number) =>
    payload.findByID({
      collection: 'obras',
      id,
      depth: 0,
      user: usuario(admin),
      overrideAccess: false,
    })
  const campos = (o: { camposPersonalizados?: { nombre: string; contenido: string }[] | null }) =>
    (o.camposPersonalizados ?? []).map(({ nombre, contenido }) => ({ nombre, contenido }))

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
    contenidos = await nuevo('contenidos')
    editor = await nuevo('editor', 'MAM')
    for (const [coleccion, nombre] of [
      ['autores', `Prueba, Campos ${s}`],
      ['tecnicas', `Óleo de campos ${s}`],
      ['disciplinas', `Pintura de campos ${s}`],
    ] as const) {
      const t = await payload.create({
        collection: coleccion,
        data: { clave: `CP-${s}-${coleccion}`, nombre },
      })
      terminos.push({ coleccion, id: t.id })
    }
    autor = `Prueba, Campos ${s}`
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { sigropam: { in: Array.from({ length: 10 }, (_, i) => sig(i)) } },
      trash: true,
    })
    await payload.db.deleteMany({
      collection: 'bitacora',
      where: { usuario: { in: [admin.id, contenidos.id, editor.id] } },
    })
    for (const t of terminos) await payload.delete({ collection: t.coleccion, id: t.id })
    for (const u of [editor, contenidos, admin])
      await payload.delete({ collection: 'users', id: u.id })
    await payload.db.pool.end()
    vi.unstubAllEnvs()
  })

  it('el superadministrador agrega varios, los cambia y los quita; se conservan al reabrir', async () => {
    const o = await payload.create({ collection: 'obras', data: ficha(1) as never })
    expect(campos(await leer(o.id))).toEqual([])

    const dos = [
      { nombre: 'Procedencia', contenido: 'Colección particular, adquisición en 1985.' },
      { nombre: 'Exposiciones', contenido: 'Museo de Arte Moderno, 1990.' },
    ]
    await guardar(admin, o.id, { camposPersonalizados: dos })
    expect(campos(await leer(o.id))).toEqual(dos)

    // Editar uno y quitar el otro.
    const editado = [{ nombre: 'Procedencia', contenido: 'Donación de la familia, 1986.' }]
    await guardar(admin, o.id, { camposPersonalizados: editado })
    expect(campos(await leer(o.id))).toEqual(editado)

    // Son de esta obra: otra ficha no los tiene.
    const otra = await payload.create({ collection: 'obras', data: ficha(2) as never })
    expect(campos(await leer(otra.id))).toEqual([])
  })

  it('nombre y contenido son obligatorios en cada campo', async () => {
    const o = await payload.create({ collection: 'obras', data: ficha(3) as never })
    await expect(
      guardar(admin, o.id, { camposPersonalizados: [{ nombre: 'Procedencia', contenido: '' }] }),
    ).rejects.toThrow()
    await expect(
      guardar(admin, o.id, { camposPersonalizados: [{ nombre: '', contenido: 'Algo' }] }),
    ).rejects.toThrow()
  })

  it('los demás roles los ven pero no pueden crearlos, cambiarlos ni quitarlos', async () => {
    const o = await payload.create({
      collection: 'obras',
      data: ficha(4, {
        camposPersonalizados: [{ nombre: 'Procedencia', contenido: 'Original' }],
      }) as never,
    })
    for (const u of [editor, contenidos]) {
      const visto = await payload.findByID({
        collection: 'obras',
        id: o.id,
        depth: 0,
        user: usuario(u),
        overrideAccess: false,
      })
      expect(campos(visto)).toEqual([{ nombre: 'Procedencia', contenido: 'Original' }])
    }
    // El editor guarda la ficha mandando otros campos personalizados: se ignoran.
    await guardar(editor, o.id, {
      camposPersonalizados: [{ nombre: 'Procedencia', contenido: 'Cambiado por editor' }],
    }).catch(() => null)
    await guardar(editor, o.id, { camposPersonalizados: [] }).catch(() => null)
    expect(campos(await leer(o.id))).toEqual([{ nombre: 'Procedencia', contenido: 'Original' }])
    // Una obra nueva del editor no puede traerlos.
    const nueva = await payload.create({
      collection: 'obras',
      data: ficha(5, {
        camposPersonalizados: [{ nombre: 'Procedencia', contenido: 'Editor' }],
      }) as never,
      user: usuario(editor),
      overrideAccess: false,
    })
    expect(campos(await leer(nueva.id))).toEqual([])
  })

  it('el sitio público no los recibe', async () => {
    const o = await payload.create({
      collection: 'obras',
      data: ficha(6, {
        publicada: true,
        camposPersonalizados: [{ nombre: 'Procedencia', contenido: 'Interna' }],
      }) as never,
    })
    const vista = await payload.findByID({
      collection: 'obras',
      id: o.id,
      depth: 0,
      overrideAccess: false,
    })
    expect(vista.sigropam).toBe(sig(6))
    // Payload deja la lista vacía en lugar de quitar la llave: lo que importa es que no viaja
    // ni el nombre ni el contenido.
    expect(vista.camposPersonalizados ?? []).toEqual([])
    expect(JSON.stringify(vista)).not.toContain('Interna')
  })
})
