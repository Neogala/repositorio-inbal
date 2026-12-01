import type { Where } from 'payload'

// INBAL-336: el público solo ve la imagen de una obra con derechos validados. "Por
// confirmar" (o sin dato) se trata igual que "Restringida": la ficha sale sin imagen y el
// archivo queda privado, también por su URL directa.
export const DERECHOS_CON_IMAGEN = ['libre', 'autorizada'] as const

export function muestraImagen(derechos: string | null | undefined): boolean {
  return (DERECHOS_CON_IMAGEN as readonly string[]).includes(derechos ?? '')
}

// Las mismas reglas como condiciones de búsqueda de Payload.
export const conDerechosDeImagen: Where = { derechos: { in: [...DERECHOS_CON_IMAGEN] } }

export const sinDerechosDeImagen: Where = {
  or: [{ derechos: { not_in: [...DERECHOS_CON_IMAGEN] } }, { derechos: { exists: false } }],
}
