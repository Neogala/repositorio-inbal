// Liga de YouTube o Vimeo -> dirección para insertar el reproductor. Fuera de esos dos
// servicios devuelve null: el sitio nunca inserta una dirección escrita en el panel.
const YOUTUBE =
  /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})(?:[?&#/].*)?$/
const VIMEO = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{6,12})(?:\/([\da-f]{6,}))?(?:[?#].*)?$/

export function urlInsercion(liga: string): string | null {
  const texto = liga.trim()
  const youtube = texto.match(YOUTUBE)
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`
  const vimeo = texto.match(VIMEO)
  if (vimeo) {
    const privado = vimeo[2] ? `h=${vimeo[2]}&` : ''
    return `https://player.vimeo.com/video/${vimeo[1]}?${privado}dnt=1`
  }
  return null
}
