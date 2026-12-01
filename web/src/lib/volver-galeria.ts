// INBAL-321 (panel): la galería de Obras guarda en la dirección su búsqueda, filtros, orden
// y cuántas páginas lleva cargadas, y en sessionStorage la última dirección con la altura de
// la página. Así, al abrir una obra en su página completa y regresar con Atrás o con
// "← Obras", la galería vuelve tal como estaba. Sin listado previo en esta pestaña, "← Obras"
// lleva a la galería sin filtros.
//
// Es la misma idea que lib/volver-obras.ts del sitio público, con los filtros del panel.
// Se usa solo en el navegador, pero recibe el almacén como argumento para probarlo.
import {
  ESTADOS_GALERIA,
  ORDENES_GALERIA,
  type EstadoGaleria,
  type OrdenGaleria,
} from './filtros-galeria'

export const RUTA_GALERIA = '/admin/collections/obras'
export const CLAVE_GALERIA = 'inbal:panel:obras:listado'

// Tope de páginas que se vuelven a cargar de una vez al regresar (24 obras cada una).
export const MAX_PAGINAS = 20

export type ListadoGaleria = {
  q: string
  acervo: string
  estado: EstadoGaleria
  orden: OrdenGaleria
  // Id del autor del catálogo (INBAL-327); el nombre se vuelve a leer del catálogo.
  autor: number | null
  paginas: number
}

export const LISTADO_INICIAL: ListadoGaleria = {
  q: '',
  acervo: '',
  estado: 'todas',
  orden: 'autor',
  autor: null,
  paginas: 1,
}

// Nombres propios: Payload usa page, limit, sort, search y where en su lista.
const PARAMETROS = ['estado', 'q', 'acervo', 'autor', 'orden', 'pag'] as const

// La dirección trae un listado: manda sobre los filtros recordados en este navegador.
export const hayListadoEnUrl = (p: URLSearchParams): boolean => PARAMETROS.some((k) => p.has(k))

// Lo desconocido o fuera de rango vuelve al valor inicial.
export function leerListado(p: URLSearchParams): ListadoGaleria {
  const estado = ESTADOS_GALERIA.find((e) => e.valor === p.get('estado'))?.valor
  const orden = ORDENES_GALERIA.find((o) => o.valor === p.get('orden'))?.valor
  const pag = Number(p.get('pag'))
  const autor = Number(p.get('autor'))
  return {
    q: (p.get('q') ?? '').slice(0, 200),
    acervo: (p.get('acervo') ?? '').slice(0, 40),
    estado: estado ?? LISTADO_INICIAL.estado,
    orden: orden ?? LISTADO_INICIAL.orden,
    autor: Number.isSafeInteger(autor) && autor > 0 ? autor : null,
    paginas: Number.isInteger(pag) && pag > 1 ? Math.min(pag, MAX_PAGINAS) : 1,
  }
}

// El estado siempre va (aunque sea "todas"): una dirección con listado no depende de lo que
// este navegador recuerde. Lo demás, solo si no es el valor inicial.
export function escribirListado(l: ListadoGaleria): URLSearchParams {
  const p = new URLSearchParams({ estado: l.estado })
  if (l.q.trim()) p.set('q', l.q)
  if (l.acervo) p.set('acervo', l.acervo)
  if (l.autor) p.set('autor', String(l.autor))
  if (l.orden !== LISTADO_INICIAL.orden) p.set('orden', l.orden)
  if (l.paginas > 1) p.set('pag', String(Math.min(l.paginas, MAX_PAGINAS)))
  return p
}

export const rutaGaleria = (l: ListadoGaleria): string =>
  `${RUTA_GALERIA}?${escribirListado(l).toString()}`

// Lo guardado se vuelve a leer como listado: solo puede salir una dirección de la galería,
// aunque alguien haya escrito otra cosa en el almacén.
export function normalizarRuta(ruta: unknown): string | null {
  if (typeof ruta !== 'string' || !ruta.startsWith(RUTA_GALERIA)) return null
  const url = new URL(ruta, 'http://local')
  if (url.pathname !== RUTA_GALERIA || !hayListadoEnUrl(url.searchParams)) return null
  return rutaGaleria(leerListado(url.searchParams))
}

type Almacen = Pick<Storage, 'getItem' | 'setItem'>
type Guardado = { ruta: string; y: number }

// sessionStorage puede fallar (modo privado, almacenamiento bloqueado): nunca rompe el
// panel, a lo más "← Obras" lleva a la galería sin filtros.
function intentar<T>(fn: () => T, siFalla: T): T {
  try {
    return fn()
  } catch {
    return siFalla
  }
}

function leer(almacen: Almacen): Guardado | null {
  return intentar(() => {
    const valor = JSON.parse(almacen.getItem(CLAVE_GALERIA) ?? 'null') as Partial<Guardado> | null
    const ruta = normalizarRuta(valor?.ruta)
    if (!ruta) return null
    const y = typeof valor?.y === 'number' && valor.y > 0 ? Math.round(valor.y) : 0
    return { ruta, y }
  }, null)
}

export function guardarGaleria(almacen: Almacen, ruta: string, y: number) {
  const r = normalizarRuta(ruta)
  if (!r) return
  intentar(() => almacen.setItem(CLAVE_GALERIA, JSON.stringify({ ruta: r, y })), undefined)
}

// A dónde lleva "← Obras" desde la página completa de una obra. Sin listado guardado, a la
// galería sin filtros (ni los recordados en este navegador).
export const destinoGaleria = (almacen: Almacen): string =>
  leer(almacen)?.ruta ?? rutaGaleria(LISTADO_INICIAL)

// Al montar la galería: si su dirección es la que se guardó al salir (Atrás, "← Obras" o
// recargar), la altura a la que hay que regresar; si no, null.
export function alturaGuardada(almacen: Almacen, ruta: string): number | null {
  const guardado = leer(almacen)
  return guardado && guardado.ruta === normalizarRuta(ruta) ? guardado.y : null
}

// El enlace "Obras" del menú lateral también regresa a la última galería de esta pestaña.
// Las colas "Por aprobar" y "Por publicar" tienen su propia entrada en el menú: desde ellas,
// "Obras" conserva búsqueda, acervo y orden pero muestra todas. Sin listado guardado lleva a
// la galería sin parámetros, que aplica los filtros recordados en este navegador.
export function destinoMenuObras(almacen: Almacen): string {
  const guardado = leer(almacen)
  if (!guardado) return RUTA_GALERIA
  const l = leerListado(new URL(guardado.ruta, 'http://local').searchParams)
  if (l.estado !== 'en-revision' && l.estado !== 'por-publicar') return guardado.ruta
  return rutaGaleria({ ...l, estado: 'todas' })
}
