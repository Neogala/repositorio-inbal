import { parse } from 'qs-esm'
import { describe, expect, it } from 'vitest'

import {
  alternarOrden,
  condicion,
  consulta,
  consultaConteo,
  leer,
  LISTAS,
  POR_PAGINA,
  resumen,
  valorCelda,
} from '@/lib/lista-registros'

describe('condicion', () => {
  it('sin búsqueda ni filtro no restringe nada', () => {
    expect(condicion(LISTAS.autores, { q: '', filtro: 'todos' })).toBeUndefined()
    expect(condicion(LISTAS.audios, { q: '  ', filtro: '' })).toBeUndefined()
  })

  it('el catálogo busca la clave tal cual y el nombre sin acentos', () => {
    expect(condicion(LISTAS.autores, { q: 'Velázquez', filtro: 'todos' })).toEqual({
      or: [{ clave: { like: 'Velázquez' } }, { busqueda: { like: 'velazquez' } }],
    })
  })

  it('junta filtro y búsqueda', () => {
    expect(condicion(LISTAS.tecnicas, { q: 'óleo', filtro: 'desactivados' })).toEqual({
      and: [
        { activo: { equals: false } },
        { or: [{ clave: { like: 'óleo' } }, { busqueda: { like: 'oleo' } }] },
      ],
    })
  })

  it('un filtro sin búsqueda va solo', () => {
    expect(condicion(LISTAS.bitacora, { q: '', filtro: 'publico' })).toEqual({
      accion: { in: ['publico', 'oculto'] },
    })
  })
})

describe('consulta', () => {
  it('pagina, ordena y no trae relaciones', () => {
    const p = parse(
      consulta(LISTAS.audios, { q: 'mar', filtro: '', orden: '', pagina: 3 }).slice(1),
    )
    expect(p).toMatchObject({ limit: String(POR_PAGINA), page: '3', sort: 'titulo', depth: '0' })
    expect(p.where).toEqual({ or: [{ titulo: { like: 'mar' } }, { filename: { like: 'mar' } }] })
  })

  it('el conteo solo lleva el filtro', () => {
    expect(consultaConteo(LISTAS.autores, 'todos')).toBe('')
    expect(parse(consultaConteo(LISTAS.autores, 'activos').slice(1))).toEqual({
      where: { activo: { not_equals: 'false' } },
    })
  })
})

describe('alternarOrden', () => {
  it('primero ascendente, luego descendente', () => {
    expect(alternarOrden('nombre', 'clave')).toBe('clave')
    expect(alternarOrden('clave', 'clave')).toBe('-clave')
    expect(alternarOrden('-clave', 'clave')).toBe('clave')
  })
})

describe('valorCelda', () => {
  const [titulo, , estado, actualizado] = LISTAS.autores.columnas

  it('título con línea secundaria', () => {
    expect(valorCelda({ nombre: 'Kahlo, Frida', vida: '1907 – 1954' }, titulo.celda)).toEqual({
      texto: 'Kahlo, Frida',
      secundario: '1907 – 1954',
    })
    expect(valorCelda({ nombre: '' }, titulo.celda)).toEqual({ texto: 'Sin título' })
  })

  it('en Bitácora, sin obra muestra la cuenta', () => {
    const celda = LISTAS.bitacora.columnas[2].celda
    expect(valorCelda({ obraTitulo: 'Paisaje', cuenta: 'a@b.mx' }, celda).texto).toBe('Paisaje')
    expect(valorCelda({ obraTitulo: '', cuenta: 'a@b.mx', resumen: 'Alta' }, celda)).toEqual({
      texto: 'a@b.mx',
      secundario: 'Alta',
    })
    expect(valorCelda({}, celda).texto).toBe('Sin título')
  })

  it('activo vacío cuenta como activo', () => {
    expect(valorCelda({}, estado.celda)).toEqual({ texto: 'Activo', tono: 'ok' })
    expect(valorCelda({ activo: false }, estado.celda)).toEqual({
      texto: 'Desactivado',
      tono: 'off',
    })
  })

  it('insignias de lista: vacío no muestra nada y un valor desconocido se ve tal cual', () => {
    const decision = LISTAS.bitacora.columnas[4].celda
    expect(valorCelda({ estado: null }, decision)).toEqual({ texto: '' })
    expect(valorCelda({ estado: 'aprobada' }, decision)).toEqual({ texto: 'Aprobada', tono: 'ok' })
    expect(valorCelda({ estado: 'otra' }, decision)).toEqual({ texto: 'otra', tono: 'off' })
  })

  it('lee campos anidados (permisos de uso)', () => {
    const uso = LISTAS.documentos.columnas[2].celda
    expect(valorCelda({ permisos: { uso: 'restringido' } }, uso)).toEqual({
      texto: 'Restringido',
      tono: 'error',
    })
    expect(leer({ a: 1 }, 'a.b')).toBeUndefined()
  })

  it('fechas, con y sin hora', () => {
    expect(valorCelda({ updatedAt: '2026-11-03T12:00:00Z' }, actualizado.celda).texto).toMatch(
      /2026/,
    )
    const fecha = LISTAS.bitacora.columnas[0].celda
    expect(valorCelda({ createdAt: '2026-11-03T12:00:00Z' }, fecha).texto).toMatch(/2026/)
    expect(valorCelda({ updatedAt: 'no es fecha' }, actualizado.celda)).toEqual({ texto: '' })
    expect(valorCelda({}, actualizado.celda)).toEqual({ texto: '' })
  })

  it('conteo de obras y texto simple', () => {
    const obras = LISTAS.documentos.columnas[1].celda
    expect(valorCelda({ obras: [1] }, obras)).toEqual({ texto: '1 obra' })
    expect(valorCelda({ obras: [1, 2] }, obras)).toEqual({ texto: '2 obras' })
    expect(valorCelda({}, obras)).toEqual({ texto: '—' })
    const clave = LISTAS.autores.columnas[1].celda
    expect(valorCelda({ clave: 'AUT-1' }, clave)).toEqual({ texto: 'AUT-1' })
    expect(valorCelda({}, clave)).toEqual({ texto: '' })
  })
})

describe('resumen', () => {
  it('singular y plural', () => {
    expect(resumen(LISTAS.autores, 1)).toBe('1 autor')
    expect(resumen(LISTAS.autores, 4937)).toBe('4,937 autores')
    expect(resumen(LISTAS.bitacora, 0)).toBe('0 registros')
  })

  it('cada catálogo tiene su botón de alta y los periodos se ordenan por su orden', () => {
    expect(LISTAS.tecnicas.nuevo).toBe('+ Nueva técnica')
    expect(LISTAS.periodos.orden).toBe('orden')
    expect(LISTAS.bitacora.nuevo).toBeUndefined()
  })
})
