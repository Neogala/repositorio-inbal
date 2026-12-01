// Revisa la Página de inicio antes de publicarla. Son avisos, no errores: el sitio funciona,
// pero lo que aquí se señala saldría incompleto o no se vería.
export type DatosInicio = {
  portadaObras?: unknown[] | null
  portadaInicial?: unknown
  accesos?:
    | { titulo?: string | null; enlace?: string | null; descripcion?: string | null; imagen?: unknown }[]
    | null
  curaduriaInaugural?: unknown
  destacadas?: unknown[] | null
  acervosGaleria?: unknown[] | null
  recursos?: { titulo?: string | null; enlace?: string | null; texto?: string | null }[] | null
  cifras?: unknown[] | null
}

// Lo que solo se sabe consultando la base: imágenes privadas y obras ocultas.
// `accesos`: tarjetas cuya imagen es privada (su obra no tiene derechos validados).
export type NoVisibles = { imagenes: number; obras: number; accesos?: number }

export type Aviso = { pestana: string; texto: string }

const MINIMO_PORTADA = 8
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)

export function revisarInicio(d: DatosInicio, ocultas: NoVisibles = { imagenes: 0, obras: 0 }): Aviso[] {
  const avisos: Aviso[] = []
  const agregar = (pestana: string, texto: string) => avisos.push({ pestana, texto })

  const portada = d.portadaObras?.length ?? 0
  if (portada < MINIMO_PORTADA) {
    agregar('Portada', `Faltan ${MINIMO_PORTADA - portada} obras para el mínimo de ${MINIMO_PORTADA}.`)
  }
  if (ocultas.imagenes) {
    agregar(
      'Portada',
      `${ocultas.imagenes} ${plural(ocultas.imagenes, 'imagen es privada y no se verá', 'imágenes son privadas y no se verán')} en el sitio.`,
    )
  }
  if (!d.portadaInicial) agregar('Portada', 'Falta la imagen de fondo al cargar.')

  const accesos = d.accesos ?? []
  if (!accesos.length) agregar('Accesos', 'No hay tarjetas de acceso.')
  for (const a of accesos) {
    const nombre = a.titulo || 'Sin título'
    if (!a.enlace) agregar('Accesos', `"${nombre}" no tiene enlace: saldrá como Próximamente.`)
    if (!a.descripcion) agregar('Accesos', `"${nombre}" no tiene descripción.`)
    if (!a.imagen) agregar('Accesos', `"${nombre}" no tiene imagen: saldrá solo con su color.`)
  }
  if (ocultas.accesos) {
    agregar(
      'Accesos',
      `${ocultas.accesos} ${plural(ocultas.accesos, 'tarjeta tiene una imagen privada y saldrá', 'tarjetas tienen una imagen privada y saldrán')} solo con su color. Elige una imagen de una obra con derechos validados.`,
    )
  }

  if (!d.curaduriaInaugural) agregar('Curaduría y destacadas', 'Falta elegir la curaduría de la banda.')
  if (!d.destacadas?.length) agregar('Curaduría y destacadas', 'No hay obras destacadas.')
  if (ocultas.obras) {
    agregar(
      'Curaduría y destacadas',
      `${ocultas.obras} ${plural(ocultas.obras, 'obra destacada está oculta y no se verá', 'obras destacadas están ocultas y no se verán')} en el sitio.`,
    )
  }

  if (!d.acervosGaleria?.length) agregar('Acervos y recursos', 'No hay acervos en la galería.')
  for (const r of d.recursos ?? []) {
    if (!r.enlace) agregar('Acervos y recursos', `El recurso "${r.titulo || 'Sin título'}" no tiene enlace.`)
  }
  if (!d.cifras?.length) agregar('Acervos y recursos', 'No hay cifras.')

  return avisos
}
