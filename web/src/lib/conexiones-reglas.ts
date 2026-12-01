// INBAL-333: reglas de Conexiones del acervo, tal como las fija el prototipo
// (conexiones/README.md). Puro, sin Payload: lo usan el servidor, que arma las relaciones de
// cada obra, y el navegador, que dibuja el mapa y la lista.
//
// - Igualdad de autor, técnica, disciplina y acervo ignorando acentos, mayúsculas y
//   puntuación. No se fusionan identidades por nombres parecidos.
// - No se conectan valores desconocidos ("Autor sin identificar", "Sin especificar"...).
// - Se omite la técnica cuando solo repite la disciplina ("Pintura" / "Pintura").
// - Décadas solo de años enteros registrados; una fecha ausente no se inventa.
// - La distancia en el mapa no representa semejanza ni influencia artística.
import { escribirFiltros } from './filtros-obras'

export type TipoAtributo = 'autor' | 'tecnica' | 'disciplina' | 'decada' | 'acervo'
export type TipoNodo = 'obra' | TipoAtributo

export const TIPOS_ATRIBUTO: readonly TipoAtributo[] = [
  'autor',
  'tecnica',
  'disciplina',
  'decada',
  'acervo',
]

// Nombre, plural y color de cada tipo: los del prototipo (vista.js / vista.css).
export const TIPOS: Record<TipoNodo, { etiqueta: string; plural: string; color: string }> = {
  obra: { etiqueta: 'Obra', plural: 'Obras', color: '#1e5b4f' },
  autor: { etiqueta: 'Artista', plural: 'Artistas', color: '#b5543c' },
  tecnica: { etiqueta: 'Técnica', plural: 'Técnicas', color: '#c8962e' },
  disciplina: { etiqueta: 'Disciplina', plural: 'Disciplinas', color: '#5b6fa6' },
  acervo: { etiqueta: 'Acervo', plural: 'Acervos', color: '#7a4e7e' },
  decada: { etiqueta: 'Década', plural: 'Décadas', color: '#4f8f84' },
}

// Qué quiere decir cada relación. Se muestra junto a cada grupo de la lista.
export const EXPLICACIONES: Record<TipoAtributo, string> = {
  autor: 'Obras registradas con el mismo nombre de artista.',
  tecnica: 'Obras realizadas con la misma técnica registrada.',
  disciplina: 'Obras de la misma disciplina.',
  decada: 'Obras fechadas en la misma década, según su año registrado.',
  acervo: 'Obras que resguarda el mismo museo o acervo.',
}

export const esTipoAtributo = (v: unknown): v is TipoAtributo =>
  typeof v === 'string' && (TIPOS_ATRIBUTO as readonly string[]).includes(v)

