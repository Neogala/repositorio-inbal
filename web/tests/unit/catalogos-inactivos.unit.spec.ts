import { describe, expect, it } from 'vitest'

import {
  avisoDesactivar,
  avisoInactivo,
  sustitucionLista,
  terminosPropuestos,
  fichas,
  motivoNoEliminar,
  resumenSustitucion,
  revisarSustitucion,
  terminoAsignable,
} from '@/lib/catalogos-inactivos'

// INBAL-326: desactivar un valor de catálogo conserva sus fichas; sustituirlo es aparte.
describe('valores de catálogo inactivos', () => {
  it('el aviso de desactivar lleva el número de fichas y el texto acordado', () => {
    expect(avisoDesactivar(30)).toBe(
      'Este valor está asociado a 30 fichas de obra. Si lo desactivas, las fichas conservarán su información, pero el valor dejará de estar disponible para nuevas asignaciones.',
    )
    expect(avisoDesactivar(1)).toBe(
      'Este valor está asociado a 1 ficha de obra. Si lo desactivas, la ficha conservará su información, pero el valor dejará de estar disponible para nuevas asignaciones.',
    )
    expect(avisoDesactivar(1234)).toContain('1,234 fichas de obra')
    expect(avisoDesactivar(0)).toContain('no está asociado a ninguna ficha')
  })

  it('cuenta en singular y plural', () => {
    expect(fichas(1)).toBe('1 ficha de obra')
    expect(fichas(2)).toBe('2 fichas de obra')
  })

  it('no deja eliminar un valor con fichas, incluidas las de la papelera, y dice por qué', () => {
    expect(motivoNoEliminar({ total: 0, papelera: 0 })).toBeNull()
    expect(motivoNoEliminar({ total: 3, papelera: 0 })).toBe(
      'No se puede eliminar: este valor está asociado a 3 fichas de obra. Sustitúyelo en las fichas vinculadas o desactívalo.',
    )
    expect(motivoNoEliminar({ total: 1, papelera: 0 })).toBe(
      'No se puede eliminar: este valor está asociado a 1 ficha de obra. Sustitúyelo en la ficha vinculada o desactívalo.',
    )
    expect(motivoNoEliminar({ total: 0, papelera: 1 })).toContain('1 ficha de obra en la papelera')
    expect(motivoNoEliminar({ total: 2, papelera: 1 })).toContain(
      '2 fichas de obra y 1 ficha de obra en la papelera',
    )
  })

  it('la sustitución pide un destino activo y distinto', () => {
    const origen = { id: 1, nombre: 'Oleo', activo: false }
    expect(revisarSustitucion(null, { id: 2, activo: true })).toBe(
      'El valor de origen ya no existe.',
    )
    expect(revisarSustitucion(origen, null)).toBe('Elige el valor activo que lo sustituye.')
    expect(revisarSustitucion(origen, { id: 1, activo: false })).toBe(
      'Elige un valor distinto del original.',
    )
    expect(revisarSustitucion(origen, { id: 2, activo: false })).toBe(
      'El valor que lo sustituye debe estar activo.',
    )
    expect(revisarSustitucion(origen, { id: 2, activo: true })).toBeNull()
    // Un origen activo también se puede sustituir (duplicado aún activo).
    expect(revisarSustitucion({ id: 1, activo: true }, { id: 2 })).toBeNull()
  })

  it('el resumen de la sustitución muestra origen, destino y cantidad', () => {
    const r = resumenSustitucion('Oleo', 'Óleo', 30)
    expect(r).toContain('Origen: «Oleo»')
    expect(r).toContain('Destino: «Óleo»')
    expect(r).toContain('Fichas afectadas: 30')
    expect(r).toContain('no se desactiva')
    expect(r).toContain('Las fichas pasarán a «Óleo»')
    expect(resumenSustitucion('Oleo', 'Óleo', 1)).toContain(
      'Fichas afectadas: 1. La ficha pasará a «Óleo»',
    )
  })

  it('el aviso de sustitución concuerda en singular y plural', () => {
    expect(sustitucionLista(1, 'Óleo')).toBe('Listo: 1 ficha de obra ahora tiene «Óleo».')
    expect(sustitucionLista(3, 'Óleo')).toBe('Listo: 3 fichas de obra ahora tienen «Óleo».')
  })

  it('el aviso de valor inactivo dice cuál y de qué catálogo', () => {
    expect(avisoInactivo('Temple', 'Técnicas')).toBe(
      '«Temple» está inactivo en el catálogo de técnicas: elige un valor activo.',
    )
    expect(avisoInactivo(null)).toBe(
      'Este valor está inactivo en el catálogo: elige un valor activo.',
    )
    expect(terminoAsignable(5, null, false, { nombre: 'Temple', catalogo: 'Técnicas' })).toBe(
      '«Temple» está inactivo en el catálogo de técnicas: elige un valor activo.',
    )
  })

  it('de una propuesta revisa solo los términos enviados que cambian', () => {
    const campos = [
      { campo: 'tecnicaCat', slug: 'tecnicas' },
      { campo: 'autorCat', slug: 'autores' },
      { campo: 'periodoCat', slug: 'periodos' },
    ]
    const original = {
      tecnicaCat: 1,
      autorCat: 2,
      periodoCat: 3,
      propuesta: { cambios: { autorCat: 9 } },
    }
    const data = { tecnicaCat: 7, autorCat: { id: 9 }, periodoCat: 3, disciplinaCat: 4 }
    expect(
      terminosPropuestos(data, original, ['tecnicaCat', 'autorCat', 'periodoCat'], campos),
    ).toEqual([{ campo: 'tecnicaCat', slug: 'tecnicas', id: 7 }])
    // Lo no enviado o vacío no se revisa.
    expect(terminosPropuestos({ tecnicaCat: null }, {}, ['tecnicaCat'], campos)).toEqual([])
    expect(terminosPropuestos({ tecnicaCat: 7 }, { propuesta: null }, [], campos)).toEqual([])
  })

  it('un valor inactivo no se asigna, pero la ficha que ya lo tiene se guarda', () => {
    // Activo o sin valor: siempre vale.
    expect(terminoAsignable(5, null, true)).toBe(true)
    expect(terminoAsignable(5, null, null)).toBe(true)
    expect(terminoAsignable(null, 5, false)).toBe(true)
    // Ficha nueva o que cambia a un valor inactivo: no.
    expect(terminoAsignable(5, null, false)).toMatch(/inactivo/)
    expect(terminoAsignable(5, 7, false)).toMatch(/inactivo/)
    // Ficha que ya lo tenía: sí, llegue como id o poblado.
    expect(terminoAsignable(5, 5, false)).toBe(true)
    expect(terminoAsignable({ id: 5 }, 5, false)).toBe(true)
    expect(terminoAsignable(5, { id: 5, nombre: 'Óleo' }, false)).toBe(true)
  })
})
