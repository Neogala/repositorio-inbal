import { createHash } from 'crypto'
import type { Endpoint, PayloadRequest } from 'payload'

import {
  armarCorreo,
  CONSULTAS_POR_HORA,
  enviarConResend,
  pareceAutomatico,
  validarContacto,
} from '../lib/contacto'
import { esBot, MENSAJE_BOT } from '../lib/botid'

// POST /api/consultas/enviar: formulario de contacto con curadurías (INBAL-309). Es público:
// cualquiera lo usa sin sesión. La consulta SIEMPRE se guarda en el panel (Consultas) antes de
// intentar el correo, así ninguna se pierde aunque el correo falle o el acervo aún no tenga
// destino. El correo sale por Resend solo si hay RESEND_API_KEY y CONTACTO_REMITENTE.

const RECIBIDA = 'Recibimos tu consulta. El equipo del acervo te responderá a tu correo.'

/** Huella de la conexión para limitar envíos, sin guardar la IP. */
export function huellaConexion(req: Pick<PayloadRequest, 'headers'>): string {
  const ip =
    req.headers.get('x-real-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'sin-ip'
  return createHash('sha256')
    .update(`${process.env.PAYLOAD_SECRET ?? ''}:${ip}`)
    .digest('hex')
    .slice(0, 32)
}

export const enviarConsulta: Endpoint = {
  path: '/enviar',
  method: 'post',
  handler: async (req) => {
    if (await esBot()) return Response.json({ error: MENSAJE_BOT }, { status: 403 })
    const entrada =(await req.json?.().catch(() => null)) as Record<string, unknown> | null
    if (!entrada || typeof entrada !== 'object')
      return Response.json(
        { error: 'No pudimos leer tu consulta. Intenta de nuevo.' },
        { status: 400 },
      )

    const { payload } = req
    const { docs: acervos } = await payload.find({
      collection: 'acervos',
      where: { publicada: { equals: true } },
      select: { slug: true, nombre: true, correoContacto: true },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const validacion = validarContacto(entrada, acervos.map((a) => a.slug ?? '').filter(Boolean))
    if (!validacion.ok)
      return Response.json(
        { error: 'Revisa los campos marcados.', errores: validacion.errores },
        { status: 400 },
      )
    const { datos } = validacion

    // A un envío automatizado se le contesta igual que a uno real, sin guardar nada. Va después
    // de validar: a una persona que envía el formulario incompleto se le muestran sus errores.
    if (pareceAutomatico(entrada)) return Response.json({ ok: true, mensaje: RECIBIDA })

    const huella = huellaConexion(req)
    const recientes = await payload.count({
      collection: 'consultas',
      where: {
        and: [
          { huella: { equals: huella } },
          { createdAt: { greater_than: new Date(Date.now() - 60 * 60 * 1000).toISOString() } },
        ],
      },
      overrideAccess: true,
      req,
    })
    if (recientes.totalDocs >= CONSULTAS_POR_HORA)
      return Response.json(
        {
          error:
            'Ya recibimos varias consultas desde tu conexión. Espera una hora e intenta de nuevo.',
        },
        { status: 429 },
      )

    const acervo = acervos.find((a) => a.slug === datos.acervo)!
    const destino = (acervo.correoContacto ?? '').trim()
    const consulta = await payload.create({
      collection: 'consultas',
      data: {
        ...datos,
        acervoNombre: acervo.nombre,
        destino: destino || null,
        estado: 'nueva',
        huella,
      },
      overrideAccess: true,
      req,
    })

    const apiKey = process.env.RESEND_API_KEY
    const remitente = process.env.CONTACTO_REMITENTE
    let estado: 'enviada' | 'sin-envio' | 'fallo' = 'sin-envio'
    let errorEnvio: string | null = null
    if (apiKey && remitente && destino) {
      const sitio = process.env.NEXT_PUBLIC_SITE_URL ?? ''
      errorEnvio = await enviarConResend({
        apiKey,
        remitente,
        destino,
        responderA: datos.correo,
        correo: armarCorreo(datos, acervo.nombre, sitio, consulta.id),
      })
      estado = errorEnvio ? 'fallo' : 'enviada'
      if (errorEnvio)
        payload.logger.error({ consulta: consulta.id, errorEnvio }, 'Consulta sin correo')
    }
    await payload.update({
      collection: 'consultas',
      id: consulta.id,
      data: { estado, errorEnvio },
      overrideAccess: true,
      req,
    })
    // La consulta quedó guardada para el acervo aunque el correo no haya salido.
    return Response.json({ ok: true, mensaje: RECIBIDA })
  },
}
