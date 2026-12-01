// Consultas de Investigación en el servidor: la búsqueda avanzada pagina en Postgres
// (al navegador solo llega la página visible) y el índice de autores manda solo la
// letra elegida.
import { getPayload, type Where } from 'payload'

import { listarAcervos } from '@/lib/acervos'
import {
  POR_PAGINA_INVESTIGACION,
  compararAutores,
  letraDe,
  type Columna,
  type FormInvestigacion,
  type OrdenInvestigacion,
  type RegistroInvestigacion,
} from '@/lib/filtros-investigacion'
import { filaInvestigacion } from '@/lib/exportar/investigacion'
import type { MediaExport } from '@/lib/exportar/miniaturas'
import type { Incidencia, Lote } from '@/lib/exportar/partes'
import { normalizar } from '@/lib/normalizar'
import { etiquetaCortaMuseo, facetas, imagenDe, nombreMuseo } from '@/lib/obras'
import config from '@/payload.config'
import type { Obra } from '@/payload-types'

// La ubicación es la zona del acervo, así que se ordena por museo.
const CAMPO_ORDEN: Record<Columna, string> = {
  titulo: 'titulo',
  autor: 'autor',
  anio: 'anioInicio',
  tecnica: 'tecnica',
  disciplina: 'disciplina',
  museo: 'museo',
  ubicacion: 'museo',
  sigropam: 'sigropam',
}

const CAMPOS = {
  sigropam: true,
  clavePublica: true,
  titulo: true,
  autor: true,
  anioInicio: true,
  fechaTexto: true,
  periodo: true,
  disciplina: true,
  tecnica: true,
  museo: true,
} as const

function construirWhere(f: FormInvestigacion): Where {
  const c: Where[] = []
  if (f.q) c.push({ busqueda: { like: normalizar(f.q) } })
  if (f.autor) c.push({ autor: { like: f.autor } })
  if (f.tecnica) c.push({ tecnica: { equals: f.tecnica } })
  if (f.museo) c.push({ museo: { equals: f.museo } })
  if (f.disciplina) c.push({ disciplina: { equals: f.disciplina } })
  if (f.periodo) c.push({ periodo: { equals: f.periodo } })
  const min = Number.parseInt(f.min, 10)
  const max = Number.parseInt(f.max, 10)
  if (!Number.isNaN(min)) c.push({ anioInicio: { greater_than_equal: min } })
  if (!Number.isNaN(max)) c.push({ anioInicio: { less_than_equal: max } })
  // No. SIGROPAM exacto: 13061 trae esa obra y no 130610. Se ignora lo que no sea número
  // ("No. 13061", "MAM-13061"). Una obra sin SIGROPAM se busca por su PE-00125 (INBAL-330).
  const pe = f.sigropam.match(/PE-?\s*(\d{5})/i)?.[1]
  const sigropam = pe ? null : f.sigropam.match(/\d+/)?.[0]
  if (pe) c.push({ clavePublica: { equals: `PE-${pe}` } })
  else if (sigropam) c.push({ sigropam: { equals: sigropam } })
  const filtro: Where[] = c.length ? [f.op === 'OR' ? { or: c } : { and: c }] : []
  return { and: [{ publicada: { equals: true } }, ...filtro] }
}

async function zonas() {
  return new Map((await listarAcervos()).flatMap((a) => a.clavesObras.map((c) => [c, a.zona])))
}

function aRegistro(
  o: Pick<Obra, keyof typeof CAMPOS>,
  z: Map<string | null, string>,
): RegistroInvestigacion {
  return {
    sigropam: o.sigropam ?? '',
    clave: o.clavePublica ?? o.sigropam ?? '',
    titulo: o.titulo,
    autor: o.autor ?? '',
    anio: o.anioInicio ?? null,
    fechaTexto: o.fechaTexto || 'S/F',
    periodo: o.periodo ?? '',
    disciplina: o.disciplina ?? '',
    tecnica: o.tecnica ?? '',
    museo: etiquetaCortaMuseo(o.museo),
    museoNombre: nombreMuseo(o.museo),
    ubicacion: z.get(o.museo) ?? '',
  }
}

