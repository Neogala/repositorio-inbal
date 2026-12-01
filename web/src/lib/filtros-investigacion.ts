// Búsqueda avanzada de Investigación y su traducción desde y hacia la URL.
// Se usa en el servidor (para consultar y exportar) y en el navegador (para escribir
// la URL), así que no debe importar nada de Payload.

export type FormInvestigacion = {
  q: string
  autor: string
  tecnica: string
  museo: string
  disciplina: string
  periodo: string
  min: string
  max: string
  sigropam: string
  op: 'AND' | 'OR'
}

export const FORM_VACIO: FormInvestigacion = {
  q: '',
  autor: '',
  tecnica: '',
  museo: '',
  disciplina: '',
  periodo: '',
  min: '',
  max: '',
  sigropam: '',
  op: 'AND',
}

// INBAL-324: un rango de años invertido (2000 a 1900) no es una búsqueda sin
// coincidencias sino un error del visitante; se avisa junto a los campos en lugar de
// consultar. El mismo año en ambos extremos es válido y un solo extremo es un rango
// abierto (desde o hasta).
export const ERROR_RANGO_ANIOS = 'El año inicial no puede ser mayor que el año final.'

export function rangoInvertido(f: Pick<FormInvestigacion, 'min' | 'max'>): boolean {
  const min = Number.parseInt(f.min, 10)
  const max = Number.parseInt(f.max, 10)
  return !Number.isNaN(min) && !Number.isNaN(max) && min > max
}

export type RegistroInvestigacion = {
  // Vacío en las obras de Pago en Especie sin No. SIGROPAM (INBAL-330).
  sigropam: string
  // Clave de la ficha (/obras/<clave>): el No. SIGROPAM o, si no tiene, el PE-XXXXX.
  clave: string
  titulo: string
  autor: string
  anio: number | null
  fechaTexto: string
  periodo: string
  disciplina: string
  tecnica: string
  museo: string
  museoNombre: string
  ubicacion: string
}

export type Columna =
  'titulo' | 'autor' | 'anio' | 'tecnica' | 'disciplina' | 'museo' | 'ubicacion' | 'sigropam'

export const COLUMNAS: [Columna, string][] = [
  ['titulo', 'Título'],
  ['autor', 'Autor'],
  ['anio', 'Año'],
  ['tecnica', 'Técnica'],
  ['disciplina', 'Disciplina'],
  ['museo', 'Acervo'],
  ['ubicacion', 'Ubicación'],
  ['sigropam', 'No. SIGROPAM'],
]

export type OrdenInvestigacion = { k: Columna; dir: 1 | -1 }

export type EstadoInvestigacion = {
  // null mientras no se ha buscado nada; la tabla no se muestra.
  form: FormInvestigacion | null
  orden: OrdenInvestigacion
  pagina: number
  letra: string | null
}

export const POR_PAGINA_INVESTIGACION = 50

