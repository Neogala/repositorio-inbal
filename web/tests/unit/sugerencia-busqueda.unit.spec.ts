import { describe, expect, it } from 'vitest'

import { armarVocabulario, distancia, sugerirBusqueda } from '@/lib/sugerencia-busqueda'

// INBAL-338: "¿Quisiste decir Orozco?"
const vocabulario = armarVocabulario([
  { valor: 'Orozco, José Clemente', total: 900 },
  { valor: 'Orozco Romero, Carlos', total: 80 },
  { valor: 'Orosio, Juan', total: 2 },
  { valor: 'Rivera, Diego', total: 400 },
  { valor: 'Óleo sobre tela', total: 5000 },
  { valor: 'Velázquez, Diego', total: 30 },
])

describe('armarVocabulario', () => {
  it('guarda cada palabra sin acentos con la forma del catálogo y suma sus obras', () => {
    expect(vocabulario.get('orozco')).toEqual({ forma: 'Orozco', peso: 980 })
    expect(vocabulario.get('velazquez')).toEqual({ forma: 'Velázquez', peso: 30 })
    expect(vocabulario.get('jose')).toEqual({ forma: 'José', peso: 900 })
  })

  it('no guarda palabras de 3 letras o menos', () => {
    expect([...vocabulario.keys()].every((k) => k.length >= 4)).toBe(true)
  })
})

describe('distancia', () => {
  it('cuenta cambios, letras de más o de menos y letras vecinas intercambiadas', () => {
    expect(distancia('orosco', 'orozco', 2)).toBe(1)
    expect(distancia('orozo', 'orozco', 2)).toBe(1)
    expect(distancia('orozzco', 'orozco', 2)).toBe(1)
    expect(distancia('orzoco', 'orozco', 2)).toBe(1)
    expect(distancia('orozco', 'orozco', 2)).toBe(0)
  })

  it('se detiene al pasar del máximo', () => {
    expect(distancia('kahlo', 'orozco', 1)).toBe(2)
    expect(distancia('ab', 'abcdef', 1)).toBe(2)
  })
})

describe('sugerirBusqueda', () => {
  it('corrige una letra en un apellido frecuente', () => {
    expect(sugerirBusqueda('orosco', vocabulario)).toBe('Orozco')
    expect(sugerirBusqueda('Rivere', vocabulario)).toBe('Rivera')
  })

  it('gana la más cercana y, si empatan, la de más obras', () => {
    // "orosto" está a 1 de "orosio" (2 obras) y a 2 de "orozco".
    expect(sugerirBusqueda('orosto', vocabulario)).toBe('Orosio')
    // "orozio" está a 1 de las dos: gana Orozco por tener más obras.
    expect(sugerirBusqueda('orozio', vocabulario)).toBe('Orozco')
  })

  it('las palabras de 8 letras o más toleran dos errores', () => {
    expect(sugerirBusqueda('belazques', vocabulario)).toBe('Velázquez')
    expect(sugerirBusqueda('belaskes', vocabulario)).toBeNull()
    // Con menos de 8 letras, dos errores ya no se corrigen.
    expect(sugerirBusqueda('orossco', vocabulario)).toBeNull()
    expect(sugerirBusqueda('urosco', vocabulario)).toBeNull()
  })

  it('solo cambia las palabras que no conoce y deja el resto como se escribió', () => {
    expect(sugerirBusqueda('diego rivere', vocabulario)).toBe('diego Rivera')
  })

  it('sin nada que corregir regresa null', () => {
    expect(sugerirBusqueda('orozco', vocabulario)).toBeNull()
    expect(sugerirBusqueda('xyzw', vocabulario)).toBeNull()
    expect(sugerirBusqueda('de la', vocabulario)).toBeNull()
    expect(sugerirBusqueda('12345', vocabulario)).toBeNull()
  })
})
