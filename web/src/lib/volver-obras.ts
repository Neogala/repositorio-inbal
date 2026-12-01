// INBAL-321: el botón "Volver a Obras" de la ficha regresa al último listado de /obras
// que el visitante vio en esta pestaña, con su búsqueda, filtros, orden y página, y a la
// misma altura de la página. La ficha es estática (ISR) y no puede leer de dónde viene
// sin volverse dinámica, así que el listado se recuerda en sessionStorage desde el
// navegador. Sin listado previo (entrada directa o desde un enlace externo) el botón
// lleva a /obras.
//
// Se usa solo en el navegador, pero recibe el almacén como argumento para probarlo.

import { escribirFiltros, leerFiltros, type FiltrosObras } from './filtros-obras'

export const RUTA_OBRAS = '/obras'
export const CLAVE_LISTADO = 'inbal:obras:listado'
export const CLAVE_REGRESO = 'inbal:obras:regreso'

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// sessionStorage puede fallar (modo privado, almacenamiento bloqueado): nunca rompe la
// página, a lo más el botón lleva a /obras.
function intentar<T>(fn: () => T, siFalla: T): T {
  try {
    return fn()
  } catch {
    return siFalla
  }
}

// URL canónica del listado para unos filtros.
export function rutaListado(filtros: FiltrosObras): string {
  const qs = escribirFiltros(filtros).toString()
  return qs ? `${RUTA_OBRAS}?${qs}` : RUTA_OBRAS
}

// Lo guardado se vuelve a leer como filtros: solo puede salir una URL de /obras válida,
// aunque alguien haya escrito otra cosa en el almacén.
function normalizar(ruta: unknown): string | null {
  if (typeof ruta !== 'string' || !ruta.startsWith(RUTA_OBRAS)) return null
  const url = new URL(ruta, 'http://local')
  if (url.pathname !== RUTA_OBRAS) return null
  return rutaListado(leerFiltros(url.searchParams))
}

type Guardado = { ruta: string; y: number }

function leer(almacen: Almacen): Guardado | null {
  return intentar(() => {
    const valor = JSON.parse(almacen.getItem(CLAVE_LISTADO) ?? 'null') as Partial<Guardado> | null
    const ruta = normalizar(valor?.ruta)
    if (!ruta) return null
    const y = typeof valor?.y === 'number' && valor.y > 0 ? Math.round(valor.y) : 0
    return { ruta, y }
  }, null)
}

export function guardarListado(almacen: Almacen, ruta: string, y: number) {
  intentar(() => almacen.setItem(CLAVE_LISTADO, JSON.stringify({ ruta, y })), undefined)
}

// A dónde lleva el botón de la ficha.
export function destinoVolver(almacen: Almacen): string {
  return leer(almacen)?.ruta ?? RUTA_OBRAS
}

// El botón avisa que el listado que se abre viene de "Volver a Obras".
export function marcarRegreso(almacen: Almacen) {
  intentar(() => almacen.setItem(CLAVE_REGRESO, '1'), undefined)
}

// Al montar el listado: si se llegó con el botón, la altura a la que hay que regresar
// (0 si el listado no es el guardado). null si no se llegó con el botón. El aviso se
// consume una sola vez.
export function tomarRegreso(almacen: Almacen, ruta: string): number | null {
  return intentar(() => {
    if (almacen.getItem(CLAVE_REGRESO) !== '1') return null
    almacen.removeItem(CLAVE_REGRESO)
    const guardado = leer(almacen)
    return guardado && guardado.ruta === ruta ? guardado.y : 0
  }, null)
}
