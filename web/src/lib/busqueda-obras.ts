// Texto del índice de búsqueda de una obra (columna `busqueda`, sin acentos). Un solo lugar
// para el hook de Obras, los cambios de catálogo en SQL y el script de reindexado: si cada
// uno lo arma a su modo, el buscador encuentra unas obras sí y otras no.
//
// Lleva título, autor, técnica, clave pública (No. SIGROPAM o PE-XXXXX, INBAL-330) y, desde
// INBAL-337, el acervo: su clave (MUNAL) y su nombre (Museo Nacional de Arte), para que el
// buscador encuentre lo que promete ("Buscar obras, artistas, museos…").
import { MUSEOS, nombreDeMuseo } from './museos'
import { normalizar } from './normalizar'

export type CamposBusqueda = {
  titulo?: string | null
  autor?: string | null
  tecnica?: string | null
  clavePublica?: string | null
  museo?: string | null
}

export function textoBusqueda(o: CamposBusqueda): string {
  const museo = o.museo?.trim() || null
  // Un acervo dado de alta en el panel que no está en MUSEOS solo tiene su clave.
  const nombre = museo ? nombreDeMuseo(museo) : null
  return normalizar(
    [o.titulo, o.autor, o.tecnica, o.clavePublica, museo, nombre !== museo ? nombre : null]
      .filter(Boolean)
      .join(' '),
  )
}

export type FilaBusqueda = CamposBusqueda & { id: number; busqueda?: string | null }

// Obras cuyo índice guardado ya no es el que les toca, con el nuevo. El reindexado solo
// escribe estas: correrlo dos veces no cambia nada la segunda.
export function cambiosDeBusqueda(filas: FilaBusqueda[]): { id: number; busqueda: string }[] {
  return filas.flatMap((f) => {
    const busqueda = textoBusqueda(f)
    return busqueda === (f.busqueda ?? '') ? [] : [{ id: f.id, busqueda }]
  })
}

// Acervos que la búsqueda nombra (INBAL-337): por su clave ("munal"), su nombre completo o
// parte de él de dos palabras o más ("nacional de arte"). Una sola palabra suelta como "arte"
// está en casi todos los nombres y no cuenta. Sirve para poner sus obras primero.
export function acervosNombrados(q: string): string[] {
  const n = normalizar(q)
  if (!n) return []
  return MUSEOS.filter((m) => {
    const nombre = normalizar(m.label)
    return normalizar(m.value) === n || nombre === n || (n.includes(' ') && nombre.includes(n))
  }).map((m) => m.value)
}
