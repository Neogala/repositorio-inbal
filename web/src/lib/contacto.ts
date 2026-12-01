// INBAL-309: formulario de contacto con curadurías (Investigación). Aquí solo hay funciones
// puras: validar lo que manda el visitante, decidir si parece un envío automatizado y armar el
// correo para el acervo. El endpoint (endpoints/contacto.ts) guarda la consulta y la envía.
import { escaparHtml, plantillaCorreo, textoConSaltos } from './plantilla-correo'

export const LIMITES_CONTACTO = {
  nombre: 120,
  correo: 160,
  obra: 160,
  mensaje: 4000,
  mensajeMinimo: 10,
} as const

/** Segundos mínimos entre que se abre el formulario y se envía: una persona tarda más. */
export const SEGUNDOS_MINIMOS = 3
/** Consultas por hora desde una misma conexión. */
export const CONSULTAS_POR_HORA = 5

export type CampoContacto = 'nombre' | 'correo' | 'acervo' | 'obra' | 'mensaje' | 'privacidad'

export type DatosContacto = {
  nombre: string
  correo: string
  acervo: string
  obra: string
  mensaje: string
}

export type ResultadoValidacion =
  | { ok: true; datos: DatosContacto }
  | { ok: false; errores: Partial<Record<CampoContacto, string>> }

const CORREO = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i

// Quita caracteres de control (salvo saltos de línea en el mensaje) y espacios de los extremos.
const limpiar = (v: unknown, multilinea = false): string => {
  if (typeof v !== 'string') return ''
  const sinControl = multilinea
    ? v.replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : v.replace(/[\u0000-\u001F\u007F]/g, ' ')
  return sinControl.trim()
}

export function validarContacto(
  entrada: Record<string, unknown>,
  acervosValidos: string[],
): ResultadoValidacion {
  const datos: DatosContacto = {
    nombre: limpiar(entrada.nombre).replace(/\s+/g, ' '),
    correo: limpiar(entrada.correo).toLowerCase(),
    acervo: limpiar(entrada.acervo),
    obra: limpiar(entrada.obra).replace(/\s+/g, ' '),
    mensaje: limpiar(entrada.mensaje, true),
  }
  const errores: Partial<Record<CampoContacto, string>> = {}
  if (!datos.nombre) errores.nombre = 'Escribe tu nombre.'
  else if (datos.nombre.length > LIMITES_CONTACTO.nombre)
    errores.nombre = `Usa como máximo ${LIMITES_CONTACTO.nombre} caracteres.`

  if (!datos.correo) errores.correo = 'Escribe tu correo electrónico.'
  else if (datos.correo.length > LIMITES_CONTACTO.correo || !CORREO.test(datos.correo))
    errores.correo = 'Revisa tu correo; debe ser como nombre@dominio.mx.'

  if (!datos.acervo) errores.acervo = 'Elige el acervo al que va tu consulta.'
  else if (!acervosValidos.includes(datos.acervo)) errores.acervo = 'Elige un acervo de la lista.'

  if (datos.obra.length > LIMITES_CONTACTO.obra)
    errores.obra = `Usa como máximo ${LIMITES_CONTACTO.obra} caracteres.`

  if (!datos.mensaje) errores.mensaje = 'Escribe tu consulta.'
  else if (datos.mensaje.length < LIMITES_CONTACTO.mensajeMinimo)
    errores.mensaje = 'Cuéntanos un poco más sobre tu consulta.'
  else if (datos.mensaje.length > LIMITES_CONTACTO.mensaje)
    errores.mensaje = `Usa como máximo ${LIMITES_CONTACTO.mensaje} caracteres.`

  if (entrada.privacidad !== true)
    errores.privacidad = 'Para enviar tu consulta acepta el aviso de privacidad.'

  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, datos }
}

/**
 * Señales de un envío automatizado: el campo trampa (oculto para las personas) trae texto o
 * el formulario se envió demasiado rápido o con una hora imposible. A quien lo parezca se le
 * responde como si se hubiera enviado, sin guardar nada, para no darle pistas.
 */
export function pareceAutomatico(
  entrada: Record<string, unknown>,
  ahora: number = Date.now(),
): boolean {
  if (typeof entrada.sitio === 'string' && entrada.sitio.trim() !== '') return true
  const abierto = Number(entrada.abierto)
  if (!Number.isFinite(abierto)) return true
  const segundos = (ahora - abierto) / 1000
  return segundos < SEGUNDOS_MINIMOS || segundos > 60 * 60 * 24
}

// Texto plano para los clientes que no muestran HTML y HTML con la identidad del INBAL.
export type Correo = { asunto: string; texto: string; html?: string }

export function armarCorreo(
  datos: DatosContacto,
  acervoNombre: string,
  sitio: string,
  id: number | string,
): Correo {
  const obra = datos.obra ? `Obra o No. SIGROPAM: ${datos.obra}\n` : ''
  return {
    asunto: `Consulta de investigación: ${acervoNombre}`,
    texto:
      `Nueva consulta desde la Colección INBAL (Investigación).\n\n` +
      `Nombre: ${datos.nombre}\n` +
      `Correo: ${datos.correo}\n` +
      `Acervo: ${acervoNombre}\n` +
      obra +
      `\nMensaje:\n${datos.mensaje}\n\n` +
      `Responde a este correo para contestarle directamente.\n` +
      `Consulta ${id} en el panel: ${sitio}/admin/collections/consultas/${id}\n`,
    html: plantillaCorreo({
      avance: `${datos.nombre} escribió sobre ${acervoNombre}.`,
      titulo: 'Nueva consulta de investigación',
      parrafos: [
        `Llegó una consulta desde la sección Investigación de la Colección digital para <b>${escaparHtml(acervoNombre)}</b>.`,
      ],
      datos: [
        ['Nombre', escaparHtml(datos.nombre)],
        ['Correo', escaparHtml(datos.correo)],
        ['Acervo', escaparHtml(acervoNombre)],
        ...(datos.obra
          ? ([['Obra o No. SIGROPAM', escaparHtml(datos.obra)]] as [string, string][])
          : []),
        ['Mensaje', textoConSaltos(datos.mensaje)],
      ],
      boton: {
        texto: 'Ver la consulta en el panel',
        url: `${sitio}/admin/collections/consultas/${id}`,
      },
      nota: 'Responde a este correo para contestarle directamente a quien escribió.',
      pie: 'Colección digital · Investigación. Correo enviado desde el formulario de contacto del sitio.',
    }),
  }
}

export type EnvioCorreo = {
  apiKey: string
  remitente: string
  destino: string
  responderA: string
  correo: Correo
}

/** Envía por la API de Resend. Devuelve null si se aceptó o el motivo del fallo. */
export async function enviarConResend(
  { apiKey, remitente, destino, responderA, correo }: EnvioCorreo,
  pedir: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const r = await pedir('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: remitente,
        to: destino
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
        reply_to: responderA,
        subject: correo.asunto,
        text: correo.texto,
        ...(correo.html ? { html: correo.html } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (r.ok) return null
    return `Resend respondió ${r.status}: ${(await r.text()).slice(0, 200)}`
  } catch (e) {
    return `No se pudo conectar con Resend: ${e instanceof Error ? e.message : String(e)}`
  }
}
