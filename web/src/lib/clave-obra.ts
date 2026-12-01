// Identificador público de una obra (INBAL-330). Casi todas tienen No. SIGROPAM; las de Pago
// en Especie pueden no tenerlo ("No se cuenta con No. SIGROPAM") y entonces las identifica su
// No. de Pago en Especie. La clave es el No. SIGROPAM o, si no hay, el PE-XXXXX: la usan la
// URL de la ficha (/obras/13061 o /obras/PE-00125), los enlaces, el nombre de la imagen y la
// llave con que la carga de Excel reconoce la obra. El significado de `sigropam` no cambia.
import { FORMATO_PAGO_ESPECIE, normalizarPagoEspecie } from './pago-especie'

type ConClave = {
  sigropam?: string | null
  pagoEspecie?: string | null
  sinSigropam?: boolean | null
}

export const ETIQUETA_SIN_SIGROPAM = 'No se cuenta con No. SIGROPAM'

// Lo que se guarda en `clavePublica`. Una obra marcada sin SIGROPAM usa su No. de Pago en
// Especie aunque quede un SIGROPAM viejo en los datos (el hook lo vacía al guardar).
export function claveDeObra(o: ConClave): string | null {
  const sigropam = String(o.sigropam ?? '').trim()
  if (sigropam && !o.sinSigropam) return sigropam
  return normalizarPagoEspecie(o.pagoEspecie)
}

// Lo que acepta la ruta /obras/[clave]: solo dígitos (SIGROPAM) o PE- y cinco dígitos.
// "pe-00125" se acepta y se lleva a mayúsculas.
const CLAVE = /^(\d{1,20}|PE-\d{5})$/

export function normalizarClave(valor: unknown): string | null {
  const t = decodeURIComponentSeguro(String(valor ?? ''))
    .trim()
    .toUpperCase()
  return CLAVE.test(t) ? t : null
}

function decodeURIComponentSeguro(s: string) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export const esPagoEspecie = (clave: string | null | undefined) =>
  FORMATO_PAGO_ESPECIE.test(String(clave ?? ''))

// Nombre de archivo de imagen de una obra: <ACERVO>_<No. SIGROPAM> (MAM_10494.jpg) y, para las
// de Pago en Especie sin SIGROPAM, <ACERVO>_PE-00125.jpg o solo PE-00125.jpg. El -1 final es
// el que agrega el panel si el nombre ya existe.
const ARCHIVO_DE_OBRA = /^(?:[a-z]+_)?(\d+|PE-\d{5})(?:-\d+)?\.[a-z0-9]+$/i
const ARCHIVO_SIGROPAM = /^[a-z]+_\d+(?:-\d+)?\.[a-z0-9]+$/i

export function claveDeArchivo(nombre: string | null | undefined): string | null {
  const n = String(nombre ?? '')
  const m = n.match(ARCHIVO_DE_OBRA)
  if (!m) return null
  const clave = m[1].toUpperCase()
  // Un número sin acervo delante ("10494.jpg") no se asocia: así era antes y evita que una
  // foto cualquiera numerada caiga en una obra.
  if (!esPagoEspecie(clave) && !ARCHIVO_SIGROPAM.test(n)) return null
  return clave
}

// Cómo se nombra el identificador en la ficha, las citas y los listados.
export function identificadorDe(o: ConClave & { clavePublica?: string | null }): {
  etiqueta: string
  valor: string
} {
  const sigropam = String(o.sigropam ?? '').trim()
  if (sigropam && !o.sinSigropam) return { etiqueta: 'No. SIGROPAM', valor: sigropam }
  const pe = normalizarPagoEspecie(o.pagoEspecie) ?? o.clavePublica ?? ''
  return { etiqueta: 'No. de Pago en Especie', valor: pe }
}