export async function buscarRegistros(
  form: FormInvestigacion,
  orden: OrdenInvestigacion,
  pagina: number,
  limite = POR_PAGINA_INVESTIGACION,
) {
  const payload = await getPayload({ config })
  const campo = CAMPO_ORDEN[orden.k]
  const [r, z] = await Promise.all([
    payload.find({
      collection: 'obras',
      where: construirWhere(form),
      // El id desempata para que la paginación sea estable.
      sort: [orden.dir === 1 ? campo : `-${campo}`, 'id'],
      page: pagina,
      limit: limite,
      depth: 0,
      overrideAccess: false,
      select: CAMPOS,
    }),
    zonas(),
  ])
  return {
    registros: r.docs.map((o) => aRegistro(o, z)),
    total: r.totalDocs,
    paginas: r.totalPages,
  }
}

// ---------- Exportación a Excel (INBAL-328) ----------

const CAMPOS_IMAGEN = { ...CAMPOS, derechos: true, imagen: true } as const

// Filas del Excel y, si se piden, la miniatura de la imagen que muestra la ficha pública:
// con derechos validados y no privada (el acceso de Media no entrega una imagen privada a
// quien no tiene sesión, así que llega solo su id y queda como "Sin imagen").
async function aLote(
  docs: Pick<Obra, keyof typeof CAMPOS_IMAGEN>[],
  sitio: string,
  conMiniaturas: boolean,
): Promise<Lote> {
  const z = await zonas()
  const registros = docs.map((o) => aRegistro(o, z))
  const obras = registros.map((r) => filaInvestigacion(r, sitio))
  if (!conMiniaturas) return { obras }
  const { miniaturas } = await import('@/lib/exportar/miniaturas')
  const incidencias: Incidencia[] = []
  const lista = await miniaturas(
    docs.map((o) => (imagenDe(o, 'miniatura') ? (o.imagen as MediaExport) : null)),
    {
      alFallar: (i) =>
        incidencias.push({
          sigropam: registros[i].sigropam || registros[i].clave,
          titulo: registros[i].titulo,
          motivo:
            'Imagen no disponible: no se pudo reducir su imagen. La obra se exportó con todos sus datos.',
        }),
    },
  )
  return { obras, miniaturas: lista, incidencias }
}

// Un lote de la búsqueda: la página `lote` (desde 0) de `porLote` obras, con los mismos
// filtros y orden que la tabla.
export async function loteInvestigacion(
  form: FormInvestigacion,
  orden: OrdenInvestigacion,
  lote: number,
  porLote: number,
  conMiniaturas: boolean,
  sitio: string,
): Promise<Lote> {
  const payload = await getPayload({ config })
  const campo = CAMPO_ORDEN[orden.k]
  const r = await payload.find({
    collection: 'obras',
    where: construirWhere(form),
    sort: [orden.dir === 1 ? campo : `-${campo}`, 'id'],
    page: lote + 1,
    limit: porLote,
    depth: conMiniaturas ? 1 : 0,
    overrideAccess: false,
    select: conMiniaturas ? CAMPOS_IMAGEN : CAMPOS,
  })
  return aLote(r.docs as Pick<Obra, keyof typeof CAMPOS_IMAGEN>[], sitio, conMiniaturas)
}

// Obras seleccionadas en la tabla, en el orden en que se marcaron. Solo publicadas.
export async function seleccionInvestigacion(
  claves: string[],
  conMiniaturas: boolean,
  sitio: string,
): Promise<Lote> {
  if (!claves.length) return { obras: [] }
  const payload = await getPayload({ config })
  const r = await payload.find({
    collection: 'obras',
    where: { and: [{ publicada: { equals: true } }, { clavePublica: { in: claves } }] },
    limit: claves.length,
    depth: conMiniaturas ? 1 : 0,
    overrideAccess: false,
    select: conMiniaturas ? CAMPOS_IMAGEN : CAMPOS,
  })
  const porClave = new Map(r.docs.map((o) => [o.clavePublica ?? o.sigropam, o]))
  const docs = claves
    .map((s) => porClave.get(s))
    .filter((o): o is (typeof r.docs)[number] => Boolean(o))
  return aLote(docs as Pick<Obra, keyof typeof CAMPOS_IMAGEN>[], sitio, conMiniaturas)
}

// Letras con autores y los autores de la letra elegida, ordenados por apellido y nombre
// sobre el listado completo. Se devuelve el nombre tal como está registrado ("Apellido,
// Nombre" en el catálogo): es lo que se muestra y lo que filtra la Búsqueda avanzada.
export async function indiceAutores(letra: string | null) {
  const { artistas } = await facetas()
  const letras = new Set<string>()
  const deLetra: string[] = []
  for (const { valor } of artistas) {
    const l = letraDe(valor)
    letras.add(l)
    if (l === letra) deLetra.push(valor)
  }
  return { letras: [...letras], autores: deLetra.sort(compararAutores) }
}