// Clave de comparación: sin acentos, en minúsculas, sin puntuación y con espacios simples.
// "Óleo/tela" y "oleo tela" son el mismo valor; "Orozco, José Clemente" y "José Clemente
// Orozco" no (no se reordenan nombres).
export function claveDeValor(texto: unknown): string {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// Valores que no identifican nada: no se usan para conectar obras.
const DESCONOCIDO =
  /sin identificar|no identificad|por identificar|sin especificar|desconocid|anonim|sin dato|sin autor|sin tecnica/

export function esDesconocido(texto: unknown): boolean {
  const c = claveDeValor(texto)
  return !c || DESCONOCIDO.test(c)
}

// Década de una obra: solo si su año es un entero registrado y, cuando hay año final, cae en
// la misma década (una obra de 1920-1945 no tiene una sola década y no se conecta por ella).
export function decadaDe(anioInicio: unknown, anioFin?: unknown): number | null {
  if (typeof anioInicio !== 'number' || !Number.isInteger(anioInicio)) return null
  const inicio = Math.floor(anioInicio / 10) * 10
  if (anioFin != null) {
    if (typeof anioFin !== 'number' || !Number.isInteger(anioFin)) return null
    if (Math.floor(anioFin / 10) * 10 !== inicio) return null
  }
  return inicio
}

export const etiquetaDecada = (d: number) => `${d}–${d + 9}`

// Lo que se necesita de una obra para sacar sus relaciones.
export type DatosRelacion = {
  autor?: string | null
  tecnica?: string | null
  disciplina?: string | null
  museo?: string | null
  anioInicio?: number | null
  anioFin?: number | null
}

// Una relación de la obra: su tipo y el valor con que se busca a las demás obras.
// valor es el texto registrado (autor, técnica, disciplina), la clave del acervo o el año
// inicial de la década.
export type Relacion = { tipo: TipoAtributo; valor: string }

export function relacionesDe(o: DatosRelacion): Relacion[] {
  const r: Relacion[] = []
  for (const tipo of ['autor', 'tecnica', 'disciplina'] as const) {
    const v = o[tipo]?.trim()
    if (!v || esDesconocido(v)) continue
    if (tipo === 'tecnica' && claveDeValor(v) === claveDeValor(o.disciplina)) continue
    r.push({ tipo, valor: v })
  }
  const d = decadaDe(o.anioInicio, o.anioFin)
  if (d != null) r.push({ tipo: 'decada', valor: String(d) })
  const museo = o.museo?.trim()
  if (museo) r.push({ tipo: 'acervo', valor: museo })
  return r
}

// Identificador de nodo en el mapa y en el recorrido: obra:13157, autor:frida kahlo.
export const idObra = (clave: string) => `obra:${clave}`
export const idAtributo = (tipo: TipoAtributo, valor: string) =>
  `${tipo}:${tipo === 'acervo' || tipo === 'decada' ? valor : claveDeValor(valor)}`

// Valores registrados (con su número de obras) que cuentan como el mismo valor.
export function variantesDe<T extends { valor: string; total: number }>(
  opciones: T[],
  valor: string,
): T[] {
  const c = claveDeValor(valor)
  if (!c) return []
  return opciones.filter((o) => claveDeValor(o.valor) === c)
}

// Liga al listado de Obras con el filtro de la relación. La década usa el rango de años de
// /obras, que también incluye obras con periodos que la cruzan: puede mostrar algunas más.
export function enlaceObras(tipo: TipoAtributo, valores: string[]): string | null {
  if (!valores.length) return null
  const p =
    tipo === 'autor'
      ? escribirFiltros({ artistas: valores })
      : tipo === 'tecnica'
        ? escribirFiltros({ tecnicas: valores })
        : tipo === 'disciplina'
          ? escribirFiltros({ disciplinas: valores })
          : tipo === 'acervo'
            ? escribirFiltros({ museos: valores })
            : escribirFiltros({ desde: Number(valores[0]), hasta: Number(valores[0]) + 9 })
  return `/obras?${p.toString()}`
}

// Centro pedido en la URL: ?obra=13157 o ?relacion=autor&valor=Frida Kahlo.
export type PedidoCentro =
  { tipo: 'obra'; clave: string } | { tipo: 'atributo'; relacion: TipoAtributo; valor: string }

export function leerPedido(
  p: URLSearchParams | Record<string, string | string[] | undefined>,
): PedidoCentro | null {
  const uno = (k: string) => {
    const v = p instanceof URLSearchParams ? p.get(k) : p[k]
    return (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 200) || ''
  }
  const obra = uno('obra')
  if (obra) return { tipo: 'obra', clave: obra }
  const relacion = uno('relacion')
  const valor = uno('valor')
  if (esTipoAtributo(relacion) && valor) return { tipo: 'atributo', relacion, valor }
  return null
}

export function escribirPedido(c: PedidoCentro): string {
  const p = new URLSearchParams(
    c.tipo === 'obra' ? { obra: c.clave } : { relacion: c.relacion, valor: c.valor },
  )
  return p.toString()
}

export const plural = (n: number, una: string, varias: string) =>
  `${n.toLocaleString('es-MX')} ${n === 1 ? una : varias}`
