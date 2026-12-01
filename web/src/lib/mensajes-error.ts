// Mensajes de error en español y en palabras de quien usa el sitio. Payload arma varios
// avisos en inglés sin pasar por su traducción (tipo de archivo, PDF dañado, "Something
// went wrong."), y algunos de sus textos en español suenan a sistema. Se usa en el
// servidor (afterError de payload.config.ts) y en el panel (MensajesPanel), que también
// cubre las respuestas que no llegan a Payload, como el 413 de Vercel con archivos grandes.

export const MENSAJE_POR_ESTADO: Record<number, string> = {
  400: 'No se pudo completar. Revisa los datos e inténtalo de nuevo.',
  401: 'Tu sesión terminó. Entra de nuevo al panel.',
  403: 'No tienes permiso para hacer esto.',
  404: 'No encontramos lo que buscas. Puede que se haya borrado.',
  408: 'El servidor tardó demasiado en responder. Inténtalo de nuevo.',
  409: 'Alguien más cambió esto al mismo tiempo. Recarga la página e inténtalo de nuevo.',
  413: 'El archivo pesa demasiado para subirlo. Redúcelo e inténtalo de nuevo.',
  423: 'Alguien más está editando esto en este momento. Inténtalo en unos minutos.',
  429: 'Hiciste demasiados intentos seguidos. Espera un momento e inténtalo de nuevo.',
  500: 'Algo falló de nuestro lado. Inténtalo de nuevo en unos minutos; si sigue pasando, avísanos.',
  502: 'El servidor no respondió. Inténtalo de nuevo en unos minutos.',
  503: 'El servidor no está disponible por ahora. Inténtalo de nuevo en unos minutos.',
  504: 'El servidor tardó demasiado en responder. Inténtalo de nuevo.',
}

export const SIN_CONEXION =
  'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'

export function mensajePorEstado(status: number): string {
  if (MENSAJE_POR_ESTADO[status]) return MENSAJE_POR_ESTADO[status]
  return status >= 500 ? MENSAJE_POR_ESTADO[500] : MENSAJE_POR_ESTADO[400]
}

// Lo que acepta cada colección con archivo, para decir qué sí se puede subir.
const FORMATOS: Record<string, string> = {
  documentos: 'Solo se aceptan archivos PDF.',
  media: 'Solo se aceptan imágenes (JPG, PNG, WebP o TIFF).',
  audios: 'Solo se aceptan archivos de audio (MP3, M4A, AAC, WAV u OGG).',
}

const formato = (coleccion?: string) =>
  `Ese tipo de archivo no se acepta aquí. ${FORMATOS[coleccion ?? ''] ?? 'Revisa el formato del archivo.'}`

type Regla = [RegExp, (coleccion?: string) => string]

const REGLAS: Regla[] = [
  [/^File type .* (is )?not allowed/i, formato],
  [/^Invalid MIME type/i, formato],
  [/Restricted file type detected/i, formato],
  [/^Invalid or corrupted PDF file/i, danado],
  [/^Invalid PDF file/i, danado],
  [
    /^Invalid or corrupted ISO base media file/i,
    () => 'El archivo parece dañado y no se pudo leer. Vuelve a exportarlo y súbelo de nuevo.',
  ],
  [
    /^SVG file contains potentially harmful content/i,
    () => 'El SVG trae código que no se permite. Expórtalo de nuevo como imagen simple.',
  ],
  [
    /^SVG and XML files must be uploaded through Payload/i,
    () => 'Los archivos SVG se suben desde el panel.',
  ],
  [
    /^(The provided URL|Redirect target) is not allowed/i,
    () => 'Esa dirección web no está permitida.',
  ],
  [/^A valid URL string is required/i, () => 'Escribe una dirección web completa (https://...).'],
  [
    /^(Token is either invalid or has expired|Verification token is invalid)/i,
    () => 'El enlace ya caducó o no es válido. Pide uno nuevo.',
  ],
  [/^Missing required data/i, () => 'Falta información para completar esto.'],
  [
    /^Invalid filename/i,
    () => 'El nombre del archivo no es válido. Cámbialo e inténtalo de nuevo.',
  ],
  [/^Upload timeout/i, () => 'La subida tardó demasiado. Revisa tu conexión e inténtalo de nuevo.'],
  [/^Failed to fetch file from/i, () => 'No se pudo descargar el archivo de esa dirección.'],
  [/^Route not found/i, () => MENSAJE_POR_ESTADO[404]],
  [
    /^Payload Too Large|FUNCTION_PAYLOAD_TOO_LARGE|Request Entity Too Large/i,
    () => MENSAJE_POR_ESTADO[413],
  ],
  [/^(Failed to fetch|NetworkError|Load failed|Network request failed)/i, () => SIN_CONEXION],
]

