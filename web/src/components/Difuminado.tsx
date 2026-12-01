// Fondo de una imagen mientras carga: su versión diminuta, difuminada. Va justo antes del
// <Image>, dentro de un marco con position y overflow. Sin vista previa no pinta nada y
// queda el esqueleto general.
export function Difuminado({ src }: { src?: string | null }) {
  if (!src) return null
  return (
    <span className="difuminado" aria-hidden="true" style={{ backgroundImage: `url("${src}")` }} />
  )
}
