import { beforeEach, describe, expect, it, vi } from 'vitest'

const find = vi.hoisted(() => vi.fn())
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find }) }))

import { listarCuradurias, recorridoPorSlug, slugsCuradurias } from '@/lib/curadurias'

const media = (url: string, extra: Record<string, unknown> = {}) => ({
  id: 1,
  url,
  alt: `alt ${url}`,
  ...extra,
})

const obra = (sigropam: string, extra: Record<string, unknown> = {}) => ({
  sigropam,
  museo: 'MUNAL',
  titulo: `Obra ${sigropam}`,
  autor: 'Velasco',
  anioInicio: 1875,
  publicada: true,
  derechos: 'libre',
  imagen: media(`/o${sigropam}.jpg`, { width: 3000, height: 2000 }),
  ...extra,
})

const conRecorrido = {
  id: 10,
  slug: 'paisaje',
  titulo: 'El paisaje',
  acervo: 'MUNAL',
  intro: 'Intro',
  tema: null,
  curador: null,
  numObras: null,
  destacada: null,
  portada: media('/portada.jpg'),
  portadaSecundaria: null,
  capitulos: [
    {
      num: 'I',
      titulo: 'El valle',
      paradas: [
        // Con textos propios y detalles.
        {
          obra: obra('1'),
          titulo: 'Título curado',
          autor: 'José María Velasco',
          anio: 1877,
          texto: 'Texto',
          detalles: [{ x: 10, y: 20, zoom: 2, caption: 'Volcanes', nota: null }],
        },
        // Sin textos propios: toma los de la obra y la vista completa.
        { obra: obra('2', { publicada: false, anioInicio: null }), texto: 'T2', detalles: [] },
        // Derechos restringidos: la parada sigue, pero sin imagen.
        { obra: obra('3', { derechos: 'restringida' }), texto: 'T3' },
        // Obra sin poblar (solo el id): se omite.
        { obra: 99, texto: 'T4' },
      ],
      interludio: { tipo: 'cita', texto: 'Frase', por: 'Autor' },
    },
    {
      num: 'II',
      titulo: 'Contexto',
      paradas: [],
      interludio: { tipo: 'contexto', titulo: 'Época' },
    },
    { num: 'III', titulo: 'Fin', paradas: null, interludio: null },
  ],
  relacionadas: [
    { slug: 'otra', titulo: 'Otra', portada: media('/otra.jpg'), capitulos: [] },
    { slug: 'tercera', titulo: 'Tercera', portada: null, capitulos: [{}] },
    7,
  ],
  musica: { url: '/musica.mp3' },
  audioguia: 3,
}

const sinRecorrido = {
  id: 11,
  slug: 'proxima',
  titulo: 'Próximamente',
  acervo: 'MAM',
  intro: 'Pronto',
  tema: 'Retrato',
  curador: 'Ana',
  numObras: 8,
  destacada: true,
  portada: 5,
  portadaSecundaria: media('/hero.jpg'),
  capitulos: [],
}

beforeEach(() => {
  find.mockReset().mockResolvedValue({ docs: [conRecorrido, sinRecorrido] })
})

describe('listarCuradurias', () => {
  it('consulta solo las publicadas como visitante', async () => {
    await listarCuradurias()
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'curadurias',
        where: { publicada: { equals: true } },
        overrideAccess: false,
      }),
    )
  })

  it('todas llevan slug; lo vacío queda con valores por omisión y la portada privada con el sustituto', async () => {
    const [a, b] = await listarCuradurias()
    expect(a).toMatchObject({
      id: '10',
      slug: 'paisaje',
      tema: '',
      curador: '',
      numObras: 3,
      destacada: false,
    })
    expect(a.portada).toBe('/portada.jpg')
    expect(a.portadaHero).toBeNull()
    expect(b).toMatchObject({
      id: '11',
      slug: 'proxima',
      portada: '/img/sin-imagen.svg',
      portadaHero: '/hero.jpg',
      destacada: true,
    })
  })

  it('cuenta las paradas reales: las obras sin poblar no suman y sin capítulos da 0', async () => {
    const [a, b] = await listarCuradurias()
    expect(a.numObras).toBe(3)
    expect(b.numObras).toBe(0)
  })

  it('Dr. Atl cuenta las paradas del recorrido que abre', async () => {
    const paisaje = { ...conRecorrido, slug: 'paisaje-y-territorio' }
    find.mockResolvedValue({ docs: [paisaje, { ...sinRecorrido, slug: 'dr-atl' }] })
    const [, atl] = await listarCuradurias()
    expect(atl.numObras).toBe(3)
  })

  it('slugsCuradurias incluye las curadurías sin capítulos', async () => {
    expect(await slugsCuradurias()).toEqual(['paisaje', 'proxima'])
  })
})

