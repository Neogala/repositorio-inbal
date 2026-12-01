// INBAL-333: datos de Conexiones del acervo. El prototipo carga en el navegador un grafo fijo
// de 152 obras; con todo el catálogo (unas 50 mil) eso no cabe, así que el servidor arma solo
// lo que rodea a la obra o al atributo del centro, con un tope por relación, y el navegador
// pide el siguiente centro a /conexiones/datos al hacer clic.
//
// Solo obras publicadas y fuera de la papelera, con el mismo acceso público que /obras
// (overrideAccess: false). La imagen sale de imagenDe, que la oculta si los derechos no
// están validados. Todo se guarda en la caché de Next con la etiqueta "obras": guardar en el
// panel la invalida, igual que la ficha.
import { unstable_cache } from 'next/cache'
import { getPayload, type Where } from 'payload'

import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
import { listarAcervos } from '@/lib/acervos'
import {
  claveDeValor,
  decadaDe,
  enlaceObras,
  esDesconocido,
  etiquetaDecada,
  idAtributo,
  idObra,
  relacionesDe,
  variantesDe,
  type PedidoCentro,
  type TipoAtributo,
} from '@/lib/conexiones-reglas'
import { leerFiltros } from '@/lib/filtros-obras'
import {
  buscar,
  etiquetaCortaMuseo,
  facetas,
  imagenDe,
  nombreMuseo,
  obtener,
  POPULATE_IMAGEN,
  SELECT_TARJETA,
  type ObraResumen,
} from '@/lib/obras'
import config from '@/payload.config'

// Obras que se muestran de cada relación de la obra central, y de un atributo en el centro.
// El resto se ve en el listado de Obras con el filtro (enlace "Ver en Obras").
export const POR_RELACION = 6
export const POR_ATRIBUTO = 24
const EN_BUSQUEDA = 8
const ATRIBUTOS_EN_BUSQUEDA = 6

// Obra inicial cuando la URL no pide ninguna: la misma del prototipo (MAM_13157, "Las dos
// Fridas"). Si no está publicada o no tiene imagen, la primera obra publicada con imagen.
const CLAVE_INICIAL = '13157'

type Imagen = { src: string; width: number; height: number; alt: string }

export type ObraNodo = {
  id: string
  clave: string
  titulo: string
  autor: string
  fecha: string
  acervo: string
  imagen: Imagen | null
}

export type AtributoNodo = {
  id: string
  tipo: TipoAtributo
  valor: string
  etiqueta: string
  // Obras publicadas con este valor, incluida la del centro.
  total: number
  enlace: string | null
}

export type GrupoRelacion = { atributo: AtributoNodo; obras: ObraNodo[] }

export type Centro =
  | {
      tipo: 'obra'
      id: string
      obra: ObraNodo & { acervoNombre: string; imagenGrande: Imagen | null }
      grupos: GrupoRelacion[]
    }
  | { tipo: 'atributo'; id: string; atributo: AtributoNodo; obras: ObraNodo[] }

export type ResultadosBusqueda = {
  atributos: AtributoNodo[]
  obras: ObraNodo[]
  totalObras: number
}

const cliente = () => getPayload({ config })

const imagen = (o: Parameters<typeof imagenDe>[0], t: 'miniatura' | 'ficha'): Imagen | null => {
  const i = imagenDe(o, t)
  return i ? { src: i.src, width: i.width, height: i.height, alt: i.alt } : null
}

function aNodo(o: ObraResumen): ObraNodo | null {
  if (!o.clavePublica) return null
  return {
    id: idObra(o.clavePublica),
    clave: o.clavePublica,
    titulo: o.titulo,
    autor: o.autor ?? '',
    fecha: o.fechaTexto ?? '',
    acervo: etiquetaCortaMuseo(o.museo),
    imagen: imagen(o, 'miniatura'),
  }
}

const nodos = (docs: ObraResumen[]) => docs.flatMap((o) => aNodo(o) ?? [])

async function nombresDeAcervo(): Promise<Map<string, string>> {
  const acervos = await listarAcervos()
  return new Map(acervos.flatMap((a) => a.clavesObras.map((c) => [c, a.nombre] as const)))
}

function whereDecada(d: number): Where {
  return {
    and: [
      { anioInicio: { greater_than_equal: d } },
      { anioInicio: { less_than_equal: d + 9 } },
      {
        or: [
          { anioFin: { exists: false } },
          {
            and: [{ anioFin: { greater_than_equal: d } }, { anioFin: { less_than_equal: d + 9 } }],
          },
        ],
      },
    ],
  }
}

const CAMPO: Record<
  Exclude<TipoAtributo, 'decada'>,
  'autor' | 'tecnica' | 'disciplina' | 'museo'
