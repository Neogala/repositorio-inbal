import { describe, expect, it } from 'vitest'

import { leerFiltros } from '@/lib/filtros-obras'
import {
  CLAVE_LISTADO,
  CLAVE_REGRESO,
  destinoVolver,
  guardarListado,
  marcarRegreso,
  rutaListado,
  tomarRegreso,
} from '@/lib/volver-obras'

// sessionStorage de mentira.
function almacen() {
  const datos = new Map<string, string>()
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
    removeItem: (k: string) => void datos.delete(k),
  }
}

// Almacén bloqueado (modo privado, cookies desactivadas): todo lanza.
const bloqueado = {
  getItem: () => {
    throw new Error('bloqueado')
  },
  setItem: () => {
    throw new Error('bloqueado')
  },
  removeItem: () => {
    throw new Error('bloqueado')
  },
}

const FRIDA = rutaListado(leerFiltros({ q: 'Frida', museo: 'MAM' }))

describe('Volver a Obras (INBAL-321)', () => {
  it('la ruta del listado lleva búsqueda, filtros, orden y página', () => {
    expect(FRIDA).toBe('/obras?q=Frida&museo=MAM')
    expect(rutaListado(leerFiltros({ museo: 'MAM', orden: 'anio-desc', pagina: '3' }))).toBe(
      '/obras?museo=MAM&orden=anio-desc&pagina=3',
    )
    expect(rutaListado(leerFiltros({}))).toBe('/obras')
  })

  it('sin listado guardado lleva a /obras', () => {
    expect(destinoVolver(almacen())).toBe('/obras')
  })

  it('regresa al último listado guardado', () => {
    const a = almacen()
    guardarListado(a, '/obras?museo=MAM', 0)
    guardarListado(a, FRIDA, 640)
    expect(destinoVolver(a)).toBe(FRIDA)
  })

  it('solo acepta URLs de /obras y las normaliza', () => {
    const a = almacen()
    for (const ruta of ['https://otro.sitio/obras', '/obras/13154', '/obrasx', '/acervos', 42]) {
      a.datos.set(CLAVE_LISTADO, JSON.stringify({ ruta, y: 10 }))
      expect(destinoVolver(a)).toBe('/obras')
    }
    a.datos.set(CLAVE_LISTADO, JSON.stringify({ ruta: '/obras?museo=MAM&q=Frida&raro=1' }))
    expect(destinoVolver(a)).toBe(FRIDA)
    a.datos.set(CLAVE_LISTADO, '{roto')
    expect(destinoVolver(a)).toBe('/obras')
  })

  it('al volver con el botón restaura la altura una sola vez', () => {
    const a = almacen()
    guardarListado(a, FRIDA, 640.4)
    expect(tomarRegreso(a, FRIDA)).toBeNull()
    marcarRegreso(a)
    expect(a.datos.get(CLAVE_REGRESO)).toBe('1')
    expect(tomarRegreso(a, FRIDA)).toBe(640)
    expect(tomarRegreso(a, FRIDA)).toBeNull()
  })

  it('si el listado no es el guardado sube al inicio', () => {
    const a = almacen()
    guardarListado(a, FRIDA, 640)
    marcarRegreso(a)
    expect(tomarRegreso(a, '/obras')).toBe(0)
    marcarRegreso(a)
    a.datos.delete(CLAVE_LISTADO)
    expect(tomarRegreso(a, '/obras')).toBe(0)
  })

  it('una altura inválida cuenta como el inicio', () => {
    const a = almacen()
    a.datos.set(CLAVE_LISTADO, JSON.stringify({ ruta: FRIDA, y: 'mucho' }))
    marcarRegreso(a)
    expect(tomarRegreso(a, FRIDA)).toBe(0)
    a.datos.set(CLAVE_LISTADO, JSON.stringify({ ruta: FRIDA, y: -5 }))
    marcarRegreso(a)
    expect(tomarRegreso(a, FRIDA)).toBe(0)
  })

  it('un almacén bloqueado no rompe la ficha ni el listado', () => {
    expect(() => guardarListado(bloqueado, FRIDA, 10)).not.toThrow()
    expect(() => marcarRegreso(bloqueado)).not.toThrow()
    expect(destinoVolver(bloqueado)).toBe('/obras')
    expect(tomarRegreso(bloqueado, FRIDA)).toBeNull()
  })
})
