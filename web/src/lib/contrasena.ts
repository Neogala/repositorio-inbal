// Regla de contraseñas del panel. Payload no trae una política propia: la aplica
// el hook beforeValidate de Users, que también corre al restablecer la contraseña.
export const LARGO_MINIMO_CONTRASENA = 12

export function errorDeContrasena(contrasena: unknown): string | null {
  if (typeof contrasena !== 'string') return null
  if (contrasena.length < LARGO_MINIMO_CONTRASENA) {
    return `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`
  }
  return null
}