> = {
  autor: 'autor',
  tecnica: 'tecnica',
  disciplina: 'disciplina',
  acervo: 'museo',
}

// Valores registrados que cuentan como el atributo pedido. Sale de las facetas del catálogo
// (en caché), así la consulta de obras usa el índice del campo con igualdad exacta.
type Resuelto = { atributo: AtributoNodo; where: Where }

async function resolverAtributo(tipo: TipoAtributo, valor: string): Promise<Resuelto | null> {
  if (tipo === 'decada') {
    if (!/^-?\d{1,4}$/.test(valor)) return null
    const d = decadaDe(Number(valor))
    if (d == null || d !== Number(valor)) return null
    const where = whereDecada(d)
    const payload = await cliente()
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { and: [{ publicada: { equals: true } }, where] },
      overrideAccess: false,
    })
    if (!totalDocs) return null
    return {
      atributo: {
        id: idAtributo('decada', String(d)),
        tipo,
        valor: String(d),
        etiqueta: etiquetaDecada(d),
        total: totalDocs,
        enlace: enlaceObras('decada', [String(d)]),
      },
      where,
    }
  }
  if (esDesconocido(valor)) return null
  const f = await facetas()
  const opciones =
    tipo === 'autor'
      ? f.artistas
      : tipo === 'tecnica'
        ? f.tecnicas
        : tipo === 'disciplina'
          ? f.disciplinas
          : f.museos.filter((m) => m.valor === valor.trim())
  let variantes = tipo === 'acervo' ? opciones : variantesDe(opciones, valor)
  if (!variantes.length) {
    // Un valor que aún no está en las facetas (por ejemplo, una obra recién cargada por un
    // script, que no invalida la caché): se busca tal cual, con igualdad exacta.
    const exacto = valor.trim()
    const payload = await cliente()
    const { totalDocs } = await payload.count({
      collection: 'obras',
      where: { and: [{ publicada: { equals: true } }, { [CAMPO[tipo]]: { equals: exacto } }] },
      overrideAccess: false,
    })
    if (!totalDocs) return null
    variantes = [{ valor: exacto, etiqueta: exacto, total: totalDocs }]
  }
  const valores = variantes.map((v) => v.valor)
  // La forma más usada da el nombre; el acervo, su nombre completo.
  const principal = [...variantes].sort((a, b) => b.total - a.total)[0].valor
  const etiqueta =
    tipo === 'acervo'
      ? ((await nombresDeAcervo()).get(principal) ?? nombreMuseo(principal))
      : principal
  return {
    atributo: {
      id: idAtributo(tipo, principal),
      tipo,
      valor: principal,
      etiqueta,
      total: variantes.reduce((n, v) => n + v.total, 0),
      enlace: enlaceObras(tipo, valores),
    },
    where: { [CAMPO[tipo]]: { in: valores } },
  }
}

async function obrasCon(where: Where, limite: number, sinId?: number) {
  const payload = await cliente()
  const and: Where[] = [{ publicada: { equals: true } }, where]
  if (sinId != null) and.push({ id: { not_equals: sinId } })
  const r = await payload.find({
    collection: 'obras',
    where: { and },
    // Primero las que tienen imagen, como en /obras; el id desempata.
    sort: ['-tieneImagen', 'titulo', 'id'],
    limit: limite,
    depth: 1,
    select: SELECT_TARJETA,
    populate: POPULATE_IMAGEN,
    overrideAccess: false,
  })
  return nodos(r.docs)
}

async function armarCentroObra(clave: string): Promise<Centro | null> {
  const obra = await obtener(clave)
  if (!obra?.publicada || !obra.clavePublica) return null
  const base = aNodo(obra)
  if (!base) return null
  const resueltos = await Promise.all(
    relacionesDe(obra).map((r) => resolverAtributo(r.tipo, r.valor)),
  )
  const grupos = await Promise.all(
    resueltos.flatMap((r) =>
      r
        ? [
            obrasCon(r.where, POR_RELACION, obra.id).then((obras) => ({
              atributo: r.atributo,
              obras,
            })),
          ]
        : [],
    ),
  )
  const acervoNombre = (await nombresDeAcervo()).get(obra.museo) ?? nombreMuseo(obra.museo)
  return {
    tipo: 'obra',
    id: base.id,
    obra: { ...base, acervoNombre, imagenGrande: imagen(obra, 'ficha') },
    grupos,
  }
}

async function armarCentroAtributo(tipo: TipoAtributo, valor: string): Promise<Centro | null> {
  const r = await resolverAtributo(tipo, valor)
  if (!r) return null
  return {
    tipo: 'atributo',
    id: r.atributo.id,
    atributo: r.atributo,
    obras: await obrasCon(r.where, POR_ATRIBUTO),
  }
}

