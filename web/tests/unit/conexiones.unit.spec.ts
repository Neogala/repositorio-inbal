import { describe, expect, it } from 'vitest'

import {
  claveDeValor,
  decadaDe,
  enlaceObras,
  escribirPedido,
  esDesconocido,
  esTipoAtributo,
  etiquetaDecada,
  idAtributo,
  idObra,
  leerPedido,
  plural,
  relacionesDe,
  TIPOS,
  TIPOS_ATRIBUTO,
  EXPLICACIONES,
  variantesDe,
} from '@/lib/conexiones-reglas'
import { mainNav } from '@/lib/navigation'
import { DIRECCIONES_RESERVADAS } from '@/lib/paginas-pie'

// INBAL-333: reglas de Conexiones del acervo (conexiones/README.md del prototipo).
describe('claveDeValor', () => {
  it('ignora acentos, mayúsculas, puntuación y espacios de más', () => {
    expect(claveDeValor('  Óleo/Tela ')).toBe('oleo tela')
    expect(claveDeValor('óleo   tela')).toBe(claveDeValor('Oleo, tela.'))
    expect(claveDeValor('Ñandú')).toBe('nandu')
  })

  it('no reordena nombres: no fusiona identidades parecidas', () => {
    expect(claveDeValor('Orozco, José Clemente')).not.toBe(claveDeValor('José Clemente Orozco'))
  })

  it('valores vacíos dan cadena vacía', () => {
    expect(claveDeValor(null)).toBe('')
    expect(claveDeValor(undefined)).toBe('')
    expect(claveDeValor(' -- ')).toBe('')
  })
})

describe('esDesconocido', () => {
  it('no conecta valores sin identificar', () => {
    for (const v of [
      'Autor sin identificar',
      'Sin especificar',
      'Desconocido',
      'ANÓNIMO',
      'Anónima',
      'Sin dato',
      'No identificado',
      '',
      null,
    ]) {
      expect(esDesconocido(v), String(v)).toBe(true)
    }
  })

  it('un nombre real sí cuenta', () => {
    expect(esDesconocido('Frida Kahlo Calderón')).toBe(false)
    expect(esDesconocido('Óleo sobre tela')).toBe(false)
  })
})

describe('decadaDe', () => {
  it('solo de años enteros registrados', () => {
    expect(decadaDe(1939)).toBe(1930)
    expect(decadaDe(1939, 1939)).toBe(1930)
    expect(decadaDe(1930, 1939)).toBe(1930)
    expect(decadaDe(2000, null)).toBe(2000)
    expect(decadaDe(null)).toBeNull()
    expect(decadaDe(undefined)).toBeNull()
    expect(decadaDe(1939.5)).toBeNull()
    expect(decadaDe('1939')).toBeNull()
  })

  it('un periodo que cruza décadas no tiene una sola década', () => {
    expect(decadaDe(1925, 1945)).toBeNull()
    expect(decadaDe(1925, 1930.5)).toBeNull()
  })

  it('etiqueta del rango', () => {
    expect(etiquetaDecada(1920)).toBe('1920–1929')
  })
})

describe('relacionesDe', () => {
  it('saca autor, técnica, disciplina, década y acervo', () => {
    expect(
      relacionesDe({
        autor: 'Frida Kahlo',
        tecnica: 'Óleo sobre tela',
        disciplina: 'Pintura',
        museo: 'MAM',
        anioInicio: 1939,
        anioFin: 1939,
      }),
    ).toEqual([
      { tipo: 'autor', valor: 'Frida Kahlo' },
      { tipo: 'tecnica', valor: 'Óleo sobre tela' },
      { tipo: 'disciplina', valor: 'Pintura' },
      { tipo: 'decada', valor: '1930' },
      { tipo: 'acervo', valor: 'MAM' },
    ])
  })

  it('omite la técnica cuando solo repite la disciplina', () => {
    const r = relacionesDe({ tecnica: 'Fotografía', disciplina: 'fotografia', museo: 'MAM' })
    expect(r.map((x) => x.tipo)).toEqual(['disciplina', 'acervo'])
  })

  it('omite valores desconocidos y fechas ausentes', () => {
    const r = relacionesDe({
      autor: 'Autor sin identificar',
      tecnica: 'Sin especificar',
      disciplina: '  ',
      museo: 'MUNAL',
      anioInicio: null,
    })
    expect(r).toEqual([{ tipo: 'acervo', valor: 'MUNAL' }])
  })

  it('sin acervo no hay relación de acervo', () => {
    expect(relacionesDe({})).toEqual([])
  })
})

