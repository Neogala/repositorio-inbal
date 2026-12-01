// Obras relacionadas de la ficha (INBAL-343). Aquí solo la lógica pura: qué criterios
// aplican a una obra y cómo se mezclan los grupos; la consulta vive en obras.ts.
import { normalizar } from '@/lib/normalizar'

// En orden de prioridad. El SIGROPAM no trae "serie": lo más cercano es el fondo o
// colección dentro del acervo. El acervo solo rellena si lo demás no alcanza.
export const CRITERIOS = ['autor', 'fondo', 'tecnica', 'periodo', 'museo'] as const
export type Criterio = (typeof CRITERIOS)[number]

export const TOTAL_RELACIONADAS = 10

// Primera vuelta: cuántas toma cada criterio, para que el mismo autor encabece sin
// llenar todo el carrusel. Lo que falte se completa en una segunda vuelta, en el mismo orden.
const TOPE: Record<Criterio, number> = { autor: 6, fondo: 4, tecnica: 4, periodo: 4, museo: 4 }

// "Sin autor", "Anónimo", "Sin fondo"… no relacionan nada: serían obras al azar.
const SIN_VALOR = /^(sin |s\/|n\/a$|anonimo|autor no identificado|no identificado|desconocido)/

export function valorRelacionable(v: string | null | undefined): string | null {
  const t = v?.trim()
  if (!t) return null
  return SIN_VALOR.test(normalizar(t)) ? null : t
}

export type ObraRelacionable = {
  id: number
  titulo?: string | null
  autor?: string | null
  imagen?: number | { id: number } | null
}

export function idImagen(o: Pick<ObraRelacionable, 'imagen'>): number | null {
  const i = o.imagen
  if (i == null) return null
  return typeof i === 'object' ? i.id : i
}

// Dos tarjetas iguales a la vista: la misma imagen o el mismo título del mismo autor
// (tirajes de un grabado, copias de la misma foto).
function claves(o: ObraRelacionable): string[] {
  const c = [`t:${normalizar(o.titulo ?? '')}|${normalizar(o.autor ?? '')}`]
  const img = idImagen(o)
  if (img != null) c.push(`i:${img}`)
  return c
}

// Junta los grupos por prioridad sin repetir la obra actual ni duplicados visuales.
export function combinarRelacionadas<T extends ObraRelacionable>(
  actual: ObraRelacionable,
  grupos: Partial<Record<Criterio, T[]>>,
  total = TOTAL_RELACIONADAS,
): T[] {
  const vistos = new Set<string>(claves(actual))
  const ids = new Set<number>([actual.id])
  const elegidas: T[] = []
  const pendientes = Object.fromEntries(
    CRITERIOS.map((c) => [c, [...(grupos[c] ?? [])]]),
  ) as Record<Criterio, T[]>

  const tomar = (c: Criterio, tope: number) => {
    let n = 0
    const lista = pendientes[c]
    while (lista.length && n < tope && elegidas.length < total) {
      const o = lista.shift()!
      if (ids.has(o.id)) continue
      const k = claves(o)
      if (k.some((x) => vistos.has(x))) continue
      ids.add(o.id)
      k.forEach((x) => vistos.add(x))
      elegidas.push(o)
      n++
    }
  }

  for (const c of CRITERIOS) tomar(c, TOPE[c])
  for (const c of CRITERIOS) tomar(c, total)
  return elegidas
}
