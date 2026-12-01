// Valores de catálogo inactivos (INBAL-326). Desactivar solo quita el valor de las opciones
// para nuevas asignaciones: las fichas que ya lo tienen lo conservan, en el panel y en el
// sitio. Sustituirlo en las fichas vinculadas es una acción aparte que se confirma.

export type Fichas = { total: number; papelera: number }
type Termino = { id: number; nombre?: string | null; activo?: boolean | null }

const idDe = (v: unknown): unknown => (v && typeof v === 'object' ? (v as { id: unknown }).id : v)

export const fichas = (n: number) =>
  `${n.toLocaleString('es-MX')} ficha${n === 1 ? '' : 's'} de obra`

// Concordancia con el número de fichas: "1 ficha ... tiene", "3 fichas ... tienen".
const segun = (n: number, una: string, varias: string) => (n === 1 ? una : varias)

// Texto del aviso antes de desactivar, con el número real de fichas.
export function avisoDesactivar(total: number): string {
  if (!total)
    return 'Este valor no está asociado a ninguna ficha de obra. Si lo desactivas, dejará de estar disponible para nuevas asignaciones.'
  return `Este valor está asociado a ${fichas(total)}. Si lo desactivas, ${segun(total, 'la ficha conservará', 'las fichas conservarán')} su información, pero el valor dejará de estar disponible para nuevas asignaciones.`
}

// Por qué no se puede eliminar un valor, o null si no tiene fichas. Cuentan también las de
// la papelera: al restaurarlas perderían el dato.
export function motivoNoEliminar({ total, papelera }: Fichas): string | null {
  if (!total && !papelera) return null
  const donde = [total ? fichas(total) : '', papelera ? `${fichas(papelera)} en la papelera` : '']
    .filter(Boolean)
    .join(' y ')
  const vinculadas = segun(total + papelera, 'la ficha vinculada', 'las fichas vinculadas')
  return `No se puede eliminar: este valor está asociado a ${donde}. Sustitúyelo en ${vinculadas} o desactívalo.`
}

// Qué impide sustituir el origen por el destino, o null si se puede. El destino se busca en
// el mismo catálogo, así que aquí basta revisar que exista, sea otro y esté activo.
export function revisarSustitucion(origen: Termino | null, destino: Termino | null): string | null {
  if (!origen) return 'El valor de origen ya no existe.'
  if (!destino) return 'Elige el valor activo que lo sustituye.'
  if (destino.id === origen.id) return 'Elige un valor distinto del original.'
  if (destino.activo === false) return 'El valor que lo sustituye debe estar activo.'
  return null
}

export function resumenSustitucion(origen: string, destino: string, total: number): string {
  const pasaran = segun(total, 'La ficha pasará', 'Las fichas pasarán')
  return `Origen: «${origen}». Destino: «${destino}». Fichas afectadas: ${total.toLocaleString('es-MX')}. ${pasaran} a «${destino}»; «${origen}» conserva su estado y no se desactiva.`
}

// Aviso al terminar de sustituir.
export function sustitucionLista(total: number, destino: string): string {
  return `Listo: ${fichas(total)} ahora ${segun(total, 'tiene', 'tienen')} «${destino}».`
}

// Validación de la relación de una obra con un valor inactivo: se rechaza al asignarlo, pero
// una ficha que ya lo tiene se guarda sin cambiarlo. `activo` es el del valor elegido (null
// si no se encontró; de eso se encarga la validación de Payload). Con el nombre del valor y
// el de su catálogo el aviso dice cuál es.
export function terminoAsignable(
  valor: unknown,
  anterior: unknown,
  activo: boolean | null | undefined,
  termino?: { nombre?: string | null; catalogo?: string },
) {
  if (valor == null || activo !== false) return true
  if (anterior != null && idDe(anterior) === idDe(valor)) return true
  return avisoInactivo(termino?.nombre, termino?.catalogo)
}

export function avisoInactivo(nombre?: string | null, catalogo?: string): string {
  const cual = nombre?.trim() ? `«${nombre.trim()}»` : 'Este valor'
  const donde = catalogo ? `en el catálogo de ${catalogo.toLowerCase()}` : 'en el catálogo'
  return `${cual} está inactivo ${donde}: elige un valor activo.`
}

// Términos que un editor propone en una obra publicada (INBAL-326). Su guardado no pasa por la
// validación de la relación (la ficha publicada no cambia hasta aprobarse), así que se revisan
// aparte: solo los que mandó y que cambian lo que la obra ya tenía o ya proponía.
export function terminosPropuestos(
  data: Record<string, unknown>,
  original: Record<string, unknown>,
  enviados: string[],
  campos: { campo: string; slug: string }[],
): { campo: string; slug: string; id: unknown }[] {
  const previos = ((original.propuesta as { cambios?: Record<string, unknown> } | null)?.cambios ??
    {}) as Record<string, unknown>
  return campos.flatMap(({ campo, slug }) => {
    if (!enviados.includes(campo)) return []
    const id = idDe(data[campo])
    if (id == null) return []
    const actual = idDe(campo in previos ? previos[campo] : original[campo])
    return id === actual ? [] : [{ campo, slug, id }]
  })
}
