// Textos de la carga por Excel con el número en singular o plural ("1 obra", "3 obras").

/** "1 obra", "1,250 obras". */
export function cuantas(n: number, singular: string, plural: string): string {
  return `${n.toLocaleString('es-MX')} ${n === 1 ? singular : plural}`
}

/** Lo que hará la carga al confirmar: cuántas obras se crean y cuántas se actualizan. */
export function textoConfirmacion(nuevas: number, actualizar: number): string {
  const crear =
    nuevas === 1
      ? 'Se creará 1 obra oculta'
      : `Se crearán ${cuantas(nuevas, 'obra', 'obras')} ocultas`
  const cambiar =
    actualizar === 1 ? 'se actualizará 1' : `se actualizarán ${actualizar.toLocaleString('es-MX')}`
  return `${crear} y ${cambiar} con los cambios de la vista previa.`
}

/** Aviso de las filas con error, que no se cargan. */
export function textoErrores(n: number): string {
  return n === 1
    ? '1 fila con error no se carga.'
    : `${cuantas(n, 'fila', 'filas')} con error no se cargan.`
}
