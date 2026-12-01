// Clave de cada acervo (INBAL-325): la misma de Obras.museo y de Users.acervo. Es lo que une
// un acervo con sus obras y con las personas que trabajan en él.
//
// Se guarda en Acervos.claveObras. Los 18 acervos definitivos (INBAL-319) ya tenían clave en
// src/lib/museos.ts y la usan obras, usuarios e imágenes, pero la mayoría no la tiene escrita
// en Acervos: para ellos se toma por la dirección web (slug), sin tocar su contenido.
import { MUSEOS } from './museos'

export const CLAVE_POR_SLUG: Readonly<Record<string, string>> = {
  mam: 'MAM',
  munal: 'MUNAL',
  'carrillo-gil': 'MACG',
  tamayo: 'MTAC',
  munae: 'MUNAE',
  'san-carlos': 'MNSC',
  'bellas-artes': 'MPBA',
  'gerencia-bellas-artes': 'GPBA',
  'mural-diego-rivera': 'MMDR',
  'casa-estudio': 'MCEDRFK',
  'capilla-alfonsina': 'CAPILLA',
  'ex-teresa': 'EXTERESA',
  saps: 'SAPS',
  'laboratorio-arte-alameda': 'LAA',
  'la-esmeralda': 'ENPEG',
  'ciudad-juarez': 'MACJ',
  iago: 'IAGO',
  cencropam: 'CENCROPAM',
}

// INBAL-357: claves que se muestran juntas en la página de un acervo. La Gerencia del
// Palacio de Bellas Artes no tiene página propia y sus obras van con las del Museo.
const CLAVES_AGRUPADAS: Readonly<Record<string, readonly string[]>> = {
  MPBA: ['MPBA', 'GPBA'],
}

// Claves de obras que reúne el acervo de esa clave (la suya y las agrupadas con ella).
export const clavesDeObras = (clave: string | null | undefined): string[] =>
  clave ? [...(CLAVES_AGRUPADAS[clave] ?? [clave])] : []

export type AcervoConClave = {
  nombre?: string | null
  slug?: string | null
  claveObras?: string | null
}

export type OpcionAcervo = { value: string; label: string }

export function claveDeAcervo(a: AcervoConClave | null | undefined): string | null {
  if (!a) return null
  return a.claveObras?.trim() || (a.slug ? CLAVE_POR_SLUG[a.slug] : undefined) || null
}

// Slugs de los acervos definitivos que tienen esa clave sin tenerla escrita.
export const slugsDeClave = (clave: string): string[] =>
  Object.entries(CLAVE_POR_SLUG)
    .filter(([, c]) => c === clave)
    .map(([slug]) => slug)

// Opciones del selector de acervo de Usuarios: una por clave, en el orden en que llegan los
// acervos y con su nombre de hoy. La clave que la persona ya tiene asignada se conserva
// aunque su acervo ya no esté en la colección, para no perderla al editarla.
export function opcionesDeAcervos(
  acervos: AcervoConClave[],
  asignada?: string | null,
  todos = '*',
): OpcionAcervo[] {
  const opciones: OpcionAcervo[] = []
  const vistas = new Set<string>()
  for (const a of acervos) {
    const clave = claveDeAcervo(a)
    if (!clave || vistas.has(clave)) continue
    vistas.add(clave)
    opciones.push({ value: clave, label: a.nombre?.trim() || clave })
  }
  if (asignada && asignada !== todos && !vistas.has(asignada)) {
    opciones.push({ value: asignada, label: `${asignada} (ya no está en Acervos)` })
  }
  return opciones
}

// Respaldo si el catálogo no se pudo leer: los 18 definitivos con su nombre de la lista.
export const ACERVOS_DE_RESPALDO: AcervoConClave[] = MUSEOS.map((m) => ({
  nombre: m.label,
  claveObras: m.value,
}))

// Clave para un acervo nuevo que se guarda sin ella: letras y números de sus siglas (o de su
// nombre), sin acentos, en mayúsculas; si ya existe, con un número al final.
export function claveNueva(base: string | null | undefined, tomadas: Iterable<string>): string {
  const limpia =
    String(base ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 20) || 'ACERVO'
  const usadas = new Set(tomadas)
  if (!usadas.has(limpia)) return limpia
  let n = 2
  while (usadas.has(`${limpia}${n}`)) n++
  return `${limpia}${n}`
}
