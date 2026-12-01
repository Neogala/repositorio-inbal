import { draftMode } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { normalizarClave } from '@/lib/clave-obra'
import config from '@/payload.config'

// Vista previa de una obra desde el panel (botón "Vista previa"), aunque siga oculta.
// Activa el modo borrador de Next solo si hay sesión del panel; la ficha lo lee y
// entonces también muestra obras ocultas. ?salir=1 lo apaga.
// La redirección se arma aquí con la clave de la obra (nunca una URL recibida): su No. SIGROPAM
// o, si no tiene, su No. de Pago en Especie (INBAL-330). ?sigropam= es el nombre anterior.
export async function GET(request: Request) {
  const url = new URL(request.url)
  const clave = normalizarClave(url.searchParams.get('clave') ?? url.searchParams.get('sigropam'))
  const destino = clave ? `/obras/${clave}` : '/obras'
  const borrador = await draftMode()

  if (url.searchParams.get('salir')) {
    borrador.disable()
    redirect(destino)
  }

  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) redirect(`/admin/login?redirect=${encodeURIComponent(url.pathname + url.search)}`)

  borrador.enable()
  redirect(destino)
}
