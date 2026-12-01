import { describe, expect, it } from 'vitest'

import { cambiaArchivo } from '@/hooks/alcance-media'

describe('cambiaArchivo (INBAL-291)', () => {
  const original = { filename: 'a.png', _objectKey: 'k1', prefix: 'inbal-finales', alt: 'A' }

  it('una subida normal siempre cambia el archivo', () => {
    expect(cambiaArchivo({ alt: 'A' }, original, true)).toBe(true)
  })

  it('una subida directa trae otro nombre, otra clave u otra carpeta', () => {
    expect(cambiaArchivo({ filename: 'b.png' }, original, false)).toBe(true)
    expect(cambiaArchivo({ _objectKey: 'k2' }, original, false)).toBe(true)
    expect(cambiaArchivo({ prefix: 'otra' }, original, false)).toBe(true)
  })

  it('cambiar solo el texto o mandar el mismo archivo no cuenta', () => {
    expect(cambiaArchivo({ alt: 'B' }, original, false)).toBe(false)
    expect(cambiaArchivo({ ...original, alt: 'B' }, original, false)).toBe(false)
    expect(cambiaArchivo({ prefix: null }, { filename: 'a.png' }, false)).toBe(false)
    expect(cambiaArchivo(undefined, original, false)).toBe(false)
  })
})