export const AZ = [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ', '?']
export const SIN_AUTOR = 'Autor sin identificar'

type Params = Record<string, string | string[] | undefined> | URLSearchParams

function uno(params: Params, key: string): string {
  const v = params instanceof URLSearchParams ? params.get(key) : params[key]
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
}

export function leerInvestigacion(params: Params): EstadoInvestigacion {
  const form = { ...FORM_VACIO }
  let hay = uno(params, 'todas') === '1'
  for (const k of Object.keys(FORM_VACIO) as (keyof FormInvestigacion)[]) {
    if (k === 'op') continue
    // "cen" es el nombre anterior del campo No. SIGROPAM: las ligas viejas siguen sirviendo.
    const v = uno(params, k) || (k === 'sigropam' ? uno(params, 'cen') : '')
    if (v) {
      form[k] = v
      hay = true
    }
  }
  form.op = uno(params, 'op') === 'OR' ? 'OR' : 'AND'

  const k = uno(params, 'orden') as Columna
  const letra = uno(params, 'letra')
  return {
    form: hay ? form : null,
    orden: {
      k: COLUMNAS.some(([c]) => c === k) ? k : 'titulo',
      dir: uno(params, 'dir') === 'desc' ? -1 : 1,
    },
    pagina: Math.max(1, Number.parseInt(uno(params, 'pagina'), 10) || 1),
    letra: AZ.includes(letra) ? letra : null,
  }
}

export function escribirInvestigacion(e: EstadoInvestigacion): URLSearchParams {
  const p = new URLSearchParams()
  if (e.form) {
    let alguno = false
    for (const [k, v] of Object.entries(e.form)) {
      if (k === 'op' || !v) continue
      p.set(k, v)
      alguno = true
    }
    if (e.form.op === 'OR') p.set('op', 'OR')
    // Buscar sin llenar nada muestra todo el catálogo.
    if (!alguno) p.set('todas', '1')
  }
  if (e.orden.k !== 'titulo') p.set('orden', e.orden.k)
  if (e.orden.dir === -1) p.set('dir', 'desc')
  if (e.pagina > 1) p.set('pagina', String(e.pagina))
  if (e.letra) p.set('letra', e.letra)
  return p
}

// Partes del nombre para el índice de autores (INBAL-329). El catálogo registra
// "Apellido(s), Nombre(s)": lo que va antes de la primera coma es el apellido completo,
// compuesto o no ("Alfaro Siqueiros, David"). Un nombre sin coma es un seudónimo, un
// nombre colectivo o un registro sin normalizar: se ordena por la denominación completa,
// tal como está escrita. Nunca se adivina el apellido por la última palabra.
export function partesAutor(a: string): { apellido: string; nombre: string } | null {
  const limpio = a.trim()
  if (!limpio || limpio === SIN_AUTOR) return null
  const coma = limpio.indexOf(',')
  if (coma <= 0) return { apellido: limpio, nombre: '' }
  return { apellido: limpio.slice(0, coma).trim(), nombre: limpio.slice(coma + 1).trim() }
}

// Apellido (o denominación completa) con el que se agrupa y ordena el autor.
export function apellido(a: string): string | null {
  return partesAutor(a)?.apellido ?? null
}

// Orden alfabético en español: sin distinguir acentos ni mayúsculas, con la Ñ después de
// la N. La comparación es por apellido y, si coincide, por nombre.
const COTEJO = new Intl.Collator('es', { sensitivity: 'base' })

export function compararAutores(x: string, y: string): number {
  const a = partesAutor(x)
  const b = partesAutor(y)
  if (!a || !b) return a ? -1 : b ? 1 : 0
  return (
    COTEJO.compare(a.apellido, b.apellido) ||
    COTEJO.compare(a.nombre, b.nombre) ||
    x.localeCompare(y, 'es')
  )
}

// Autor para las citas APA y Chicago. El catálogo ya trae "Apellido, Nombre" y se usa tal
// cual. Un nombre sin coma ("Frida Kahlo Calderón") se deja como está escrito: no se puede
// saber cuáles palabras son apellidos, y adivinar cambia la identidad del artista.
export function autorCita(a: string): string | null {
  const limpio = a.trim()
  return limpio && limpio !== SIN_AUTOR ? limpio : null
}

// Citas APA y Chicago con el enlace permanente de la obra.
export function citasDe(o: RegistroInvestigacion, base: string) {
  // Sin año (S/F) va "s.f.", nunca 0.
  const y = o.anio || 's.f.'
  const url = `${base}/obras/${o.clave}`
  const autor = autorCita(o.autor)
  const tecnica = o.tecnica ? ` [${o.tecnica}]` : ''
  const lugar = `${o.museoNombre}, Ciudad de México. Colección Digital INBAL. ${url}`
  // Sin autor identificado, APA y Chicago abren con el título.
  return {
    apa: autor
      ? `${autor} (${y}). ${o.titulo}${tecnica}. ${lugar}`
      : `${o.titulo}${tecnica} (${y}). ${lugar}`,
    // "s.f" sin punto: el separador pone el suyo.
    chicago: [autor, o.titulo, o.anio || 's.f', o.tecnica, lugar].filter(Boolean).join('. '),
  }
}

// Letra del índice: la inicial del apellido (o de la denominación), sin acento; la Ñ es
// letra propia y lo que no empieza con letra va a "?".
export function letraDe(autor: string): string {
  const ap = apellido(autor)
  if (!ap) return '?'
  const inicial = ap.charAt(0).toUpperCase()
  const l = inicial === 'Ñ' ? 'Ñ' : inicial.normalize('NFD').charAt(0)
  return AZ.includes(l) ? l : '?'
}

// Una celda que empieza con =, +, -, @, tabulador o retorno Excel la toma como
// fórmula (inyección de fórmulas). La exportación a Excel la guarda como texto.
export const pareceFormula = (s: string) => /^[=+\-@\t\r]/.test(s)

// Lo que va en la columna No. SIGROPAM: el número o, en una obra sin él, su No. de Pago en
// Especie con la aclaración (INBAL-330).
export const sigropamVisible = (r: Pick<RegistroInvestigacion, 'sigropam' | 'clave'>) =>
  r.sigropam || (r.clave ? `${r.clave} (Pago en Especie)` : '')
