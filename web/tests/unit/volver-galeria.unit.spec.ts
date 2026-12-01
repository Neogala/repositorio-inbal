import { describe, expect, it } from 'vitest'

import {
  CLAVE_GALERIA,
  LISTADO_INICIAL,
  MAX_PAGINAS,
  RUTA_GALERIA,
  alturaGuardada,
  destinoGaleria,
  destinoMenuObras,
  escribirListado,
  guardarGaleria,
  hayListadoEnUrl,
  leerListado,
  normalizarRuta,
  rutaGaleria,
} from '@/lib/volver-galeria'

const SIN_FILTROS = `${RUTA_GALERIA}?estado=todas`

// INBAL-321 (panel): la galería de Obras recuerda búsqueda, filtros, orden, páginas y altura.
function almacen(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial))
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  }
}

const roto = {
  getItem: () => {
    throw new Error('bloqueado')
  },
  setItem: () => {
    throw new Error('bloqueado')
  },
}

describe('listado de la galería en la dirección', () => {
  it('sin parámetros no hay listado y se lee el inicial', () => {
    const p = new URLSearchParams('limit=10&page=2')
    expect(hayListadoEnUrl(p)).toBe(false)
    expect(leerListado(p)).toEqual(LISTADO_INICIAL)
  })

  it('cualquier parámetro propio cuenta como listado', () => {
    for (const k of ['estado', 'q', 'acervo', 'autor', 'orden', 'pag']) {
      expect(hayListadoEnUrl(new URLSearchParams(`${k}=x`))).toBe(true)
    }
  })

  it('ida y vuelta con todos los valores', () => {
    const l = {
      q: 'Rivera ñ',
      acervo: 'MUNAL',
      estado: 'publicadas',
      orden: 'titulo',
      autor: 41,
      paginas: 3,
    } as const
    const p = escribirListado(l)
    expect(p.toString()).toBe(
      'estado=publicadas&q=Rivera+%C3%B1&acervo=MUNAL&autor=41&orden=titulo&pag=3',
    )
    expect(leerListado(p)).toEqual(l)
  })

  it('el estado siempre va; lo demás solo si cambia', () => {
    expect(rutaGaleria(LISTADO_INICIAL)).toBe(`${RUTA_GALERIA}?estado=todas`)
    expect(escribirListado({ ...LISTADO_INICIAL, q: '   ' }).has('q')).toBe(false)
  })

  it('descarta valores desconocidos y limita páginas y textos', () => {
    const p = new URLSearchParams(
      `estado=otro&orden=precio&pag=999&q=${'a'.repeat(300)}&acervo=${'b'.repeat(80)}`,
    )
    const l = leerListado(p)
    expect(l.estado).toBe('todas')
    expect(l.orden).toBe('autor')
    expect(l.paginas).toBe(MAX_PAGINAS)
    expect(l.q).toHaveLength(200)
    expect(l.acervo).toHaveLength(40)
    for (const pag of ['0', '-2', '1.5', 'abc']) {
      expect(leerListado(new URLSearchParams({ pag })).paginas).toBe(1)
      expect(leerListado(new URLSearchParams({ autor: pag })).autor).toBeNull()
    }
    expect(escribirListado({ ...LISTADO_INICIAL, paginas: 50 }).get('pag')).toBe(
      String(MAX_PAGINAS),
    )
  })

  it('normaliza solo direcciones de la galería con listado', () => {
    expect(normalizarRuta(`${RUTA_GALERIA}?acervo=MAM&limit=10&q=x`)).toBe(
      `${RUTA_GALERIA}?estado=todas&q=x&acervo=MAM`,
    )
    expect(normalizarRuta(RUTA_GALERIA)).toBeNull()
    expect(normalizarRuta(`${RUTA_GALERIA}/12?q=x`)).toBeNull()
    expect(normalizarRuta(`${RUTA_GALERIA}x?q=x`)).toBeNull()
    expect(normalizarRuta('https://otro.mx/admin/collections/obras?q=x')).toBeNull()
    expect(normalizarRuta(42)).toBeNull()
  })
})

