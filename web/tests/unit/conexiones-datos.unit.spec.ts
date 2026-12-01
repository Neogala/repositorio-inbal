import { beforeEach, describe, expect, it, vi } from 'vitest'

// INBAL-333: armado de los centros de Conexiones en el servidor, con Payload y las facetas
// falsos. Se revisa qué se consulta (solo publicadas, sin la obra del centro, con el índice
// del campo) y qué se manda al navegador.
const db = vi.hoisted(() => ({ find: vi.fn(), count: vi.fn() }))
const obras = vi.hoisted(() => ({ obtener: vi.fn(), facetas: vi.fn(), buscar: vi.fn() }))

vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find: db.find, count: db.count }) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/lib/acervos', () => ({
  listarAcervos: async () => [
    { claveObras: 'MAM', clavesObras: ['MAM'], nombre: 'Museo de Arte Moderno' },
    { claveObras: null, clavesObras: [], nombre: 'Sin obras' },
  ],
}))
vi.mock('@/lib/obras', async (original) => ({
  ...(await original<typeof import('@/lib/obras')>()),
  obtener: obras.obtener,
  facetas: obras.facetas,
  buscar: obras.buscar,
}))

import {
  buscarCentros,
  centroAtributo,
  centroDe,
  centroObra,
  claveInicial,
  POR_ATRIBUTO,
  POR_RELACION,
} from '@/lib/conexiones'

const imagen = {
  url: '/api/media/file/a.jpg',
  width: 1000,
  height: 800,
  alt: '',
  sizes: {
    miniatura: { url: '/api/media/file/a-480.jpg', width: 480, height: 384 },
    ficha: { url: '/api/media/file/a-1200.jpg', width: 1200, height: 960 },
  },
}

const fridas = {
  id: 1,
  publicada: true,
  clavePublica: '13157',
  titulo: 'Las dos Fridas',
  autor: 'Frida Kahlo',
  tecnica: 'Pintura',
  disciplina: 'Pintura',
  museo: 'MAM',
  fechaTexto: '1939',
  anioInicio: 1939,
  anioFin: 1939,
  derechos: 'restringida',
  imagen,
}

const vecina = (clave: string | null, extra = {}) => ({
  id: Number(clave ?? 0) || 99,
  clavePublica: clave,
  titulo: `Obra ${clave}`,
  autor: 'Frida Kahlo',
  museo: 'MAM',
  fechaTexto: '1940',
  derechos: 'libre',
  imagen,
  ...extra,
})

const FACETAS = {
  artistas: [
    { valor: 'Frida Kahlo', etiqueta: 'Frida Kahlo', total: 2 },
    { valor: 'frida kahlo', etiqueta: 'frida kahlo', total: 1 },
    { valor: 'Autor sin identificar', etiqueta: 'Autor sin identificar', total: 9 },
    { valor: 'Kahlo, Guillermo', etiqueta: 'Kahlo, Guillermo', total: 4 },
  ],
  tecnicas: [{ valor: 'Óleo sobre tela', etiqueta: 'Óleo sobre tela', total: 30 }],
  disciplinas: [{ valor: 'Pintura', etiqueta: 'Pintura', total: 10 }],
  museos: [{ valor: 'MAM', etiqueta: 'MAM', total: 46 }],
}

type Consulta = { where: { and: Record<string, unknown>[] }; limit: number; sort: unknown }
const consultas = () => db.find.mock.calls.map((c) => c[0] as Consulta)

beforeEach(() => {
  db.find.mockReset().mockResolvedValue({ docs: [vecina('2'), vecina(null)], totalDocs: 2 })
  db.count.mockReset().mockResolvedValue({ totalDocs: 4 })
  obras.obtener.mockReset().mockResolvedValue(fridas)
  obras.facetas.mockReset().mockResolvedValue(FACETAS)
  obras.buscar.mockReset().mockResolvedValue({ docs: [], totalDocs: 0 })
})

describe('centroObra', () => {
  it('agrupa las relaciones de la obra y omite la técnica que repite la disciplina', async () => {
    const c = await centroObra('13157')
    if (c?.tipo !== 'obra') throw new Error('se esperaba una obra')
    expect(c.id).toBe('obra:13157')
    expect(c.grupos.map((g) => g.atributo.tipo)).toEqual([
      'autor',
      'disciplina',
      'decada',
      'acervo',
    ])
    const autor = c.grupos[0].atributo
    // Las dos formas del nombre cuentan como la misma artista.
    expect(autor).toMatchObject({ etiqueta: 'Frida Kahlo', total: 3 })
    expect(autor.enlace).toBe('/obras?artista=Frida+Kahlo&artista=frida+kahlo')
    expect(c.grupos[2].atributo).toMatchObject({ etiqueta: '1930–1939', total: 4 })
    expect(c.grupos[3].atributo.etiqueta).toBe('Museo de Arte Moderno')
    expect(c.obra.acervoNombre).toBe('Museo de Arte Moderno')
    // Derechos restringidos: sin imagen, como en la ficha.
    expect(c.obra.imagenGrande).toBeNull()
    expect(c.obra.imagen).toBeNull()
    // Una obra sin clave pública no se puede enlazar: no se manda.
    expect(c.grupos[0].obras.map((o) => o.clave)).toEqual(['2'])
    expect(c.grupos[0].obras[0].imagen?.src).toBe('/api/media/file/a-480.jpg')
  })

  it('consulta solo obras publicadas, sin la del centro y con tope por relación', async () => {
    await centroObra('13157')
    const autor = consultas().find((q) => JSON.stringify(q.where).includes('"autor"'))!
    expect(autor.limit).toBe(POR_RELACION)
    expect(autor.where.and).toEqual([
      { publicada: { equals: true } },
      { autor: { in: ['Frida Kahlo', 'frida kahlo'] } },
      { id: { not_equals: 1 } },
    ])
    expect(autor.sort).toEqual(['-tieneImagen', 'titulo', 'id'])
    for (const q of consultas()) expect(q).toMatchObject({ overrideAccess: false })
  })

  it('una obra oculta o inexistente no tiene centro', async () => {
    obras.obtener.mockResolvedValueOnce({ ...fridas, publicada: false })
    expect(await centroObra('13157')).toBeNull()
    obras.obtener.mockResolvedValueOnce(null)
    expect(await centroObra('1')).toBeNull()
    obras.obtener.mockResolvedValueOnce({ ...fridas, clavePublica: null })
    expect(await centroObra('13157')).toBeNull()
  })
})

