import { errorArchivoImagen } from './limites-imagen'

export class ErrorSubida extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message)
  }
}
async function post(ruta: string, datos: unknown) {
  const r = await fetch(ruta, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  })
  if (!r.ok) {
    const error = await r.json().catch(() => ({}))
    throw new ErrorSubida(error.errors?.[0]?.message ?? 'No se pudo subir la imagen.', r.status)
  }
  return r.json()
}

export async function subirImagenDirecta(file: File, updateFilename: (nombre: string) => void) {
  const error = errorArchivoImagen(file)
  if (error) throw new ErrorSubida(error, 400)
  const inicio = await post('/api/media/subida/iniciar', {
    nombre: file.name,
    tipo: file.type,
    tamano: file.size,
  })
  try {
    const r = await fetch(inicio.url, {
      method: 'PUT',
      body: file,
      headers: inicio.headers,
      credentials: 'omit',
    })
    if (!r.ok)
      throw new ErrorSubida('La transferencia no terminó. Vuelve a elegir el archivo.', r.status)
    // La finalización global es secuencial; esperar no abre conexiones a Postgres.
    for (let intento = 0; ; intento++) {
      try {
        const fin = await post('/api/media/subida/finalizar', { id: inicio.id })
        updateFilename(fin.nombre)
        return { inbalSubida: fin.id }
      } catch (e) {
        if (!(e instanceof ErrorSubida) || e.status !== 429 || intento >= 40) throw e
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }
    }
  } catch (error) {
    await post('/api/media/subida/cancelar', { id: inicio.id }).catch(() => {})
    throw error
  }
}
