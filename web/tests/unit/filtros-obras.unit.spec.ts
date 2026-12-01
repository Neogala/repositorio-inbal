import { describe, expect, it } from 'vitest'

import {
  escribirFiltros,
  hayFiltros,
  leerFiltros,
  leerRangoAnios,
  ordenAlBuscar,
  ordenesDisponibles,
  PAGINA_MAX,
  paginaCorregida,
  type FiltrosObras,
} from '@/lib/filtros-obras'

const VACIO: FiltrosObras = leerFiltros({})

describe('leerFiltros', () => {
  it('sin parámetros devuelve los valores por omisión', () => {
    expect(VACIO).toEqual({
      q: '',
      periodos: [],
      disciplinas: [],
      museos: [],
      artistas: [],
      tecnicas: [],
      desde: null,
      hasta: null,
      conImagen: false,
      orden: 'artista',
      pagina: 1,
    })
  })

  it('lee listas con varios valores desde URLSearchParams y desde searchParams de Next', () => {
    const qs =
      'periodo=Siglo+XIX&periodo=Arte+Moderno&museo=MUNAL&disciplina=Pintura&tecnica=%C3%93leo'
    const desdeUrl = leerFiltros(new URLSearchParams(qs))
    const desdeNext = leerFiltros({
      periodo: ['Siglo XIX', 'Arte Moderno'],
      museo: 'MUNAL',
      disciplina: 'Pintura',
      tecnica: 'Óleo',
    })
    expect(desdeUrl).toEqual(desdeNext)
    expect(desdeUrl.periodos).toEqual(['Siglo XIX', 'Arte Moderno'])
    expect(desdeUrl.tecnicas).toEqual(['Óleo'])
  })

  it('descarta los valores vacíos de las listas', () => {
    expect(leerFiltros(new URLSearchParams('artista=&artista=Tamayo')).artistas).toEqual(['Tamayo'])
    expect(leerFiltros({ artista: ['', 'Tamayo', ''] }).artistas).toEqual(['Tamayo'])
  })

  it('recorta la búsqueda y la limita a 120 caracteres', () => {
    expect(leerFiltros({ q: '  paisaje  ' }).q).toBe('paisaje')
    expect(leerFiltros({ q: 'x'.repeat(500) }).q).toHaveLength(120)
  })

  it('con el parámetro repetido toma el primero en los campos de un solo valor', () => {
    const f = leerFiltros(new URLSearchParams('q=uno&q=dos&desde=1900&desde=1800'))
    expect(f.q).toBe('uno')
    expect(f.desde).toBe(1900)
  })

  it('lee el rango de años y descarta lo que no es número', () => {
    expect(leerFiltros({ desde: '1850', hasta: '1950' })).toMatchObject({
      desde: 1850,
      hasta: 1950,
    })
    expect(leerFiltros({ desde: 'abc', hasta: '' })).toMatchObject({ desde: null, hasta: null })
    // parseInt toma el prefijo numérico: "1900s" cuenta como 1900.
    expect(leerFiltros({ desde: '1900s' }).desde).toBe(1900)
  })

  it('un rango invertido se lee al derecho (INBAL-341)', () => {
    expect(leerFiltros({ desde: '1950', hasta: '1900' })).toMatchObject({
      desde: 1900,
      hasta: 1950,
    })
  })

  it('la página es al menos 1 y tiene un tope', () => {
    expect(leerFiltros({ pagina: '3' }).pagina).toBe(3)
    expect(leerFiltros({ pagina: '0' }).pagina).toBe(1)
    expect(leerFiltros({ pagina: '-5' }).pagina).toBe(1)
    expect(leerFiltros({ pagina: 'ultima' }).pagina).toBe(1)
    expect(leerFiltros({ pagina: '99999999999999999999' }).pagina).toBe(PAGINA_MAX)
  })

  it('solo acepta órdenes conocidos', () => {
    expect(leerFiltros({ orden: 'anio-desc' }).orden).toBe('anio-desc')
    expect(leerFiltros({ orden: 'recientes' }).orden).toBe('recientes')
    expect(leerFiltros({ orden: 'precio' }).orden).toBe('artista')
  })

  it('no toma como orden las propiedades heredadas de Object', () => {
    // Con "orden in ORDENES", ?orden=toString pasaba y la consulta recibía una función
    // como campo de orden.
    for (const orden of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      expect(leerFiltros({ orden }).orden).toBe('artista')
    }
  })

  it('"con imagen" se activa solo con imagen=1', () => {
    expect(leerFiltros({ imagen: '1' }).conImagen).toBe(true)
    expect(leerFiltros({ imagen: 'true' }).conImagen).toBe(false)
    expect(leerFiltros({ imagen: '0' }).conImagen).toBe(false)
  })
})

