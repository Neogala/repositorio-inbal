// Filtros de /obras y su traducción desde y hacia la URL.
// Se usa en el servidor (para consultar) y en el navegador (para actualizar la URL),
// así que no debe importar nada de Payload.

// INBAL-339: con búsqueda, el orden por omisión es Relevancia (coincidencia en autor o
// título primero); sin búsqueda no aplica y es Artista.
export const ORDENES = {
  relevancia: 'Relevancia',
  artista: 'Artista (A–Z)',
  'anio-asc': 'Año ↑',
  'anio-desc': 'Año ↓',
  recientes: 'Añadidas recientemente',
} as const

export type Orden = keyof typeof ORDENES

export const ordenPorOmision = (q: string): Orden => (q ? 'relevancia' : 'artista')

// Órdenes que se ofrecen: Relevancia solo mientras hay búsqueda.
export const ordenesDisponibles = (q: string) =>
  (Object.entries(ORDENES) as [Orden, string][]).filter(([o]) => o !== 'relevancia' || q)

export type FiltrosObras = {
  q: string
  periodos: string[]
  disciplinas: string[]
  museos: string[]
  artistas: string[]
  tecnicas: string[]
  desde: number | null
  hasta: number | null
  conImagen: boolean
  orden: Orden
  pagina: number
}

type Params = Record<string, string | string[] | undefined> | URLSearchParams

// Nombre del parámetro en la URL para cada filtro de lista.
const LISTAS = {
  periodos: 'periodo',
  disciplinas: 'disciplina',
  museos: 'museo',
  artistas: 'artista',
  tecnicas: 'tecnica',
} as const

function todos(params: Params, key: string): string[] {
  if (params instanceof URLSearchParams) return params.getAll(key).filter(Boolean)
  const v = params[key]
  if (Array.isArray(v)) return v.filter(Boolean)
  return v ? [v] : []
}

function uno(params: Params, key: string): string | undefined {
  return todos(params, key)[0]
}

function entero(v: string | undefined): number | null {
  if (!v) return null
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? n : null
}

// Tope de página: más allá la consulta ni siquiera se intenta (INBAL-342).
export const PAGINA_MAX = 100_000

export function leerFiltros(params: Params): FiltrosObras {
  const orden = uno(params, 'orden')
  const q = (uno(params, 'q') ?? '').trim().slice(0, 120)
  let desde = entero(uno(params, 'desde'))
  let hasta = entero(uno(params, 'hasta'))
  // INBAL-341: un rango al revés se lee al derecho en vez de dejar la lista vacía.
  if (desde != null && hasta != null && desde > hasta) [desde, hasta] = [hasta, desde]
  return {
    q,
    periodos: todos(params, LISTAS.periodos),
    disciplinas: todos(params, LISTAS.disciplinas),
    museos: todos(params, LISTAS.museos),
    artistas: todos(params, LISTAS.artistas),
    tecnicas: todos(params, LISTAS.tecnicas),
    desde,
    hasta,
    conImagen: uno(params, 'imagen') === '1',
    // hasOwn y no "in": ?orden=toString no debe pasar como un orden válido.
    orden:
      orden && Object.hasOwn(ORDENES, orden) && (orden !== 'relevancia' || q)
        ? (orden as Orden)
        : ordenPorOmision(q),
    pagina: Math.min(PAGINA_MAX, Math.max(1, entero(uno(params, 'pagina')) ?? 1)),
  }
}

// INBAL-342: la página a la que hay que redirigir, o null si la pedida ya es la correcta.
// Una página que no es número (?pagina=abc) va a la primera; una que pasa del final, a la
// última. `cruda` es el parámetro tal como llegó.
export function paginaCorregida(
  cruda: string | string[] | undefined,
  totalPaginas: number,
): number | null {
  const valor = Array.isArray(cruda) ? cruda[0] : cruda
  if (valor == null) return null
  const n = /^\d+$/.test(valor) ? Number(valor) : 0
  const destino = Math.min(Math.max(1, n), Math.max(1, totalPaginas))
  // La página 1 no se escribe en la URL: ?pagina=1 también se limpia.
  return destino === 1 || String(destino) !== valor ? destino : null
}

// INBAL-341: lee los dos campos del rango de años. Vacío es "sin límite"; un rango al revés
// se intercambia y se avisa, para que no se pierda ninguno de los dos años.
export type RangoLeido =
  { desde: number | null; hasta: number | null; intercambiado: boolean } | { error: string }

export function leerRangoAnios(
  desdeTexto: string,
  hastaTexto: string,
  maximo = new Date().getFullYear(),
): RangoLeido {
  const anio = (t: string) => {
    const s = t.trim()
    if (!s) return null
    return /^\d{1,4}$/.test(s) && Number(s) >= 1 && Number(s) <= maximo ? Number(s) : undefined
  }
  const desde = anio(desdeTexto)
  const hasta = anio(hastaTexto)
  if (desde === undefined || hasta === undefined)
    return { error: `Escribe un año entre 1 y ${maximo}.` }
  if (desde != null && hasta != null && desde > hasta)
    return { desde: hasta, hasta: desde, intercambiado: true }
  return { desde, hasta, intercambiado: false }
}

export function escribirFiltros(f: Partial<FiltrosObras>): URLSearchParams {
  const p = new URLSearchParams()
  if (f.q) p.set('q', f.q)
  for (const [campo, key] of Object.entries(LISTAS)) {
    for (const v of (f[campo as keyof typeof LISTAS] as string[] | undefined) ?? [])
      p.append(key, v)
  }
  if (f.desde != null) p.set('desde', String(f.desde))
  if (f.hasta != null) p.set('hasta', String(f.hasta))
  if (f.conImagen) p.set('imagen', '1')
  // El orden por omisión no se escribe; Relevancia sin búsqueda tampoco (no aplica).
  if (f.orden && f.orden !== ordenPorOmision(f.q ?? '') && (f.orden !== 'relevancia' || f.q)) {
    p.set('orden', f.orden)
  }
  if (f.pagina && f.pagina > 1) p.set('pagina', String(f.pagina))
  return p
}

export function hayFiltros(f: FiltrosObras): boolean {
  return Boolean(
    f.q ||
    f.periodos.length ||
    f.disciplinas.length ||
    f.museos.length ||
    f.artistas.length ||
    f.tecnicas.length ||
    f.desde != null ||
    f.hasta != null ||
    f.conImagen,
  )
}

// Orden al empezar o borrar una búsqueda (INBAL-339). Al empezar se recuerda el que había y
// se pasa a Relevancia; al borrarla se regresa al recordado. Si se llegó ya buscando (desde el
// encabezado) no hay recordado: se queda el elegido, o Artista si era Relevancia.
export function ordenAlBuscar(
  actual: Pick<FiltrosObras, 'q' | 'orden'>,
  q: string,
  previo: Orden | null,
): { orden: Orden; previo: Orden | null } {
  if (!actual.q && q) return { orden: 'relevancia', previo: actual.orden }
  if (actual.q && !q) {
    const orden = previo ?? actual.orden
    return { orden: orden === 'relevancia' ? 'artista' : orden, previo: null }
  }
  return { orden: actual.orden, previo }
}
