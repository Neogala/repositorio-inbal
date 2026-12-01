import { createHash, timingSafeEqual } from 'crypto'
import type { Endpoint } from 'payload'

import { revalidarSitio } from '../hooks/revalidar'

// Compara en tiempo constante: con === el tiempo de respuesta delata cuántos
// caracteres del token acertó quien prueba. Los resúmenes SHA-256 miden lo mismo
// aunque los textos no, así que tampoco se filtra el largo del token.
export function tokenValido(recibido: string | null, esperado: string | undefined): boolean {
  if (!esperado || !recibido) return false
  const resumen = (v: string) => createHash('sha256').update(v).digest()
  return timingSafeEqual(resumen(recibido), resumen(`Bearer ${esperado}`))
}

// POST /api/revalidar: regenera el sitio. Lo usan los importadores al terminar (con
// el token REVALIDAR_TOKEN) y cualquier usuario con sesión en el panel.
export const revalidar: Endpoint = {
  path: '/revalidar',
  method: 'post',
  handler: async (req) => {
    const conToken = tokenValido(req.headers.get('authorization'), process.env.REVALIDAR_TOKEN)
    if (!req.user && !conToken)
      return Response.json({ error: 'No tienes permiso para hacer esto.' }, { status: 401 })
    await revalidarSitio()
    return Response.json({ ok: true })
  },
}