describe('centroAtributo', () => {
  it('reúne las obras del atributo con su total y su liga a Obras', async () => {
    const c = await centroAtributo('tecnica', 'oleo sobre tela')
    if (c?.tipo !== 'atributo') throw new Error('se esperaba un atributo')
    expect(c.atributo).toMatchObject({
      id: 'tecnica:oleo sobre tela',
      valor: 'Óleo sobre tela',
      total: 30,
      enlace: '/obras?tecnica=%C3%93leo+sobre+tela',
    })
    expect(consultas()[0].limit).toBe(POR_ATRIBUTO)
  })

  it('la década solo de un año inicial de década', async () => {
    expect(await centroAtributo('decada', '1935')).toBeNull()
    expect(await centroAtributo('decada', 'mil')).toBeNull()
    const c = await centroAtributo('decada', '1930')
    expect(c?.tipo === 'atributo' && c.atributo.enlace).toBe('/obras?desde=1930&hasta=1939')
    db.count.mockResolvedValueOnce({ totalDocs: 0 })
    expect(await centroAtributo('decada', '1500')).toBeNull()
  })

  it('no conecta valores desconocidos', async () => {
    expect(await centroAtributo('autor', 'Autor sin identificar')).toBeNull()
    expect(db.find).not.toHaveBeenCalled()
  })

  it('un valor que aún no está en las facetas se busca tal cual', async () => {
    const c = await centroAtributo('disciplina', ' Grabado ')
    expect(c?.tipo === 'atributo' && c.atributo).toMatchObject({ valor: 'Grabado', total: 4 })
    db.count.mockResolvedValueOnce({ totalDocs: 0 })
    expect(await centroAtributo('disciplina', 'Escultura')).toBeNull()
  })

  it('el acervo se nombra completo; sin nombre registrado, el del catálogo de museos', async () => {
    const c = await centroAtributo('acervo', 'MAM')
    expect(c?.tipo === 'atributo' && c.atributo.etiqueta).toBe('Museo de Arte Moderno')
  })

  it('centroDe elige según lo pedido', async () => {
    expect((await centroDe({ tipo: 'obra', clave: '13157' }))?.tipo).toBe('obra')
    expect((await centroDe({ tipo: 'atributo', relacion: 'acervo', valor: 'MAM' }))?.tipo).toBe(
      'atributo',
    )
  })
})

describe('claveInicial', () => {
  it('prefiere la obra del prototipo y, si no está, la primera publicada con imagen', async () => {
    db.find.mockResolvedValueOnce({ docs: [{ clavePublica: '13157' }] })
    expect(await claveInicial()).toBe('13157')
    db.find
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({ docs: [{ clavePublica: '7' }] })
    expect(await claveInicial()).toBe('7')
    db.find.mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [] })
    expect(await claveInicial()).toBeNull()
  })
})

describe('buscarCentros', () => {
  it('sin texto no consulta', async () => {
    expect(await buscarCentros('  ¿? ')).toEqual({ atributos: [], obras: [], totalObras: 0 })
    expect(obras.buscar).not.toHaveBeenCalled()
  })

  it('junta variantes, deja fuera los desconocidos y ordena por parecido', async () => {
    obras.buscar.mockResolvedValueOnce({ docs: [vecina('2'), vecina(null)], totalDocs: 40 })
    const r = await buscarCentros('kahlo')
    expect(r.atributos.map((a) => [a.etiqueta, a.total])).toEqual([
      ['Kahlo, Guillermo', 4],
      ['Frida Kahlo', 3],
    ])
    expect(r.obras.map((o) => o.clave)).toEqual(['2'])
    expect(r.totalObras).toBe(40)
    expect(obras.buscar.mock.calls[0][0]).toMatchObject({ q: 'kahlo' })
  })

  it('encuentra acervos por clave o por nombre', async () => {
    const r = await buscarCentros('museo moderno')
    expect(r.atributos.map((a) => a.id)).toEqual(['acervo:MAM'])
    expect((await buscarCentros('identificar')).atributos).toEqual([])
  })
})
