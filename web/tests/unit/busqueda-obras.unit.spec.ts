import { describe, expect, it } from 'vitest'

import { acervosNombrados, cambiosDeBusqueda, textoBusqueda } from '@/lib/busqueda-obras'

// INBAL-337: el índice de búsqueda lleva el acervo, por clave y por nombre.
describe('textoBusqueda', () => {
  it('une título, autor, técnica, clave pública y acervo, sin acentos', () => {
    expect(
      textoBusqueda({
        titulo: 'Paisaje del Valle de México',
        autor: 'Velasco, José María',
        tecnica: 'Óleo sobre tela',
        clavePublica: '12345',
        museo: 'MUNAL',
      }),
    ).toBe(
      'paisaje del valle de mexico velasco, jose maria oleo sobre tela 12345 munal museo nacional de arte',
    )
  })

  it('un acervo que no está en la lista solo aporta su clave, una vez', () => {
    expect(textoBusqueda({ titulo: 'Sin título', museo: 'NUEVO' })).toBe('sin titulo nuevo')
  })

  it('omite lo vacío', () => {
    expect(textoBusqueda({ titulo: 'Retrato', autor: null, tecnica: '', museo: ' ' })).toBe(
      'retrato',
    )
  })
})

describe('acervosNombrados', () => {
  it('reconoce la clave, el nombre completo o parte de él de dos palabras o más', () => {
    expect(acervosNombrados('munal')).toEqual(['MUNAL'])
    expect(acervosNombrados('MUNAL')).toEqual(['MUNAL'])
    expect(acervosNombrados('Museo Nacional de Arte')).toEqual(['MUNAL'])
    expect(acervosNombrados('san carlos')).toEqual(['MNSC'])
    expect(acervosNombrados('nacional de')).toEqual(['MUNAL', 'MUNAE', 'MNSC', 'ENPEG', 'CENCROPAM'])
  })

  it('una palabra suelta del nombre o un artista no nombran un acervo', () => {
    expect(acervosNombrados('arte')).toEqual([])
    expect(acervosNombrados('orozco')).toEqual([])
    expect(acervosNombrados('')).toEqual([])
  })
})

describe('cambiosDeBusqueda', () => {
  it('solo regresa las obras cuyo índice cambia', () => {
    const al = textoBusqueda({ titulo: 'Retrato', museo: 'MAM' })
    expect(
      cambiosDeBusqueda([
        { id: 1, titulo: 'Retrato', museo: 'MAM', busqueda: al },
        { id: 2, titulo: 'Retrato', museo: 'MAM', busqueda: 'retrato' },
        { id: 3, titulo: 'Retrato', museo: 'MAM', busqueda: null },
      ]),
    ).toEqual([
      { id: 2, busqueda: al },
      { id: 3, busqueda: al },
    ])
  })
})
