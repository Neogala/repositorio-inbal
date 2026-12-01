'use client'

// Avisos de error del panel en español aunque la respuesta no venga de Payload. Vercel
// corta los cuerpos de más de unos 4.5 MB con un 413 en texto ("Payload Too Large") y un
// tiempo agotado llega como página HTML; el formulario de Payload muestra entonces ese
// texto en inglés. Aquí esas respuestas se convierten en { errors } con un mensaje claro,
// y un PDF de más de 4 MB se detiene antes de subirlo (el servidor lo vuelve a revisar).
import { useEffect, type ReactNode } from 'react'

import { LIMITE_DOCUMENTO_MB, MENSAJE_PDF_GRANDE } from '@/lib/limites'
import {
  SIN_CONEXION,
  mensajePorEstado,
  traducirMensaje,
  traducirRespuesta,
} from '@/lib/mensajes-error'

const json = (cuerpo: unknown, status: number) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })

const aviso = (message: string, status: number) => json({ errors: [{ message }] }, status)

function rutaApi(entrada: RequestInfo | URL): string | null {
  try {
    const url = new URL(
      typeof entrada === 'string' || entrada instanceof URL ? entrada : entrada.url,
      window.location.href,
    )
    return url.origin === window.location.origin && url.pathname.startsWith('/api/')
      ? url.pathname
      : null
  } catch {
    return null
  }
}

function archivoDe(cuerpo: BodyInit | null | undefined): File | null {
  if (!(cuerpo instanceof FormData)) return null
  const archivo = cuerpo.get('file')
  return archivo instanceof File ? archivo : null
}

export function conMensajes(fetchOriginal: typeof fetch): typeof fetch {
  return async (entrada, init) => {
    const ruta = rutaApi(entrada)
    if (!ruta) return fetchOriginal(entrada, init)

    const archivo = archivoDe(init?.body)
    if (
      ruta.startsWith('/api/documentos') &&
      archivo &&
      archivo.size > LIMITE_DOCUMENTO_MB * 1024 * 1024
    )
      return aviso(MENSAJE_PDF_GRANDE, 400)

    let respuesta: Response
    try {
      respuesta = await fetchOriginal(entrada, init)
    } catch (error) {
      // Una cancelación no es un error que haya que explicar.
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new Error(SIN_CONEXION)
    }
    if (respuesta.ok) return respuesta

    const tipo = respuesta.headers.get('content-type') ?? ''
    if (!tipo.includes('application/json')) {
      const coleccion = ruta.split('/')[2]
      const mensaje =
        respuesta.status === 413 && coleccion === 'documentos'
          ? MENSAJE_PDF_GRANDE
          : mensajePorEstado(respuesta.status)
      return aviso(mensaje, respuesta.status)
    }
    // Lo que no pasó por el afterError del servidor (por ejemplo, rutas propias o
    // { message: 'Route not found' }).
    const cuerpo = await respuesta
      .clone()
      .json()
      .catch(() => null)
    const coleccion = ruta.split('/')[2]
    if (Array.isArray(cuerpo?.errors))
      return json(traducirRespuesta(cuerpo, respuesta.status, coleccion), respuesta.status)
    if (typeof cuerpo?.message === 'string')
      return json(
        { ...cuerpo, message: traducirMensaje(cuerpo.message, respuesta.status, coleccion) },
        respuesta.status,
      )
    return respuesta
  }
}

export function MensajesPanel({ children }: { children: ReactNode }) {
  useEffect(() => {
    const original = window.fetch
    window.fetch = conMensajes(original.bind(window))
    return () => {
      window.fetch = original
    }
  }, [])
  return children
}
