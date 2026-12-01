import { describe, expect, it } from 'vitest'

import {
  OBRAS_FUERA_DE_BASE,
  decisionFueraDeBase,
  etiquetaDecision,
  separarFueraDeBase,
} from '@/lib/importar/obras-fuera-de-base'

describe('obras fuera de la base final (INBAL-18)', () => {
  it('registra las decisiones del INBAL sobre las 3 obras que no vienen', () => {
    expect(decisionFueraDeBase('35710')?.decision).toBe('conservar')
    expect(decisionFueraDeBase('38623')?.decision).toBe('conservar')
    expect(decisionFueraDeBase('14361')?.decision).toBe('ocultar')
    expect(Object.keys(OBRAS_FUERA_DE_BASE)).toHaveLength(3)
  })

  it('una obra sin decisión no tiene entrada', () => {
    expect(decisionFueraDeBase('12345')).toBeNull()
    expect(etiquetaDecision('12345')).toBe('Sin decisión')
  })

  it('ignora espacios en la clave', () => {
    expect(etiquetaDecision(' 35710 ')).toBe('Se conserva por decisión del INBAL')
    expect(etiquetaDecision('14361')).toBe('Oculta por decisión del INBAL')
  })

  it('separa primero las que esperan decisión, sin perder ninguna', () => {
    const obras = [{ c: '35710' }, { c: '99999' }, { c: '14361' }, { c: '88888' }, { c: '38623' }]
    const { sinDecision, conDecision } = separarFueraDeBase(obras, (o) => o.c)
    expect(sinDecision.map((o) => o.c)).toEqual(['99999', '88888'])
    expect(conDecision.map((o) => o.c)).toEqual(['35710', '14361', '38623'])
  })
})
