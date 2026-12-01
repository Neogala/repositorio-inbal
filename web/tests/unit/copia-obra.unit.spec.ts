// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import {
  borrarCopiasAlSalir,
  camposCambiados,
  claveCopia,
  guardarCopia,
  leerCopia,
  marcarSalida,
} from '@/lib/copia-obra'

describe('copia de recuperación', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('separa la copia por usuario y por obra', () => {
    expect(claveCopia(1, 5)).not.toBe(claveCopia(2, 5))
    expect(claveCopia(1, 5)).not.toBe(claveCopia(1, 6))
    expect(claveCopia(1)).toContain('nueva')
  })

  it('guarda solo lo que cambió, sin campos calculados', () => {
    const cambios = camposCambiados(
      { titulo: 'B', autor: 'X', busqueda: 'b', vacio: undefined, grupo: { a: 1 } },
      { titulo: 'A', autor: 'X', busqueda: 'a', vacio: null, grupo: { a: 1 } },
    )
    expect(cambios).toEqual({ titulo: 'B' })
  })

  it('recupera lo guardado', () => {
    guardarCopia('inbal:copia:1:5', { titulo: 'B' })
    expect(leerCopia('inbal:copia:1:5')?.campos).toEqual({ titulo: 'B' })
  })

  it('una copia de más de una semana se borra', () => {
    guardarCopia('inbal:copia:1:5', { titulo: 'B' })
    const enOchoDias = Date.now() + 8 * 24 * 60 * 60 * 1000
    expect(leerCopia('inbal:copia:1:5', enOchoDias)).toBeNull()
    expect(localStorage.getItem('inbal:copia:1:5')).toBeNull()
  })

  it('ignora una copia dañada', () => {
    localStorage.setItem('inbal:copia:1:5', 'no es json')
    expect(leerCopia('inbal:copia:1:5')).toBeNull()
  })

  it('llegar al login sin haber pedido salir conserva la copia', () => {
    guardarCopia('inbal:copia:1:5', { titulo: 'B' })
    borrarCopiasAlSalir()
    expect(leerCopia('inbal:copia:1:5')).not.toBeNull()
  })

  it('cerrar sesión borra todas las copias y nada más', () => {
    guardarCopia('inbal:copia:1:5', { titulo: 'B' })
    guardarCopia('inbal:copia:2:6', { titulo: 'C' })
    localStorage.setItem('inbal:galeria-obras', '{}')
    marcarSalida()
    borrarCopiasAlSalir()
    expect(leerCopia('inbal:copia:1:5')).toBeNull()
    expect(leerCopia('inbal:copia:2:6')).toBeNull()
    expect(localStorage.getItem('inbal:galeria-obras')).toBe('{}')
  })
})
