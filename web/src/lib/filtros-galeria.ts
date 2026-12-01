// Filtros de la galería de Obras del panel. Los usa la galería (navegador) para pedir cada
// página y la exportación a Excel (servidor, INBAL-327) para reconstruir exactamente el
// mismo "where": así "Resultados filtrados" exporta lo mismo que se ve, en todas las páginas.
// No debe importar nada de Payload.
import { normalizar } from './normalizar'

export type EstadoGaleria =
  | 'todas'
  | 'publicadas'
  | 'ocultas'
  | 'sin-imagen'
  | 'por-confirmar'
  | 'en-revision'
  | 'por-publicar'

export type OrdenGaleria = '-updatedAt' | 'titulo' | 'autor' | 'anioInicio'

export const ESTADOS_GALERIA: { valor: EstadoGaleria; etiqueta: string }[] = [
  { valor: 'todas', etiqueta: 'Todas' },
  { valor: 'en-revision', etiqueta: 'Por aprobar' },
  { valor: 'por-publicar', etiqueta: 'Aprobadas sin publicar' },
  { valor: 'publicadas', etiqueta: 'Publicadas' },
  { valor: 'ocultas', etiqueta: 'Ocultas' },
  { valor: 'sin-imagen', etiqueta: 'Sin imagen' },
  { valor: 'por-confirmar', etiqueta: 'Derechos por confirmar' },
]

export const ORDENES_GALERIA: { valor: OrdenGaleria; etiqueta: string }[] = [
  { valor: 'autor', etiqueta: 'Autor A–Z' },
  { valor: 'titulo', etiqueta: 'Título A–Z' },
  { valor: '-updatedAt', etiqueta: 'Editadas recientemente' },
  { valor: 'anioInicio', etiqueta: 'Año' },
]

// Autor del catálogo (INBAL-327). El nombre también cuenta: una obra cargada antes de ligarse
// al catálogo guarda el mismo nombre en su campo de texto.
export type AutorGaleria = { id: number; nombre: string }

export type FiltrosGaleria = {
  q: string
  acervo: string
  estado: EstadoGaleria
  orden: OrdenGaleria
  autor: AutorGaleria | null
}

export type Condicion = Record<string, unknown>

export function condicionesEstado(e: EstadoGaleria): Condicion[] {
  if (e === 'publicadas') return [{ publicada: { equals: true } }]
  if (e === 'ocultas') return [{ publicada: { not_equals: true } }]
  if (e === 'sin-imagen') return [{ imagen: { exists: false } }]
  if (e === 'por-confirmar') return [{ derechos: { equals: 'por-confirmar' } }]
  if (e === 'en-revision') return [{ revision: { equals: 'enviada' } }]
  if (e === 'por-publicar') {
    return [{ revision: { equals: 'aprobada' } }, { publicada: { not_equals: true } }]
  }
  return []
}

export function condicionesAutor(autor: AutorGaleria | null | undefined): Condicion[] {
  if (!autor) return []
  const porId = { autorCat: { equals: autor.id } }
  const nombre = autor.nombre.trim()
  return [nombre ? { or: [porId, { autor: { equals: nombre } }] } : porId]
}

export function condicionesBase(
  q: string,
  acervo: string,
  autor?: AutorGaleria | null,
): Condicion[] {
  const c: Condicion[] = []
  if (acervo) c.push({ museo: { equals: acervo } })
  c.push(...condicionesAutor(autor))
  if (q.trim()) {
    // "busqueda" guarda título, autor, técnica y No. SIGROPAM sin acentos; el No. de Pago en
    // Especie (INBAL-330) va aparte porque `busqueda` también la usa el sitio público.
    c.push({ or: [{ busqueda: { like: normalizar(q) } }, { pagoEspecie: { like: q.trim() } }] })
  }
  return c
}

export const condicionesGaleria = (
  f: Pick<FiltrosGaleria, 'q' | 'acervo' | 'estado'> & { autor?: AutorGaleria | null },
) => [...condicionesBase(f.q, f.acervo, f.autor), ...condicionesEstado(f.estado)]

// Filtros que llegan del navegador: lo desconocido se descarta.
export function leerFiltrosGaleria(d: unknown): FiltrosGaleria {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>
  const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
  const estado = ESTADOS_GALERIA.find((e) => e.valor === o.estado)?.valor ?? 'todas'
  const orden = ORDENES_GALERIA.find((e) => e.valor === o.orden)?.valor ?? 'autor'
  return {
    q: texto(o.q, 200),
    acervo: texto(o.acervo, 40),
    estado,
    orden,
    autor: leerAutor(o.autor),
  }
}

export function leerAutor(d: unknown): AutorGaleria | null {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>
  const id = Number(o.id)
  if (!Number.isSafeInteger(id) || id <= 0) return null
  return { id, nombre: typeof o.nombre === 'string' ? o.nombre.slice(0, 200) : '' }
}

// Descripción de los filtros para la bitácora y la hoja de notas.
export function describirFiltros(f: FiltrosGaleria): string {
  const partes = [
    f.q.trim() && `búsqueda "${f.q.trim()}"`,
    f.acervo && `acervo ${f.acervo}`,
    f.autor && `autor ${f.autor.nombre.trim() || `#${f.autor.id}`}`,
    f.estado !== 'todas' && ESTADOS_GALERIA.find((e) => e.valor === f.estado)?.etiqueta,
  ].filter(Boolean)
  const orden = ORDENES_GALERIA.find((o) => o.valor === f.orden)?.etiqueta
  return `${partes.length ? partes.join(', ') : 'sin filtros'}; orden ${orden}`
}
