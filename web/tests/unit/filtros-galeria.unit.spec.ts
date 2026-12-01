import { describe, expect, it } from 'vitest'

import {
  condicionesAutor,
  condicionesBase,
  condicionesEstado,
  condicionesGaleria,
  describirFiltros,
  leerFiltrosGaleria,
} from '@/lib/filtros-galeria'

// Filtros de la galería de Obras: la galería y la exportación a Excel (INBAL-327) arman el
// mismo "where".
describe('filtros de la galería', () => {
  it('cada estado tiene su condición', () => {
    expect(condicionesEstado('todas')).toEqual([])
    expect(condicionesEstado('publicadas')).toEqual([{ publicada: { equals: true } }])
    expect(condicionesEstado('ocultas')).toEqual([{ publicada: { not_equals: true } }])
    expect(condicionesEstado('sin-imagen')).toEqual([{ imagen: { exists: false } }])
    expect(condicionesEstado('por-confirmar')).toEqual([{ derechos: { equals: 'por-confirmar' } }])
    expect(condicionesEstado('en-revision')).toEqual([{ revision: { equals: 'enviada' } }])
    expect(condicionesEstado('por-publicar')).toEqual([
      { revision: { equals: 'aprobada' } },
      { publicada: { not_equals: true } },
    ])
  })

  it('búsqueda sin acentos y acervo', () => {
    expect(condicionesBase('  ', '')).toEqual([])
    expect(condicionesBase('Velázquez', 'MAM')).toEqual([
      { museo: { equals: 'MAM' } },
      { or: [{ busqueda: { like: 'velazquez' } }, { pagoEspecie: { like: 'Velázquez' } }] },
    ])
    expect(condicionesGaleria({ q: 'x', acervo: '', estado: 'publicadas' })).toHaveLength(2)
  })

  it('lo que llega del navegador se limpia', () => {
    expect(leerFiltrosGaleria(null)).toEqual({
      q: '',
      acervo: '',
      estado: 'todas',
      orden: 'autor',
      autor: null,
    })
    expect(
      leerFiltrosGaleria({ q: 'a'.repeat(300), acervo: 5, estado: 'hackeo', orden: 'titulo' }),
    ).toEqual({ q: 'a'.repeat(200), acervo: '', estado: 'todas', orden: 'titulo', autor: null })
    // Autor: id entero positivo; el nombre es opcional y se recorta.
    expect(leerFiltrosGaleria({ autor: { id: 7, nombre: 'n'.repeat(300) } }).autor).toEqual({
      id: 7,
      nombre: 'n'.repeat(200),
    })
    expect(leerFiltrosGaleria({ autor: { id: '12' } }).autor).toEqual({ id: 12, nombre: '' })
    for (const autor of [null, 'Rivera', { id: 0 }, { id: -3 }, { id: 1.5 }, { id: 'x' }])
      expect(leerFiltrosGaleria({ autor }).autor).toBeNull()
    expect(leerFiltrosGaleria({ estado: 'en-revision', orden: 'x' })).toMatchObject({
      estado: 'en-revision',
      orden: 'autor',
    })
  })

  it('autor del catálogo, o el mismo nombre en obras aún sin ligar', () => {
    expect(condicionesAutor(null)).toEqual([])
    expect(condicionesAutor({ id: 4, nombre: '' })).toEqual([{ autorCat: { equals: 4 } }])
    expect(condicionesAutor({ id: 4, nombre: ' Kahlo, Frida ' })).toEqual([
      { or: [{ autorCat: { equals: 4 } }, { autor: { equals: 'Kahlo, Frida' } }] },
    ])
    expect(
      condicionesGaleria({ q: '', acervo: 'MAM', estado: 'todas', autor: { id: 4, nombre: '' } }),
    ).toEqual([{ museo: { equals: 'MAM' } }, { autorCat: { equals: 4 } }])
  })

  it('describe los filtros para la bitácora', () => {
    expect(describirFiltros(leerFiltrosGaleria({ autor: { id: 4, nombre: 'Kahlo, Frida' } }))).toBe(
      'autor Kahlo, Frida; orden Autor A–Z',
    )
    expect(describirFiltros(leerFiltrosGaleria({ autor: { id: 4 } }))).toBe(
      'autor #4; orden Autor A–Z',
    )
    expect(describirFiltros(leerFiltrosGaleria({}))).toBe('sin filtros; orden Autor A–Z')
    expect(
      describirFiltros(
        leerFiltrosGaleria({
          q: ' paisaje ',
          acervo: 'MAM',
          estado: 'publicadas',
          orden: '-updatedAt',
        }),
      ),
    ).toBe('búsqueda "paisaje", acervo MAM, Publicadas; orden Editadas recientemente')
  })
})
