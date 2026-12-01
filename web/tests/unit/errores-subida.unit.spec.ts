import { describe, expect, it } from 'vitest'

import { ayudaFallos, motivoFallo, sinAcceso } from '@/lib/errores-subida'

describe('errores de la subida masiva', () => {
  it('explica cada causa con su salida', () => {
    expect(motivoFallo()).toContain('conexión')
    expect(motivoFallo(401)).toContain('Entra de nuevo')
    expect(motivoFallo(403)).toContain('Entra de nuevo')
    expect(motivoFallo(413)).toContain('50 MB')
    expect(motivoFallo(400)).toContain('formato')
    expect(motivoFallo(500)).toContain('servidor')
    expect(motivoFallo(502)).toContain('servidor')
  })

  it('solo la falta de acceso detiene el resto de la carga', () => {
    expect(sinAcceso(401)).toBe(true)
    expect(sinAcceso(403)).toBe(true)
    expect(sinAcceso(500)).toBe(false)
    expect(sinAcceso()).toBe(false)
  })

  it('dice qué quedó guardado y cómo continuar', () => {
    expect(ayudaFallos(2, 10)).toBe(
      '8 de 10 ya quedaron guardadas. Vuelve a elegir los mismos archivos: solo se sube lo que falta.',
    )
    expect(ayudaFallos(1, 2)).toContain('1 de 2 ya quedó guardada.')
    expect(ayudaFallos(3, 3)).toContain('No se guardó ninguna.')
  })
})