describe('regreso a la galería', () => {
  it('sin listado guardado, "← Obras" lleva a la galería sin filtros', () => {
    expect(destinoGaleria(almacen())).toBe(SIN_FILTROS)
    expect(alturaGuardada(almacen(), `${RUTA_GALERIA}?estado=todas`)).toBeNull()
  })

  it('guarda el listado normalizado con su altura', () => {
    const a = almacen()
    guardarGaleria(a, `${RUTA_GALERIA}?q=Frida&estado=ocultas&pag=2`, 812.6)
    expect(JSON.parse(a.datos.get(CLAVE_GALERIA)!)).toEqual({
      ruta: `${RUTA_GALERIA}?estado=ocultas&q=Frida&pag=2`,
      y: 812.6,
    })
    expect(destinoGaleria(a)).toBe(`${RUTA_GALERIA}?estado=ocultas&q=Frida&pag=2`)
    // Misma dirección aunque Payload le agregue sus parámetros o cambie el orden.
    expect(alturaGuardada(a, `${RUTA_GALERIA}?pag=2&limit=25&estado=ocultas&q=Frida`)).toBe(813)
    // Otro listado: empieza arriba.
    expect(alturaGuardada(a, `${RUTA_GALERIA}?estado=todas`)).toBeNull()
  })

  it('no guarda direcciones ajenas', () => {
    const a = almacen()
    guardarGaleria(a, '/admin/collections/media?q=x', 10)
    expect(a.datos.size).toBe(0)
  })

  it('ignora lo que no es un listado válido', () => {
    const malo = (v: string) => almacen({ [CLAVE_GALERIA]: v })
    expect(destinoGaleria(malo('no es json'))).toBe(SIN_FILTROS)
    expect(destinoGaleria(malo(JSON.stringify({ ruta: 'https://otro.mx' })))).toBe(SIN_FILTROS)
    expect(destinoGaleria(malo('null'))).toBe(SIN_FILTROS)
    const sinAltura = malo(JSON.stringify({ ruta: `${RUTA_GALERIA}?q=x`, y: -5 }))
    expect(alturaGuardada(sinAltura, `${RUTA_GALERIA}?q=x`)).toBe(0)
    const alturaTexto = malo(JSON.stringify({ ruta: `${RUTA_GALERIA}?q=x`, y: '90' }))
    expect(alturaGuardada(alturaTexto, `${RUTA_GALERIA}?q=x`)).toBe(0)
  })

  it('con el almacenamiento bloqueado no rompe', () => {
    expect(() => guardarGaleria(roto, `${RUTA_GALERIA}?q=x`, 1)).not.toThrow()
    expect(destinoGaleria(roto)).toBe(SIN_FILTROS)
    expect(alturaGuardada(roto, `${RUTA_GALERIA}?q=x`)).toBeNull()
  })
})

describe('"Obras" del menú lateral', () => {
  it('sin listado guardado lleva a la galería sin parámetros (aplica lo recordado)', () => {
    expect(destinoMenuObras(almacen())).toBe(RUTA_GALERIA)
    expect(destinoMenuObras(roto)).toBe(RUTA_GALERIA)
  })

  it('regresa al último listado con búsqueda, acervo, orden y páginas', () => {
    const a = almacen()
    guardarGaleria(a, `${RUTA_GALERIA}?estado=ocultas&q=Frida&acervo=MAM&orden=titulo&pag=2`, 300)
    expect(destinoMenuObras(a)).toBe(
      `${RUTA_GALERIA}?estado=ocultas&q=Frida&acervo=MAM&orden=titulo&pag=2`,
    )
  })

  it('desde "Por aprobar" o "Por publicar" muestra todas con la misma búsqueda', () => {
    for (const cola of ['en-revision', 'por-publicar']) {
      const a = almacen()
      guardarGaleria(a, `${RUTA_GALERIA}?estado=${cola}&q=Frida&acervo=MAM`, 0)
      expect(destinoMenuObras(a)).toBe(`${RUTA_GALERIA}?estado=todas&q=Frida&acervo=MAM`)
    }
  })
})
