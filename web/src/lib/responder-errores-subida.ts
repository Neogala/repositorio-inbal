import { APIError, ValidationError, type Endpoint } from 'payload'

// Responder aquí evita que el formateador de Payload sustituya los mensajes
// públicos en producción. La validación de campos conserva el formato de Payload;
// los demás errores no exponen causas, data, stacks ni detalles privados.
export function conErroresSubida(handler: Endpoint['handler']): Endpoint['handler'] {
  return async (req) => {
    try {
      return await handler(req)
    } catch (error) {
      // El formulario necesita data.errors para marcar cada campo inválido.
      if (error instanceof ValidationError) throw error
      const status = error instanceof APIError ? error.status : 500
      const publico = error instanceof APIError && error.isPublic
      if (!publico)
        req.payload.logger.error({ err: error }, 'Error inesperado en un endpoint de subida.')
      return Response.json(
        {
          errors: [
            {
              message: publico
                ? error.message
                : 'No se pudo completar la operación. Inténtalo de nuevo más tarde.',
            },
          ],
        },
        { status },
      )
    }
  }
}
