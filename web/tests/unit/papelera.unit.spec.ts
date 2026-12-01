import { describe, expect, it } from 'vitest'

import { eventoDeObra } from '@/hooks/bitacora-obras'
import {
  DIAS_PAPELERA,
  limitePapelera,
  ocultarAlMandarAPapelera,
  vaAPapelera,
} from '@/hooks/papelera'

describe('papelera (INBAL-249)', () => {
  it('vence a los 30 días', () => {
    const ahora = Date.UTC(2026, 10, 30)
    expect(DIAS_PAPELERA).toBe(30)
    expect(limitePapelera(ahora)).toBe('2026-10-31T00:00:00.000Z')
  })

  it('distingue mandar a la papelera de lo que ya estaba ahí', () => {
    expect(vaAPapelera({ deletedAt: '2026-11-08' }, {})).toBe(true)
    expect(vaAPapelera({ deletedAt: '2026-11-08' }, { deletedAt: '2026-11-01' })).toBe(false)
    expect(vaAPapelera({ deletedAt: null }, { deletedAt: '2026-11-01' })).toBe(false)
    expect(vaAPapelera({ titulo: 'x' }, {})).toBe(false)
  })

  it('una obra que va a la papelera deja de estar publicada', () => {
    const llamar = (data: object, originalDoc: object) =>
      ocultarAlMandarAPapelera({ data, originalDoc } as never)
    expect(llamar({ deletedAt: '2026-11-08' }, { publicada: true })).toEqual({
      deletedAt: '2026-11-08',
      publicada: false,
    })
    // Restaurar no la vuelve a publicar ni toca otros guardados.
    expect(llamar({ deletedAt: null }, { deletedAt: '2026-11-01', publicada: false })).toEqual({
      deletedAt: null,
    })
    expect(llamar({ titulo: 'x' }, { publicada: true })).toEqual({ titulo: 'x' })
  })

  it('la bitácora la registra como papelera o restauración, no como ocultar', () => {
    expect(
      eventoDeObra('update', { publicada: false, deletedAt: '2026-11-08' }, { publicada: true }),
    ).toEqual({ tipo: 'nuevo', accion: 'papelera' })
    expect(
      eventoDeObra(
        'update',
        { publicada: false, deletedAt: null },
        { publicada: false, deletedAt: '2026-11-08' },
      ),
    ).toEqual({ tipo: 'nuevo', accion: 'restauro' })
  })
})