describe('variantesDe', () => {
  const opciones = [
    { valor: 'Óleo sobre tela', total: 30 },
    { valor: 'oleo sobre tela', total: 2 },
    { valor: 'Óleo sobre tela y madera', total: 1 },
  ]
  it('reúne las formas que son el mismo valor, y solo esas', () => {
    expect(variantesDe(opciones, 'OLEO SOBRE TELA').map((o) => o.total)).toEqual([30, 2])
    expect(variantesDe(opciones, '')).toEqual([])
  })
})

describe('identificadores y enlaces', () => {
  it('ids de nodo', () => {
    expect(idObra('13157')).toBe('obra:13157')
    expect(idAtributo('autor', 'Frida Kahlo')).toBe('autor:frida kahlo')
    expect(idAtributo('acervo', 'MAM')).toBe('acervo:MAM')
    expect(idAtributo('decada', '1930')).toBe('decada:1930')
  })

  it('liga a Obras con el filtro de cada relación', () => {
    expect(enlaceObras('autor', ['Frida Kahlo', 'frida kahlo'])).toBe(
      '/obras?artista=Frida+Kahlo&artista=frida+kahlo',
    )
    expect(enlaceObras('tecnica', ['Óleo'])).toBe('/obras?tecnica=%C3%93leo')
    expect(enlaceObras('disciplina', ['Pintura'])).toBe('/obras?disciplina=Pintura')
    expect(enlaceObras('acervo', ['MAM'])).toBe('/obras?museo=MAM')
    expect(enlaceObras('decada', ['1930'])).toBe('/obras?desde=1930&hasta=1939')
    expect(enlaceObras('autor', [])).toBeNull()
  })

  it('lee y escribe el centro de la URL', () => {
    expect(leerPedido(new URLSearchParams('obra=13157'))).toEqual({ tipo: 'obra', clave: '13157' })
    expect(leerPedido({ relacion: 'autor', valor: ['Frida Kahlo', 'x'] })).toEqual({
      tipo: 'atributo',
      relacion: 'autor',
      valor: 'Frida Kahlo',
    })
    expect(leerPedido({ relacion: 'fondo', valor: 'x' })).toBeNull()
    expect(leerPedido({ relacion: 'autor' })).toBeNull()
    expect(leerPedido({})).toBeNull()
    expect(escribirPedido({ tipo: 'obra', clave: 'PE-00125' })).toBe('obra=PE-00125')
    expect(escribirPedido({ tipo: 'atributo', relacion: 'decada', valor: '1930' })).toBe(
      'relacion=decada&valor=1930',
    )
    expect(esTipoAtributo('acervo')).toBe(true)
    expect(esTipoAtributo('obra')).toBe(false)
  })

  it('cada relación tiene nombre, color y explicación', () => {
    for (const t of TIPOS_ATRIBUTO) {
      expect(TIPOS[t].etiqueta).toBeTruthy()
      expect(TIPOS[t].color).toMatch(/^#[0-9a-f]{6}$/i)
      expect(EXPLICACIONES[t]).toBeTruthy()
    }
    expect(plural(1, 'obra', 'obras')).toBe('1 obra')
    expect(plural(1200, 'obra', 'obras')).toBe('1,200 obras')
  })
})

describe('integración en el sitio', () => {
  it('Conexiones va en el menú entre Acervos y Curadurías', () => {
    const rutas = mainNav.map((l) => l.href)
    expect(rutas.indexOf('/conexiones')).toBe(rutas.indexOf('/acervos') + 1)
    expect(rutas.indexOf('/curadurias')).toBe(rutas.indexOf('/conexiones') + 1)
  })

  it('ninguna página de texto puede tomar /conexiones', () => {
    expect(DIRECCIONES_RESERVADAS).toContain('conexiones')
  })
})
