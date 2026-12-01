import { LIMITE_IMAGEN_MB } from './limites-imagen'

// Mensajes de la subida masiva: qué pasó con cada archivo, qué quedó guardado y cómo seguir.

// Sin estado, la petición ni siquiera llegó al servidor.
export function motivoFallo(status?: number): string {
  if (status === undefined) return 'Se perdió la conexión. Revisa tu internet.'
  if (sinAcceso(status)) return 'Tu sesión terminó o no tienes permiso. Entra de nuevo al panel.'
  if (status === 413)
    return `Cada imagen puede pesar hasta ${LIMITE_IMAGEN_MB} MB. Elige una versión más ligera.`
  if (status === 400) return 'El formato no se acepta o el archivo está dañado.'
  return 'El servidor falló. Intenta de nuevo en unos minutos.'
}

// Sin sesión fallarían también los que siguen: no vale la pena intentarlos.
export function sinAcceso(status?: number) {
  return status === 401 || status === 403
}

// Repetir la carga solo sube lo que falta y asigna lo pendiente, así que nada se duplica.
export function ayudaFallos(fallidas: number, total: number): string {
  const guardadas = total - fallidas
  const hechas =
    guardadas === 0
      ? 'No se guardó ninguna.'
      : `${guardadas} de ${total} ya ${guardadas === 1 ? 'quedó guardada' : 'quedaron guardadas'}.`
  return `${hechas} Vuelve a elegir los mismos archivos: solo se sube lo que falta.`
}