export const centroObra = unstable_cache(armarCentroObra, ['conexiones-obra-v1'], {
  tags: [ETIQUETA_OBRAS],
  revalidate: 300,
})

export const centroAtributo = unstable_cache(armarCentroAtributo, ['conexiones-atributo-v1'], {
  tags: [ETIQUETA_OBRAS],
  revalidate: 300,
})

export function centroDe(p: PedidoCentro): Promise<Centro | null> {
  return p.tipo === 'obra' ? centroObra(p.clave) : centroAtributo(p.relacion, p.valor)
}

export const claveInicial = unstable_cache(
  async (): Promise<string | null> => {
    const payload = await cliente()
    const conImagen: Where[] = [{ publicada: { equals: true } }, { tieneImagen: { equals: true } }]
    const preferida = await payload.find({
      collection: 'obras',
      where: { and: [...conImagen, { clavePublica: { equals: CLAVE_INICIAL } }] },
      limit: 1,
      depth: 0,
      select: { clavePublica: true },
      overrideAccess: false,
    })
    if (preferida.docs[0]?.clavePublica) return preferida.docs[0].clavePublica
    const primera = await payload.find({
      collection: 'obras',
      where: { and: conImagen },
      sort: 'id',
      limit: 1,
      depth: 0,
      select: { clavePublica: true },
      overrideAccess: false,
    })
    return primera.docs[0]?.clavePublica ?? null
  },
  ['conexiones-inicial-v1'],
  { tags: [ETIQUETA_OBRAS], revalidate: 300 },
)

// Buscador del encabezado: obras con la misma búsqueda de /obras (título, autor, técnica y
// clave) y atributos del catálogo cuyo nombre contiene todas las palabras.
async function armarBusqueda(q: string): Promise<ResultadosBusqueda> {
  const texto = q.trim().slice(0, 120)
  const terminos = claveDeValor(texto).split(' ').filter(Boolean)
  if (!terminos.length) return { atributos: [], obras: [], totalObras: 0 }
  const [obras, f, acervos] = await Promise.all([
    buscar({ ...leerFiltros({}), q: texto }),
    facetas(),
    nombresDeAcervo(),
  ])
  const consulta = terminos.join(' ')
  const coincide = (t: string) => terminos.every((p) => claveDeValor(t).includes(p))
  const rango = (t: string) => {
    const c = claveDeValor(t)
    return c === consulta ? 0 : c.startsWith(consulta) ? 1 : c.includes(consulta) ? 2 : 3
  }
  const candidatos: AtributoNodo[] = []
  for (const [tipo, opciones] of [
    ['autor', f.artistas],
    ['tecnica', f.tecnicas],
    ['disciplina', f.disciplinas],
  ] as const) {
    // Las variantes de un mismo valor ("Óleo sobre tela" y "oleo sobre tela") van juntas.
    // La forma más usada da el nombre, como en resolverAtributo.
    const porClave = new Map<
      string,
      { valor: string; mayor: number; total: number; valores: string[] }
    >()
    for (const o of opciones) {
      if (esDesconocido(o.valor) || !coincide(o.valor)) continue
      const k = claveDeValor(o.valor)
      const g = porClave.get(k) ?? { valor: o.valor, mayor: 0, total: 0, valores: [] }
      g.valores.push(o.valor)
      g.total += o.total
      if (o.total > g.mayor) Object.assign(g, { valor: o.valor, mayor: o.total })
      porClave.set(k, g)
    }
    for (const g of porClave.values()) {
      candidatos.push({
        id: idAtributo(tipo, g.valor),
        tipo,
        valor: g.valor,
        etiqueta: g.valor,
        total: g.total,
        enlace: enlaceObras(tipo, g.valores),
      })
    }
  }
  for (const m of f.museos) {
    const nombre = acervos.get(m.valor) ?? nombreMuseo(m.valor)
    if (!coincide(`${m.valor} ${nombre}`)) continue
    candidatos.push({
      id: idAtributo('acervo', m.valor),
      tipo: 'acervo',
      valor: m.valor,
      etiqueta: nombre,
      total: m.total,
      enlace: enlaceObras('acervo', [m.valor]),
    })
  }
  const atributos = candidatos
    .sort(
      (a, b) =>
        rango(a.etiqueta) - rango(b.etiqueta) ||
        b.total - a.total ||
        a.etiqueta.localeCompare(b.etiqueta, 'es'),
    )
    .slice(0, ATRIBUTOS_EN_BUSQUEDA)
  return {
    atributos,
    obras: nodos(obras.docs).slice(0, EN_BUSQUEDA),
    totalObras: obras.totalDocs,
  }
}

export const buscarCentros = unstable_cache(armarBusqueda, ['conexiones-busqueda-v1'], {
  tags: [ETIQUETA_OBRAS],
  revalidate: 300,
})
