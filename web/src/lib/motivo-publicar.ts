// Por qué la casilla "Publicada en el sitio" no se puede marcar ahora (INBAL-315): las mismas
// reglas que valida el servidor en hooks/permisos-obra.ts, para explicarlas junto al control.
import { esSuperadmin, gestionaContenidos } from '../access/roles'

// Por qué esta persona no puede marcarla ahora; null si sí puede.
export function motivoSinPublicar(
  user: unknown,
  {
    publicada,
    revision,
    derechos,
  }: { publicada: boolean; revision?: string | null; derechos?: string | null },
): string | null {
  if (!gestionaContenidos(user))
    return 'Publicar u ocultar lo decide el administrador de contenidos. Envía la obra a revisión.'
  // Una obra publicada se puede ocultar (y volver a mostrar antes de guardar).
  if (publicada) return null
  if (!esSuperadmin(user) && revision !== 'aprobada')
    return 'Se publica cuando el responsable de su acervo aprueba la ficha.'
  if (!derechos || derechos === 'por-confirmar')
    return 'Los derechos de imagen están por confirmar: los valida el responsable del acervo con permiso para validar derechos.'
  return null
}
