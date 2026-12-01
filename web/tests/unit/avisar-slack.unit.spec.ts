import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { conAvisoSlack, globalConAvisoSlack } from '@/hooks/avisar-slack'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('ok'))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('SLACK_WEBHOOK_URL', 'https://hooks.slack.test/abc')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const obras = conAvisoSlack({
  slug: 'obras',
  labels: { singular: 'Obra', plural: 'Obras' },
  admin: { useAsTitle: 'titulo' },
  fields: [],
})

const guardar = obras.hooks!.afterChange!.at(-1)!
const borrar = obras.hooks!.afterDelete!.at(-1)!
const conPersona = { user: { nombre: 'Vania Ramírez', email: 'vania@ejemplo.mx' } }
const texto = () => JSON.parse(fetchMock.mock.calls[0][1].body).text as string

describe('aviso en Slack de cambios del panel', () => {
  it('avisa quién creó o editó, con título, SIGROPAM y liga al panel', async () => {
    const doc = { id: 7, titulo: 'Paisaje', sigropam: 12345 }
    await guardar({ doc, operation: 'update', req: conPersona } as never)
    expect(fetchMock).toHaveBeenCalledWith('https://hooks.slack.test/abc', expect.anything())
    expect(texto()).toContain('Vania Ramírez editó Obra: Paisaje (SIGROPAM 12345)')
    expect(texto()).toContain('/admin/collections/obras/7')

    fetchMock.mockClear()
    await guardar({ doc, operation: 'create', req: conPersona } as never)
    expect(texto()).toContain('creó Obra')
  })

  it('avisa cuando una persona borra', async () => {
    await borrar({ doc: { id: 7, titulo: 'Paisaje' }, req: conPersona } as never)
    expect(texto()).toContain('Vania Ramírez borró Obra: Paisaje')
  })

  it('no avisa lo que escriben los importadores (sin usuario)', async () => {
    await guardar({ doc: { id: 1 }, operation: 'create', req: { user: null } } as never)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sin SLACK_WEBHOOK_URL no hace nada', async () => {
    vi.stubEnv('SLACK_WEBHOOK_URL', '')
    await guardar({ doc: { id: 1 }, operation: 'update', req: conPersona } as never)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('si Slack falla, el guardado sigue y devuelve el documento', async () => {
    fetchMock.mockRejectedValue(new Error('sin red'))
    const doc = { id: 3, titulo: 'X' }
    await expect(guardar({ doc, operation: 'update', req: conPersona } as never)).resolves.toBe(doc)
  })

  it('avisa la edición de un global', async () => {
    const inicio = globalConAvisoSlack({ slug: 'inicio', label: 'Página de inicio', fields: [] })
    await inicio.hooks!.afterChange!.at(-1)!({ doc: {}, req: conPersona } as never)
    expect(texto()).toContain('Vania Ramírez editó Página de inicio')
  })
})
