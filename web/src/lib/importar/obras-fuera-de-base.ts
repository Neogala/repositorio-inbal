// INBAL-18: obras del sistema que no vienen en la base final y sobre las que el INBAL ya
// decidió. El importador nunca borra ni oculta las obras que no vienen en el archivo; esta
// lista sirve para que el reporte de "no vienen" las separe de las que aún esperan decisión
// y nadie las quite a mano en una limpieza posterior.
//
// La clave es el No. SIGROPAM (o la clave pública de las obras de Pago en Especie).

export type DecisionFueraDeBase = {
  decision: 'conservar' | 'ocultar'
  motivo: string
}

export const OBRAS_FUERA_DE_BASE: Readonly<Record<string, DecisionFueraDeBase>> = {
  '35710': {
    decision: 'conservar',
    motivo:
      'La coronación de la Virgen (MUNAE): el INBAL la conserva publicada aunque no viene en la base final.',
  },
  '38623': {
    decision: 'conservar',
    motivo:
      'Álbum con 2 grabados (CENCROPAM): el INBAL la conserva publicada aunque no viene en la base final.',
  },
  '14361': {
    decision: 'ocultar',
    motivo:
      'Sirena tocando la guitarra (MUNAL): queda oculta, su ficha no coincide con el registro de SIGROPAM.',
  },
}

const ETIQUETAS: Record<DecisionFueraDeBase['decision'], string> = {
  conservar: 'Se conserva por decisión del INBAL',
  ocultar: 'Oculta por decisión del INBAL',
}

export function decisionFueraDeBase(clave: string): DecisionFueraDeBase | null {
  return OBRAS_FUERA_DE_BASE[clave.trim()] ?? null
}

export function etiquetaDecision(clave: string): string {
  const d = decisionFueraDeBase(clave)
  return d ? ETIQUETAS[d.decision] : 'Sin decisión'
}

/** Separa las obras que no vienen en el archivo: primero las que esperan decisión. */
export function separarFueraDeBase<T>(
  ausentes: T[],
  clave: (obra: T) => string,
): { sinDecision: T[]; conDecision: T[] } {
  const sinDecision: T[] = []
  const conDecision: T[] = []
  for (const obra of ausentes)
    (decisionFueraDeBase(clave(obra)) ? conDecision : sinDecision).push(obra)
  return { sinDecision, conDecision }
}