describe('escribirFiltros', () => {
  it('los valores por omisión no ensucian la URL', () => {
    expect(escribirFiltros(VACIO).toString()).toBe('')
    expect(escribirFiltros({}).toString()).toBe('')
  })

  it('ida y vuelta por la URL conserva todos los filtros', () => {
    const f: FiltrosObras = {
      q: 'retrato',
      periodos: ['Siglo XIX'],
      disciplinas: ['Pintura', 'Dibujo'],
      museos: ['MUNAL'],
      artistas: ['José María Velasco'],
      tecnicas: ['Óleo sobre tela'],
      desde: 1850,
      hasta: 1900,
      conImagen: true,
      orden: 'anio-asc',
      pagina: 2,
    }
    expect(leerFiltros(escribirFiltros(f))).toEqual(f)
  })

  it('escribe el año 0 y omite la página 1 y el orden por artista', () => {
    const p = escribirFiltros({ desde: 0, pagina: 1, orden: 'artista' })
    expect(p.toString()).toBe('desde=0')
  })

  it('repite el parámetro por cada valor de una lista', () => {
    expect(escribirFiltros({ museos: ['MAM', 'MUNAE'] }).getAll('museo')).toEqual(['MAM', 'MUNAE'])
  })
})

describe('hayFiltros', () => {
  it('es falso sin filtros aunque cambien el orden o la página', () => {
    expect(hayFiltros(VACIO)).toBe(false)
    expect(hayFiltros({ ...VACIO, orden: 'recientes', pagina: 4 })).toBe(false)
  })

  it('cualquier filtro lo vuelve verdadero, incluido el año 0', () => {
    const casos: Partial<FiltrosObras>[] = [
      { q: 'x' },
      { periodos: ['Siglo XIX'] },
      { disciplinas: ['Pintura'] },
      { museos: ['MAM'] },
      { artistas: ['Tamayo'] },
      { tecnicas: ['Óleo'] },
      { desde: 0 },
      { hasta: 2000 },
      { conImagen: true },
    ]
    for (const c of casos) expect(hayFiltros({ ...VACIO, ...c })).toBe(true)
  })
})

// INBAL-342: /obras?pagina=5000 o ?pagina=abc llevan a una página que existe.
describe('paginaCorregida', () => {
  it('sin parámetro o con una página válida no redirige', () => {
    expect(paginaCorregida(undefined, 10)).toBeNull()
    expect(paginaCorregida('3', 10)).toBeNull()
    expect(paginaCorregida('10', 10)).toBeNull()
  })

  it('más allá del final lleva a la última', () => {
    expect(paginaCorregida('4900', 4900)).toBeNull()
    expect(paginaCorregida('5000', 65)).toBe(65)
    expect(paginaCorregida('99999999999999999999', 65)).toBe(65)
  })

  it('lo que no es un número entero positivo lleva a la primera', () => {
    for (const v of ['abc', '', '0', '-2', '2.5', '1e3']) expect(paginaCorregida(v, 10)).toBe(1)
  })

  it('limpia la forma no canónica: ?pagina=1 y ceros a la izquierda', () => {
    expect(paginaCorregida('1', 10)).toBe(1)
    expect(paginaCorregida('05', 10)).toBe(5)
    // Repetida: cuenta la primera, como en leerFiltros.
    expect(paginaCorregida(['4', '7'], 10)).toBeNull()
  })

  it('sin resultados cualquier página lleva a la primera', () => {
    expect(paginaCorregida('3', 0)).toBe(1)
  })
})

