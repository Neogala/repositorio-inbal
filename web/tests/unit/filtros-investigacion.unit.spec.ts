import { describe, expect, it } from 'vitest'

import {
  ERROR_RANGO_ANIOS,
  SIN_AUTOR,
  apellido,
  compararAutores,
  pareceFormula,
  citasDe,
  escribirInvestigacion,
  leerInvestigacion,
  letraDe,
  partesAutor,
  rangoInvertido,
  type RegistroInvestigacion,
} from '@/lib/filtros-investigacion'

describe('filtros de Investigación', () => {
  it('sin parámetros no hay búsqueda', () => {
    expect(leerInvestigacion({}).form).toBeNull()
  })

  it('buscar sin campos pide todo el catálogo', () => {
    const qs = escribirInvestigacion({
      ...leerInvestigacion({}),
      form: leerInvestigacion({ todas: '1' }).form,
    })
    expect(qs.toString()).toBe('todas=1')
  })

  it('ida y vuelta por la URL', () => {
    const qs = 'q=paisaje&autor=Velasco&op=OR&orden=anio&dir=desc&pagina=3&letra=V'
    const e = leerInvestigacion(new URLSearchParams(qs))
    expect(e.form?.q).toBe('paisaje')
    expect(e.form?.op).toBe('OR')
    expect(e.orden).toEqual({ k: 'anio', dir: -1 })
    expect(e.pagina).toBe(3)
    expect(escribirInvestigacion(e).toString()).toBe(qs)
  })

  it('ignora orden, página y letra inválidos', () => {
    const e = leerInvestigacion({ orden: 'x', pagina: '-4', letra: 'ab' })
    expect(e.orden.k).toBe('titulo')
    expect(e.pagina).toBe(1)
    expect(e.letra).toBeNull()
  })

  it('agrupa autores por la inicial del apellido registrado', () => {
    expect(letraDe('Izquierdo, María')).toBe('I')
    expect(letraDe('Rivera, Diego')).toBe('R')
    expect(letraDe('Siqueiros, David Alfaro')).toBe('S')
    expect(letraDe('Ñúñez, José María')).toBe('Ñ')
    expect(letraDe('Autor sin identificar')).toBe('?')
  })
})

describe('lectura de la búsqueda avanzada', () => {
  it('recorta los campos y toma el primer valor si vienen repetidos', () => {
    const e = leerInvestigacion({ autor: ['  Tamayo ', 'Rivera'], min: ' 1900 ' })
    expect(e.form).toMatchObject({ autor: 'Tamayo', min: '1900', op: 'AND' })
  })

  it('solo OR exacto cambia el operador', () => {
    expect(leerInvestigacion({ q: 'x', op: 'or' }).form?.op).toBe('AND')
    expect(leerInvestigacion({ q: 'x', op: 'OR' }).form?.op).toBe('OR')
  })

  it('el operador o el orden solos no cuentan como búsqueda', () => {
    expect(leerInvestigacion({ op: 'OR', orden: 'autor' }).form).toBeNull()
  })

  it('acepta las letras del índice, incluidas Ñ y ?', () => {
    expect(leerInvestigacion({ letra: 'Ñ' }).letra).toBe('Ñ')
    expect(leerInvestigacion({ letra: '?' }).letra).toBe('?')
    expect(leerInvestigacion({ letra: 'ñ' }).letra).toBeNull()
  })

  it('sin búsqueda la URL solo guarda orden, página y letra', () => {
    const e = leerInvestigacion({ orden: 'sigropam', pagina: '2', letra: 'B' })
    expect(escribirInvestigacion(e).toString()).toBe('orden=sigropam&pagina=2&letra=B')
  })
})

