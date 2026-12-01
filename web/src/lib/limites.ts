// Topes que comparten el servidor y el panel (el panel no puede importar las colecciones).

// Documentos PDF (INBAL-259): Vercel acepta cuerpos de unos 4.5 MB por la ruta normal del
// panel, así que el tope es 4 MB; más grandes necesitarían la subida directa de las imágenes.
export const LIMITE_DOCUMENTO_MB = 4
export const MENSAJE_PDF_GRANDE = `El PDF pesa más de ${LIMITE_DOCUMENTO_MB} MB. Redúcelo (por ejemplo, exportándolo con menor calidad de imagen) e inténtalo de nuevo.`