describe('leerRangoAnios (INBAL-341)', () => {
  it('vacío es sin límite y un año suelto vale de un lado', () => {
    expect(leerRangoAnios('', '', 2026)).toEqual({ desde: null, hasta: null, intercambiado: false })
    expect(leerRangoAnios(' 1900 ', '', 2026)).toEqual({
      desde: 1900,
      hasta: null,
      intercambiado: false,
    })
  })

  it('intercambia un rango al revés y lo dice', () => {
    expect(leerRangoAnios('1950', '1900', 2026)).toEqual({
      desde: 1900,
      hasta: 1950,
      intercambiado: true,
    })
  })

  it('rechaza lo que no es un año entre 1 y el año actual', () => {
    for (const v of ['abc', '0', '-5', '1900.5', '2027', '19000'])
      expect(leerRangoAnios(v, '', 2026)).toEqual({ error: 'Escribe un año entre 1 y 2026.' })
    // El límite inferior no depende de las fechas de la base: una obra del siglo VIII vale.
    expect(leerRangoAnios('701', '800', 2026)).toMatchObject({ desde: 701, hasta: 800 })
  })
})

// INBAL-339: Relevancia es el orden por omisión mientras hay búsqueda.
describe('orden por relevancia', () => {
  it('con búsqueda y sin orden en la URL ordena por relevancia; sin búsqueda, por artista', () => {
    expect(leerFiltros({ q: 'orozco' }).orden).toBe('relevancia')
    expect(leerFiltros({}).orden).toBe('artista')
    expect(leerFiltros({ q: 'orozco', orden: 'artista' }).orden).toBe('artista')
  })

  it('Relevancia sin búsqueda no aplica y queda Artista', () => {
    expect(leerFiltros({ orden: 'relevancia' }).orden).toBe('artista')
    expect(escribirFiltros({ orden: 'relevancia' }).toString()).toBe('')
  })

  it('la URL solo lleva el orden cuando no es el de omisión para esa búsqueda', () => {
    expect(escribirFiltros({ q: 'orozco', orden: 'relevancia' }).toString()).toBe('q=orozco')
    expect(escribirFiltros({ q: 'orozco', orden: 'artista' }).toString()).toBe(
      'q=orozco&orden=artista',
    )
    const casos: Partial<FiltrosObras>[] = [
      { q: 'orozco', orden: 'artista' },
      { q: 'orozco', orden: 'relevancia' },
      { q: '', orden: 'anio-desc' },
    ]
    for (const f of casos) expect(leerFiltros(escribirFiltros(f))).toMatchObject(f)
  })

  it('Relevancia solo se ofrece con búsqueda', () => {
    expect(ordenesDisponibles('').map(([o]) => o)).not.toContain('relevancia')
    expect(ordenesDisponibles('orozco')[0]).toEqual(['relevancia', 'Relevancia'])
  })

  it('al buscar pasa a Relevancia y al borrar la búsqueda regresa al orden anterior', () => {
    expect(ordenAlBuscar({ q: '', orden: 'anio-desc' }, 'orozco', null)).toEqual({
      orden: 'relevancia',
      previo: 'anio-desc',
    })
    // Mientras se sigue escribiendo no cambia, aunque se haya elegido otro.
    expect(ordenAlBuscar({ q: 'oro', orden: 'artista' }, 'orozco', 'anio-desc')).toEqual({
      orden: 'artista',
      previo: 'anio-desc',
    })
    expect(ordenAlBuscar({ q: 'orozco', orden: 'relevancia' }, '', 'anio-desc')).toEqual({
      orden: 'anio-desc',
      previo: null,
    })
  })

  it('si se llegó buscando, al borrar se queda el orden elegido o Artista', () => {
    expect(ordenAlBuscar({ q: 'orozco', orden: 'relevancia' }, '', null).orden).toBe('artista')
    expect(ordenAlBuscar({ q: 'orozco', orden: 'recientes' }, '', null).orden).toBe('recientes')
  })
})