describe('apellido', () => {
  it('con coma toma todo lo que va antes, aunque sea compuesto', () => {
    expect(apellido('Izquierdo, María')).toBe('Izquierdo')
    expect(apellido('Alfaro Siqueiros, David')).toBe('Alfaro Siqueiros')
    expect(apellido('  Kahlo Calderón ,  Frida ')).toBe('Kahlo Calderón')
  })

  it('sin coma no adivina por la última palabra: usa la denominación completa', () => {
    expect(apellido('Frida Kahlo Calderón')).toBe('Frida Kahlo Calderón')
    expect(apellido('Dr. Atl')).toBe('Dr. Atl')
    expect(apellido('Rufino Tamayo (atribuido)')).toBe('Rufino Tamayo (atribuido)')
  })

  it('un nombre de una sola palabra se queda igual', () => {
    expect(apellido('Anónimo')).toBe('Anónimo')
  })

  it('un nombre que empieza con coma se toma completo', () => {
    expect(partesAutor(', María')).toEqual({ apellido: ', María', nombre: '' })
  })

  it('vacío no tiene partes', () => {
    expect(partesAutor('   ')).toBeNull()
  })

  it('el autor sin identificar no tiene apellido ni letra propia', () => {
    expect(apellido(SIN_AUTOR)).toBeNull()
  })

  it('la letra quita el acento de la inicial y manda a ? lo que no es letra', () => {
    expect(letraDe('Zárraga, Ángel')).toBe('Z')
    expect(letraDe('Ábrego, Óscar')).toBe('A')
    expect(letraDe('3 Grupo')).toBe('?')
  })

  it('seudónimos y nombres colectivos van en la inicial de su denominación', () => {
    expect(letraDe('Dr. Atl')).toBe('D')
    expect(letraDe('Taller de Gráfica Popular')).toBe('T')
    expect(letraDe('Frida Kahlo Calderón')).toBe('F')
  })
})

describe('compararAutores', () => {
  const ordenar = (l: string[]) => [...l].sort(compararAutores)

  it('ordena por apellido y desempata por nombre', () => {
    expect(
      ordenar(['Rivera, Diego', 'Izquierdo, María', 'Siqueiros, David Alfaro', 'Rivera, Ana']),
    ).toEqual(['Izquierdo, María', 'Rivera, Ana', 'Rivera, Diego', 'Siqueiros, David Alfaro'])
  })

  it('el apellido compuesto se compara completo antes que el nombre', () => {
    expect(ordenar(['Rivera Cruz, Ana', 'Rivera, Diego', 'Rivas, Zoe'])).toEqual([
      'Rivas, Zoe',
      'Rivera, Diego',
      'Rivera Cruz, Ana',
    ])
  })

  it('acentos y mayúsculas no cambian el orden; la Ñ va después de la N', () => {
    expect(ordenar(['Ñúñez, Luis', 'Oviedo, Ana', 'nava, Pedro', 'Núñez, Carlos'])).toEqual([
      'nava, Pedro',
      'Núñez, Carlos',
      'Ñúñez, Luis',
      'Oviedo, Ana',
    ])
    expect(ordenar(['Álvarez, Rosa', 'alba, Jorge', 'Avila, Tere'])).toEqual([
      'alba, Jorge',
      'Álvarez, Rosa',
      'Avila, Tere',
    ])
  })

  it('el seudónimo se ordena por su denominación completa', () => {
    expect(ordenar(['Dueñas, Eva', 'Dr. Atl', 'Díaz, Juan'])).toEqual([
      'Díaz, Juan',
      'Dr. Atl',
      'Dueñas, Eva',
    ])
  })

  it('el autor sin identificar va al final', () => {
    expect(ordenar([SIN_AUTOR, 'Zárraga, Ángel', SIN_AUTOR, 'Atl, Dr.'])).toEqual([
      'Atl, Dr.',
      'Zárraga, Ángel',
      SIN_AUTOR,
      SIN_AUTOR,
    ])
  })

  it('las grafías que solo difieren en acentos quedan en un orden estable', () => {
    expect(ordenar(['Pérez, Ana', 'Perez, Ana'])).toEqual(['Perez, Ana', 'Pérez, Ana'])
  })
})

describe('pareceFormula', () => {
  it('reconoce lo que Excel ejecutaría', () => {
    for (const s of ['=1', '+1', '-1', '@A1', '\tx', '\rx']) expect(pareceFormula(s)).toBe(true)
    for (const s of ['Paisaje', '1-2', ' =1', '']) expect(pareceFormula(s)).toBe(false)
  })
})

describe('No. SIGROPAM en la URL', () => {
  it('lee el campo nuevo y también las ligas viejas con cen', () => {
    expect(leerInvestigacion({ sigropam: '13061' }).form?.sigropam).toBe('13061')
    expect(leerInvestigacion({ cen: '13061' }).form?.sigropam).toBe('13061')
    expect(
      escribirInvestigacion(leerInvestigacion(new URLSearchParams('cen=13061'))).toString(),
    ).toBe('sigropam=13061')
  })
})

