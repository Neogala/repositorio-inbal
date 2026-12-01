// Copia de recuperación de una obra en edición, guardada en el navegador: sobrevive a un
// cierre, a un corte de internet o a que termine la sesión. No toca la base ni pasa por
// revisión; es de quien la escribe, en ese navegador.
const PREFIJO = 'inbal:copia:'
const VIGENCIA_MS = 7 * 24 * 60 * 60 * 1000

// Calculados o solo del servidor: restaurarlos no aporta y pisaría lo guardado.
const SIN_COPIA = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'busqueda',
  'editadoPor',
  'revision',
  'revisionMotivo',
  'propuesta',
])

export type Copia = { fecha: number; campos: Record<string, unknown> }

export const claveCopia = (usuario: number | string, obra?: number | string) =>
  `${PREFIJO}${usuario}:${obra ?? 'nueva'}`

export function camposCambiados(actual: Record<string, unknown>, base: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(actual).filter(
      ([campo, valor]) =>
        !SIN_COPIA.has(campo) &&
        JSON.stringify(valor ?? null) !== JSON.stringify(base[campo] ?? null),
    ),
  )
}

// El navegador puede negar el acceso: sin copia, el panel sigue funcionando igual.
export function leerCopia(clave: string, ahora = Date.now()): Copia | null {
  try {
    const copia = JSON.parse(localStorage.getItem(clave) ?? 'null') as Copia | null
    if (!copia?.campos || !Object.keys(copia.campos).length) return null
    if (ahora - copia.fecha <= VIGENCIA_MS) return copia
    localStorage.removeItem(clave)
  } catch {}
  return null
}

export function guardarCopia(clave: string, campos: Record<string, unknown>) {
  try {
    localStorage.setItem(clave, JSON.stringify({ fecha: Date.now(), campos }))
  } catch {}
}

export function borrarCopia(clave: string) {
  try {
    localStorage.removeItem(clave)
  } catch {}
}

const SALIDA = 'inbal:salida'

// Cerrar sesión borra las copias: pueden traer campos internos y el equipo puede ser
// compartido. Se marca al pedirlo y se borra ya en el login: con la obra abierta, el formulario
// la volvería a escribir. Una sesión que expira no pasa por aquí y conserva su copia.
export function marcarSalida() {
  try {
    sessionStorage.setItem(SALIDA, '1')
  } catch {}
}

export function borrarCopiasAlSalir() {
  try {
    if (!sessionStorage.getItem(SALIDA)) return
    sessionStorage.removeItem(SALIDA)
    Object.keys(localStorage)
      .filter((clave) => clave.startsWith(PREFIJO))
      .forEach((clave) => localStorage.removeItem(clave))
  } catch {}
}
