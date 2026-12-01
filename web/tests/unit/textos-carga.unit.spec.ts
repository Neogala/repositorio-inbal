import { describe, expect, it } from 'vitest'

import { cuantas, textoConfirmacion, textoErrores } from '@/lib/importar/textos-carga'

describe('textos de la carga por Excel', () => {
  it('usa singular solo con 1', () => {
    expect(cuantas(1, 'obra', 'obras')).toBe('1 obra')
    expect(cuantas(0, 'obra', 'obras')).toBe('0 obras')
    expect(cuantas(1250, 'fila', 'filas')).toBe('1,250 filas')
  })

  it('arma la confirmación en singular y plural', () => {
    expect(textoConfirmacion(1, 0)).toBe(
      'Se creará 1 obra oculta y se actualizarán 0 con los cambios de la vista previa.',
    )
    expect(textoConfirmacion(3, 1)).toBe(
      'Se crearán 3 obras ocultas y se actualizará 1 con los cambios de la vista previa.',
    )
  })

  it('avisa de las filas con error en singular y plural', () => {
    expect(textoErrores(1)).toBe('1 fila con error no se carga.')
    expect(textoErrores(3)).toBe('3 filas con error no se cargan.')
  })
})