describe('recorridoPorSlug', () => {
  it('null si no existe', async () => {
    expect(await recorridoPorSlug('no-existe')).toBeNull()
  })

  it('sin capítulos devuelve su presentación: la descripción corta como subtítulo y sin portada privada', async () => {
    const { recorrido } = (await recorridoPorSlug('proxima'))!
    expect(recorrido).toMatchObject({ titulo: 'Próximamente', subtitulo: 'Pronto', portada: null, chapters: [] })
  })

  it('Dr. Atl abre el recorrido de Paisaje mientras no tenga capítulos propios', async () => {
    const paisaje = { ...conRecorrido, slug: 'paisaje-y-territorio', titulo: 'Paisaje y territorio' }
    const atl = { ...sinRecorrido, slug: 'dr-atl', titulo: 'Dr. Atl' }
    find.mockResolvedValue({ docs: [paisaje, atl] })
    expect((await recorridoPorSlug('dr-atl'))!.recorrido.titulo).toBe('Paisaje y territorio')

    find.mockResolvedValue({ docs: [paisaje, { ...atl, capitulos: conRecorrido.capitulos }] })
    expect((await recorridoPorSlug('dr-atl'))!.recorrido.titulo).toBe('Dr. Atl')
  })

  it('arma las paradas con los textos curados o, si faltan, los de la obra', async () => {
    const r = (await recorridoPorSlug('paisaje'))!
    const [p1, p2, p3] = r.recorrido.chapters[0].stops
    expect(r.recorrido.chapters[0].stops).toHaveLength(3)
    expect(p1).toEqual({
      file: 'MUNAL_1',
      titulo: 'Título curado',
      autor: 'José María Velasco',
      anio: 1877,
      texto: 'Texto',
      beats: [{ x: 10, y: 20, zoom: 2, caption: 'Volcanes', nota: undefined }],
    })
    expect(p2).toMatchObject({ titulo: 'Obra 2', autor: 'Velasco', anio: null })
    expect(p2.beats).toEqual([
      { x: 50, y: 50, zoom: 1, caption: 'La obra completa', nota: undefined },
    ])
    expect(p3.file).toBe('MUNAL_3')
  })

  it('no resuelve la imagen de una obra restringida y solo enlaza las publicadas', async () => {
    const r = (await recorridoPorSlug('paisaje'))!
    expect(r.imagenes['MUNAL_1']).toEqual({
      src: '/o1.jpg',
      width: 3000,
      height: 2000,
      alt: 'alt /o1.jpg',
    })
    expect(r.imagenes['MUNAL_2']).toBeDefined()
    expect(r.imagenes['MUNAL_3']).toBeUndefined()
    expect(r.obrasEnCatalogo).toEqual(['1', '3'])
  })

  it('traduce los interludios a cita, contexto o nada', async () => {
    const [c1, c2, c3] = (await recorridoPorSlug('paisaje'))!.recorrido.chapters
    expect(c1.outro).toEqual({ type: 'quote', text: 'Frase', by: 'Autor' })
    expect(c2.outro).toEqual({ type: 'context', titulo: 'Época', texto: '' })
    expect(c3.outro).toBeUndefined()
    expect(c3.stops).toEqual([])
  })

  it('las relacionadas llevan su slug y su portada usa medidas por omisión', async () => {
    const r = (await recorridoPorSlug('paisaje'))!
    expect(r.recorrido.relacionadas).toEqual([
      { titulo: 'Otra', file: 'curaduria:otra', slug: 'otra' },
      { titulo: 'Tercera', file: 'curaduria:tercera', slug: 'tercera' },
    ])
    expect(r.imagenes['curaduria:otra']).toMatchObject({ width: 1200, height: 900 })
    expect(r.imagenes['curaduria:tercera']).toBeUndefined()
  })

  it('el audio sin poblar queda en null y los textos vacíos en cadena vacía', async () => {
    const { recorrido } = (await recorridoPorSlug('paisaje'))!
    expect(recorrido.audio).toEqual({
      musica: '/musica.mp3',
      audioguia: null,
      transcripcion: null,
    })
    expect(recorrido.intro).toEqual({ titulo: '', texto: '' })
    expect(recorrido.closing).toEqual({ titulo: '', texto: '', sig: '' })
    expect(recorrido.credits).toEqual({ textos: '', musica: '', imagenes: '' })
  })
})
