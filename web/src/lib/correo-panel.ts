// Correo que manda el panel (INBAL-90): por ahora, el de recuperar contraseña. Sale por
// Resend con la misma clave y remitente que el formulario de contacto (INBAL-309). Sin
// RESEND_API_KEY o sin CONTACTO_REMITENTE no hay adaptador y Payload solo lo escribe en la
// consola del servidor: el administrador sigue restableciendo contraseñas desde el panel.
import { escaparHtml, plantillaCorreo } from './plantilla-correo'

export type Remitente = { direccion: string; nombre: string }

const NOMBRE_POR_OMISION = 'Colección INBAL'

/**
 * Lee el remitente de CONTACTO_REMITENTE, escrito como `Nombre <correo@dominio>` o solo
 * `correo@dominio`. Devuelve null si no hay un correo válido.
 */
export function leerRemitente(valor: string | undefined | null): Remitente | null {
  const texto = (valor ?? '').trim()
  if (!texto) return null
  const conNombre = texto.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+\.[^<>\s]+)\s*>$/)
  if (conNombre) {
    return {
      direccion: conNombre[2],
      nombre: conNombre[1].replace(/^"|"$/g, '').trim() || NOMBRE_POR_OMISION,
    }
  }
  return /^[^<>\s]+@[^<>\s]+\.[^<>\s]+$/.test(texto)
    ? { direccion: texto, nombre: NOMBRE_POR_OMISION }
    : null
}

/** Clave y remitente si los dos están configurados; si falta alguno, null. */
export function configuracionCorreo(env: Record<string, string | undefined>) {
  const apiKey = env.RESEND_API_KEY?.trim()
  const remitente = leerRemitente(env.CONTACTO_REMITENTE)
  return apiKey && remitente ? { apiKey, remitente } : null
}

export const ASUNTO_RECUPERAR = 'Restablece tu contraseña del panel de la Colección INBAL'

/** Correo de recuperar contraseña con la liga a la pantalla de Payload para elegir otra. */
export function correoRecuperar(sitio: string, token: string, nombre?: string | null): string {
  const liga = `${sitio.replace(/\/$/, '')}/admin/reset/${encodeURIComponent(token)}`
  const saludo = nombre?.trim() ? `Hola, ${escaparHtml(nombre.trim())}:` : 'Hola:'
  return plantillaCorreo({
    avance: 'Elige una contraseña nueva para el panel. La liga vence en una hora.',
    titulo: 'Restablece tu contraseña',
    parrafos: [
      saludo,
      'Recibimos una solicitud para restablecer la contraseña de tu cuenta en el panel de la Colección digital del INBAL.',
    ],
    boton: { texto: 'Elegir una contraseña nueva', url: liga },
    nota:
      'La liga vence en una hora. Si no la pediste, ignora este correo: tu contraseña no cambia.' +
      `<br><br>Si el botón no abre, copia esta dirección en tu navegador:<br>${escaparHtml(liga)}`,
    pie: 'Panel de la Colección digital. Correo automático: no respondas a este mensaje.',
  })
}