describe('citas APA y Chicago (INBAL-307)', () => {
  const obra = (o: Partial<RegistroInvestigacion>): RegistroInvestigacion => ({
    sigropam: '13061',
    clave: '13061',
    titulo: 'Naturaleza muerta (con cepillo de dientes)',
    autor: 'Izquierdo, María',
    anio: 1946,
    fechaTexto: '1946',
    periodo: '',
    disciplina: 'Pintura',
    tecnica: 'Óleo sobre tela',
    museo: 'MAM',
    museoNombre: 'Museo de Arte Moderno',
    ubicacion: '',
    ...o,
  })
  const base = 'https://coleccion.inbal'

  it('usa el autor del catálogo tal cual', () => {
    const c = citasDe(obra({}), base)
    expect(c.apa).toBe(
      'Izquierdo, María (1946). Naturaleza muerta (con cepillo de dientes) [Óleo sobre tela]. Museo de Arte Moderno, Ciudad de México. Colección Digital INBAL. https://coleccion.inbal/obras/13061',
    )
    expect(c.chicago).toBe(
      'Izquierdo, María. Naturaleza muerta (con cepillo de dientes). 1946. Óleo sobre tela. Museo de Arte Moderno, Ciudad de México. Colección Digital INBAL. https://coleccion.inbal/obras/13061',
    )
  })

  it('no voltea un nombre sin coma: Frida Kahlo Calderón no es "Calderón, Frida Kahlo"', () => {
    const c = citasDe(obra({ autor: 'Frida Kahlo Calderón', titulo: 'Los cocos' }), base)
    expect(c.apa.startsWith('Frida Kahlo Calderón (1946). Los cocos')).toBe(true)
    expect(c.chicago.startsWith('Frida Kahlo Calderón. Los cocos.')).toBe(true)
    expect(c.apa).not.toContain('Calderón, Frida')
  })

  it('sin fecha dice s.f., nunca 0', () => {
    expect(citasDe(obra({ anio: null }), base).apa).toContain('(s.f.)')
    expect(citasDe(obra({ anio: 0 }), base).chicago).toContain('. s.f. ')
  })

  it('sin autor identificado abre con el título y conserva el enlace', () => {
    const c = citasDe(obra({ autor: SIN_AUTOR, tecnica: '' }), base)
    expect(c.apa).toBe(
      'Naturaleza muerta (con cepillo de dientes) (1946). Museo de Arte Moderno, Ciudad de México. Colección Digital INBAL. https://coleccion.inbal/obras/13061',
    )
    expect(c.chicago.startsWith('Naturaleza muerta (con cepillo de dientes). 1946.')).toBe(true)
  })
})

// INBAL-324: el rango invertido se avisa en lugar de buscar.
describe('rango de años', () => {
  it('2000 a 1900 está invertido', () => {
    expect(rangoInvertido({ min: '2000', max: '1900' })).toBe(true)
  })

  it('1900 a 2000 es válido', () => {
    expect(rangoInvertido({ min: '1900', max: '2000' })).toBe(false)
  })

  it('el mismo año en ambos extremos es válido', () => {
    expect(rangoInvertido({ min: '1950', max: '1950' })).toBe(false)
  })

  it('un solo extremo es un rango abierto válido', () => {
    expect(rangoInvertido({ min: '2000', max: '' })).toBe(false)
    expect(rangoInvertido({ min: '', max: '1900' })).toBe(false)
    expect(rangoInvertido({ min: '', max: '' })).toBe(false)
  })

  it('lo que no es número no cuenta como extremo', () => {
    expect(rangoInvertido({ min: 'abc', max: '1900' })).toBe(false)
  })

  it('lee el rango invertido desde la URL sin perder los valores', () => {
    const { form } = leerInvestigacion({ min: '2000', max: '1900' })
    expect(form).toMatchObject({ min: '2000', max: '1900' })
    expect(rangoInvertido(form!)).toBe(true)
  })

  it('el mensaje es el acordado', () => {
    expect(ERROR_RANGO_ANIOS).toBe('El año inicial no puede ser mayor que el año final.')
  })
})
