// Única configuración para el panel y el servidor. Subir a 100 al ampliar el plan
// requiere antes medir el procesamiento y ajustar el límite de Storage.
export const LIMITE_IMAGEN_MB = 50
export const LIMITE_IMAGEN_BYTES = LIMITE_IMAGEN_MB * 1024 * 1024
export const MAX_PIXELES_IMAGEN = 40_000_000
export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp', 'image/tiff'] as const
export const DURACION_FIRMA_SEGUNDOS = 120
// La limpieza de una transferencia pendiente siempre queda después de la ventana
// de finalización, con cinco minutos adicionales de margen.
export const VENTANA_FINALIZAR_MINUTOS = 10
export const LIMPIEZA_PENDIENTE_MINUTOS = VENTANA_FINALIZAR_MINUTOS + 5
// Mayor que maxDuration=300 s: recuperar funciones interrumpidas sin pisar las vivas.
export const RECUPERACION_SUBIDA_MINUTOS = 6
export const VENTANA_REGISTRAR_HORAS = 24
// Los tamaños salen en WebP aunque el original sea TIFF: Chrome y Firefox no muestran TIFF
// y el panel y la vista previa usan estos tamaños sin pasar por el optimizador de Next.
const COMO_WEBP = { format: 'webp', options: { quality: 82 } } as const

export const TAMANOS_IMAGEN = [
  { name: 'miniatura', width: 480, formatOptions: COMO_WEBP },
  { name: 'ficha', width: 1400, formatOptions: COMO_WEBP },
  { name: 'zoom', width: 2800, withoutEnlargement: true, formatOptions: COMO_WEBP },
] as const

export function errorArchivoImagen(archivo: { size: number; type: string; name: string }) {
  if (!Number.isSafeInteger(archivo.size) || archivo.size <= 0)
    return 'El archivo está vacío o su tamaño no es válido.'
  if (archivo.size > LIMITE_IMAGEN_BYTES)
    return `Cada imagen puede pesar hasta ${LIMITE_IMAGEN_MB} MB. Elige una versión más ligera.`
  if (
    !TIPOS_IMAGEN.includes(archivo.type as (typeof TIPOS_IMAGEN)[number]) ||
    !/\.(jpe?g|png|webp|tiff?)$/i.test(archivo.name)
  )
    return 'Elige una imagen JPG, PNG, WebP o TIFF. No se aceptan SVG.'
  return null
}
