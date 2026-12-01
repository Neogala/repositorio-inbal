import { beforeEach, describe, expect, it, vi } from 'vitest'

const find = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({ find }) }))

import { aAcervo, acervoPorClave, acervoPorSlug, listarAcervos } from '@/lib/acervos'

// Lo mínimo que exige la colección; lo demás queda en null como lo devuelve Postgres.
const base = {
  id: 1,
  slug: 'munal',
  nombre: 'Museo Nacional de Arte',
  siglas: 'MUNAL',
  semblanza: 'Texto',
  color: null,
  zona: null,
  totalObras: null,
  digitalizadas: null,
  fundacion: null,
  imagen: null,
  direccion: null,
  claveObras: null,
  curaduria: null,
}
const imagen = (url: string | null, alt = 'Fachada') => ({ id: 9, url, alt })

describe('aAcervo', () => {
  it('rellena con valores por omisión lo que el CMS deja vacío', () => {
    const a = aAcervo(base as never)
    expect(a).toMatchObject({
      rgb: '30,91,79',
      zona: '',
      totalObras: 0,
      digitalizadas: 0,
      fundacion: 0,
      imagen: null,
      direccion: '',
      // Sin clave escrita, la del acervo definitivo por su slug.
      claveObras: 'MUNAL',
    })
    expect(a.curaduria).toEqual({
      visible: true,
      titulo: '',
      intro: '',
      autoria: '',
      numObras: 0,
      imagen: null,
      recorrido: null,
      extras: [],
    })
    expect(a.obraMes).toEqual({
      visible: true,
      titulo: 'Obra comentada del mes',
      obra: null,
      comentario: '',
      imagen: null,
    })
    expect(a.fundacional).toEqual({
      visible: true,
      titulo: 'Colección fundacional',
      intro: '',
      obras: [],
      imagen: null,
    })
  })

  // INBAL-311: cada bloque se puede ocultar y lleva a su contenido.
  it('lee los bloques curatoriales: visibilidad, recorrido publicado y obras en su orden', () => {
    const a = aAcervo({
      ...base,
      curaduria: {
        visible: false,
        recorrido: { id: 4, slug: 'paisaje', titulo: 'Paisaje', publicada: true },
      },
      obraMes: { visible: true, titulo: 'Obra del mes', obra: 7, comentario: 'Texto' },
      fundacional: { obras: [{ id: 3 }, 1, { id: 2 }] },
    } as never)
    expect(a.curaduria.visible).toBe(false)
    expect(a.curaduria.recorrido).toEqual({ slug: 'paisaje', titulo: 'Paisaje' })
    expect(a.obraMes).toMatchObject({ titulo: 'Obra del mes', obra: 7, comentario: 'Texto' })
    expect(a.fundacional.obras).toEqual([3, 1, 2])
  })

  it('una curaduría oculta o sin poblar no da liga al recorrido', () => {
    const oculta = { id: 4, slug: 'paisaje', titulo: 'Paisaje', publicada: false }
    expect(
      aAcervo({ ...base, curaduria: { recorrido: oculta } } as never).curaduria.recorrido,
    ).toBeNull()
    expect(
      aAcervo({ ...base, curaduria: { recorrido: 4 } } as never).curaduria.recorrido,
    ).toBeNull()
  })

  it('una imagen sin poblar (solo el id) no se trata como URL', () => {
    expect(aAcervo({ ...base, imagen: 9 } as never).imagen).toBeNull()
    expect(aAcervo({ ...base, imagen: imagen('/api/media/file/a.jpg') } as never).imagen).toBe(
      '/api/media/file/a.jpg',
    )
  })

  it('en la curaduría descarta los extras sin URL o sin poblar', () => {
    const a = aAcervo({
      ...base,
      claveObras: 'MUNAL',
      curaduria: {
        titulo: 'Paisaje',
        numObras: 12,
        imagen: imagen('/p.jpg', 'Valle'),
        extras: [imagen('/1.jpg', 'Uno'), imagen(null), 5, imagen('/2.jpg', 'Dos')],
      },
    } as never)
    expect(a.claveObras).toBe('MUNAL')
    expect(a.curaduria.imagen).toEqual({ src: '/p.jpg', alt: 'Valle' })
    expect(a.curaduria.extras).toEqual([
      { src: '/1.jpg', alt: 'Uno' },
      { src: '/2.jpg', alt: 'Dos' },
    ])
    expect(a.curaduria.numObras).toBe(12)
  })
})

describe('consultas de acervos', () => {
  beforeEach(() => {
    find.mockReset().mockResolvedValue({
      docs: [
        { ...base, claveObras: 'MUNAL' },
        { ...base, id: 2, slug: 'tamayo', siglas: 'MTAC', claveObras: null },
      ],
    })
  })

  it('consulta como visitante, en el orden del CMS y sin paginar', async () => {
    await listarAcervos()
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'acervos',
        sort: 'orden',
        pagination: false,
        overrideAccess: false,
      }),
    )
  })

  it('busca por slug y por la clave de la colección Obras', async () => {
    expect((await acervoPorSlug('tamayo'))?.siglas).toBe('MTAC')
    expect((await acervoPorClave('MUNAL'))?.slug).toBe('munal')
    expect(await acervoPorSlug('no-existe')).toBeUndefined()
    expect(await acervoPorClave('XYZ')).toBeUndefined()
  })

  // INBAL-357: 13 acervos definitivos no tenían la clave escrita y su página decía que la
  // colección "se integrará próximamente" aunque tenían obras.
  it('un acervo definitivo sin clave escrita la toma por su slug', async () => {
    expect((await acervoPorSlug('tamayo'))?.claveObras).toBe('MTAC')
    expect((await acervoPorClave('MTAC'))?.slug).toBe('tamayo')
  })

  it('Bellas Artes reúne las obras del Museo y de la Gerencia (MPBA + GPBA)', async () => {
    const a = aAcervo({ ...base, slug: 'bellas-artes', siglas: 'MPBA' } as never)
    expect(a.clavesObras).toEqual(['MPBA', 'GPBA'])
    expect(aAcervo(base as never).clavesObras).toEqual(['MUNAL'])
  })

  it('un acervo nuevo sin clave ni slug conocido se queda sin clave', () => {
    expect(aAcervo({ ...base, slug: 'museo-nuevo' } as never).claveObras).toBeNull()
  })
})
