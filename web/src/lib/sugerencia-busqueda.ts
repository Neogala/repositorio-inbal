// "¿Quisiste decir…?" del buscador de obras (INBAL-338). Cuando una búsqueda no da nada, cada
// palabra que no está en el vocabulario del catálogo (artistas, técnicas, acervos…) se cambia
// por la más parecida a una o dos letras de distancia; entre varias, la de más obras. Así
// "orosco" sugiere "Orozco".
//
// Se hace aquí y no con pg_trgm: el vocabulario son las facetas que /obras ya tiene en caché
// (unos 5 mil artistas), no hace falta extensión ni índice nuevo y solo corre cuando la
// búsqueda quedó vacía.
import { normalizar } from './normalizar'

export type Vocabulario = Map<string, { forma: string; peso: number }>

// Palabras de 3 letras o menos ("de", "la", "el") no se corrigen: cualquier cambio es otra
// palabra válida.
const MINIMO = 4

const partir = (texto: string) => texto.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

// Vocabulario a partir de valores con su número de obras. La forma que se muestra es la del
// catálogo, con acentos y mayúsculas ("Orozco").
export function armarVocabulario(valores: { valor: string; total: number }[]): Vocabulario {
  const v: Vocabulario = new Map()
  for (const { valor, total } of valores) {
    for (const forma of partir(valor)) {
      const clave = normalizar(forma)
      if (clave.length < MINIMO) continue
      const previa = v.get(clave)
      if (previa) previa.peso += total
      else v.set(clave, { forma, peso: total })
    }
  }
  return v
}

// Distancia de edición con transposición de letras vecinas ("orzoco" -> "orozco" es 1). Corta
// en cuanto pasa del máximo: casi todas las palabras del vocabulario quedan fuera rápido.
export function distancia(a: string, b: string, maximo: number): number {
  if (Math.abs(a.length - b.length) > maximo) return maximo + 1
  let antes2: number[] = []
  let antes = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const fila = [i]
    let menor = i
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1
      let d = Math.min(antes[j] + 1, fila[j - 1] + 1, antes[j - 1] + costo)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, antes2[j - 2] + 1)
      }
      fila.push(d)
      menor = Math.min(menor, d)
    }
    if (menor > maximo) return maximo + 1
    antes2 = antes
    antes = fila
  }
  return antes[b.length]
}

// Una letra de error en palabras cortas, dos en las de 8 o más.
const tolerancia = (palabra: string) => (palabra.length >= 8 ? 2 : 1)

function corregir(palabra: string, vocabulario: Vocabulario): string | null {
  const maximo = tolerancia(palabra)
  let mejor: { forma: string; peso: number; d: number } | null = null
  for (const [clave, { forma, peso }] of vocabulario) {
    const d = distancia(palabra, clave, maximo)
    if (d > maximo) continue
    if (!mejor || d < mejor.d || (d === mejor.d && peso > mejor.peso)) mejor = { forma, peso, d }
  }
  return mejor?.forma ?? null
}

// La búsqueda corregida, o null si no hay nada que corregir.
export function sugerirBusqueda(q: string, vocabulario: Vocabulario): string | null {
  let cambio = false
  const palabras = q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((original) => {
      const palabra = normalizar(original)
      if (palabra.length < MINIMO || /\d/.test(palabra) || vocabulario.has(palabra)) return original
      const correcta = corregir(palabra, vocabulario)
      if (!correcta) return original
      cambio = true
      return correcta
    })
  return cambio ? palabras.join(' ') : null
}
