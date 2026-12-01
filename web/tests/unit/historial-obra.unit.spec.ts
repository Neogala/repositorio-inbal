import { describe, expect, it } from 'vitest'

import { armarHistorial } from '@/endpoints/historial-obra'

const nombres = new Map([
  [1, 'Vania'],
  [2, 'Fernando'],
])

// De la más nueva a la más antigua, como las entrega el endpoint.
const version = (id: number, publicada: boolean, editadoPor: unknown = 1) => ({
  id,
  updatedAt: `2026-11-0${id}T12:00:00.000Z`,
  version: { publicada, editadoPor },
})

describe('armarHistorial', () => {
  it('distingue crear, editar, publicar y ocultar', () => {
    const cambios = armarHistorial(
      [version(4, false), version(3, true), version(2, false), version(1, false)],
      nombres,
      false,
    )
    expect(cambios.map((c) => c.accion)).toEqual(['Ocultó', 'Publicó', 'Editó', 'Creó'])
  })

  it('registra quién envió, aprobó o rechazó, con el motivo del rechazo', () => {
    const conRevision = (id: number, revision: string, publicada = false, motivo?: string) => ({
      ...version(id, publicada),
      version: { publicada, editadoPor: 1, revision, revisionMotivo: motivo },
    })
    const cambios = armarHistorial(
      [
        conRevision(5, 'aprobada', true),
        conRevision(4, 'enviada'),
        conRevision(3, 'rechazada', false, 'Falta la técnica'),
        conRevision(2, 'enviada'),
        version(1, false),
      ],
      nombres,
      false,
    )
    expect(cambios.map((c) => c.accion)).toEqual([
      'Aprobó',
      'Envió a revisión',
      'Rechazó',
      'Envió a revisión',
      'Creó',
    ])
    expect(cambios[2].motivo).toBe('Falta la técnica')
    expect(cambios[0].motivo).toBeUndefined()
  })

  it('registra cuándo se mandó a la papelera y cuándo se restauró, aunque la oculte', () => {
    const enPapelera = (id: number) => ({
      ...version(id, false),
      version: { publicada: false, editadoPor: 1, deletedAt: '2026-11-03T12:00:00.000Z' },
    })
    const cambios = armarHistorial(
      [version(4, false), enPapelera(3), version(2, true), version(1, false)],
      nombres,
      false,
    )
    expect(cambios.map((c) => c.accion)).toEqual([
      'Restauró',
      'Envió a la papelera',
      'Publicó',
      'Creó',
    ])
  })

  it('no llama "Creó" a la más antigua si las anteriores se descartaron por el tope', () => {
    const [cambio] = armarHistorial([version(1, true)], nombres, true)
    expect(cambio.accion).toBe('Editó')
  })

  it('dice quién hizo cada cambio y conserva la fecha de la versión', () => {
    const cambios = armarHistorial([version(2, false, 2), version(1, false, 1)], nombres, false)
    expect(cambios.map((c) => c.quien)).toEqual(['Fernando', 'Vania'])
    expect(cambios[0].fecha).toBe('2026-11-02T12:00:00.000Z')
  })

  it('acepta el autor como objeto', () => {
    const [cambio] = armarHistorial([version(1, false, { id: 2 })], nombres, false)
    expect(cambio.quien).toBe('Fernando')
  })

  it('un cambio sin usuario es de un importador, no de la última persona', () => {
    const [cambio] = armarHistorial([version(1, false, null)], nombres, false)
    expect(cambio.quien).toBeNull()
  })

  it('avisa si el usuario ya no existe', () => {
    const [cambio] = armarHistorial([version(1, false, 99)], nombres, false)
    expect(cambio.quien).toBe('Usuario eliminado')
  })
})