function danado() {
  return 'El PDF parece dañado y no se pudo leer. Ábrelo en tu computadora, vuelve a exportarlo y súbelo de nuevo.'
}

// Palabras que delatan un aviso en inglés. Un texto con acentos, eñes o palabras
// comunes del español se deja como está.
const INGLES =
  /\b(the|is|are|was|were|not|cannot|can't|could|unable|invalid|missing|error|failed|allowed|found|required|must|please|occurred|something|went|wrong|unknown|server|request|forbidden|unauthorized|too|large)\b/gi
const ESPANOL = /[áéíóúñ¿¡]|\b(el|la|los|las|del|que|por|para|una?|con|esta|este|ya|tu|se)\b/i

export function pareceIngles(texto: string): boolean {
  if (!texto || ESPANOL.test(texto)) return false
  return (texto.match(INGLES) ?? []).length >= 1
}

// Devuelve el mensaje que se le muestra a la persona. El status sirve para el genérico
// cuando el aviso viene en inglés y no tiene una traducción propia.
export function traducirMensaje(texto: unknown, status = 400, coleccion?: string): string {
  const mensaje = typeof texto === 'string' ? texto.trim() : ''
  if (!mensaje) return mensajePorEstado(status)
  for (const [patron, traduccion] of REGLAS) if (patron.test(mensaje)) return traduccion(coleccion)
  return pareceIngles(mensaje) ? mensajePorEstado(status) : mensaje
}

type ErrorRespuesta = {
  name?: string
  message?: unknown
  data?: { errors?: { message?: unknown }[] } & Record<string, unknown>
} & Record<string, unknown>

// Traduce la respuesta { errors: [...] } de Payload, incluidos los detalles de cada campo.
export function traducirRespuesta<T extends { errors?: ErrorRespuesta[] }>(
  respuesta: T,
  status: number,
  coleccion?: string,
): T {
  if (!Array.isArray(respuesta?.errors)) return respuesta
  return {
    ...respuesta,
    errors: respuesta.errors.map((e) => {
      const detalles = Array.isArray(e?.data?.errors)
        ? e.data.errors.map((d) => ({
            ...d,
            message: traducirMensaje(d?.message, status, coleccion),
          }))
        : undefined
      // Con un solo detalle, el aviso general repite lo mismo en palabras claras.
      const general =
        detalles?.length === 1 && pareceIngles(String(e.message ?? ''))
          ? detalles[0].message
          : traducirMensaje(e.message, status, coleccion)
      return {
        ...e,
        // En el build de producción el nombre de la clase llega minificado ("s").
        ...(e.name && e.name.length < 3 ? { name: detalles ? 'ValidationError' : 'APIError' } : {}),
        message: general,
        ...(detalles ? { data: { ...e.data, errors: detalles } } : {}),
      }
    }),
  }
}

type ErrorPayload = {
  message?: string
  status?: number
  isPublic?: boolean
  data?: { errors?: unknown[] } & Record<string, unknown>
}

// Respuesta del afterError. En el build, Payload a veces no reconoce su propia clase de
// error (instanceof falla entre copias del módulo) y descarta el detalle de cada campo;
// aquí se recupera del error mismo si es público, y luego se traduce.
export function respuestaDeError(
  error: unknown,
  resultado: { errors?: ErrorRespuesta[] } | undefined,
  coleccion?: string,
) {
  const e = (error ?? {}) as ErrorPayload
  const status = e.status ?? 500
  const publico = e.isPublic === true || (e.isPublic !== false && status !== 500)
  // Un error lanzado a propósito como público (p. ej. el 409 de "no se puede eliminar" de los
  // catálogos, INBAL-326) conserva su mensaje: si Payload lo perdió, el genérico de su status
  // ("Alguien más cambió esto...") diría otra cosa.
  const propio =
    e.isPublic === true && typeof e.message === 'string' && e.message.trim() ? e.message : null
  const base =
    publico && Array.isArray(e.data?.errors) && typeof e.message === 'string'
      ? { errors: [{ name: 'ValidationError', message: e.message, data: e.data }] }
      : propio
        ? { errors: [{ name: 'APIError', message: propio }] }
        : (resultado ?? { errors: [] })
  return traducirRespuesta(base as { errors?: ErrorRespuesta[] }, status, coleccion)
}
