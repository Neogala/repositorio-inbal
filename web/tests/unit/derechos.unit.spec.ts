import { describe, expect, it } from 'vitest'

import { muestraImagen } from '@/lib/derechos'

// INBAL-336: solo los derechos validados muestran imagen al público.
describe('muestraImagen', () => {
  it('libre y autorizada muestran la imagen', () => {
    expect(muestraImagen('libre')).toBe(true)
    expect(muestraImagen('autorizada')).toBe(true)
  })

  it('restringida, por confirmar o sin dato no la muestran', () => {
    expect(muestraImagen('restringida')).toBe(false)
    expect(muestraImagen('por-confirmar')).toBe(false)
    expect(muestraImagen(null)).toBe(false)
    expect(muestraImagen(undefined)).toBe(false)
  })
})
