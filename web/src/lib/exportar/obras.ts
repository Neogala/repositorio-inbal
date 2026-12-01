// Columnas y filas de la exportación de fichas de obra desde el panel (INBAL-327).
//
// Las columnas de datos salen de la plantilla de carga (COLUMNAS_CARGA), con el mismo
// encabezado y en el mismo orden: el archivo exportado se puede volver a cargar sin tocarlo y
// un campo nuevo de la plantilla aparece aquí solo. Las demás columnas son de consulta (ID del
// registro, estado editorial, fechas, claves de catálogo...): la carga no las lee.
// Funciones puras; las usan el servidor (para armar cada lote) y las pruebas.
import { CATALOGOS, SLUGS_CATALOGO, type CatalogoSlug } from '../catalogos'
import { COLUMNAS_CARGA, type CampoCarga } from '../importar/plantilla-obras'
import { MUSEOS } from '../museos'
import { hojaNotas, type ColumnaLibro, type HojaLibro, type Valor } from './libro'
import type { Incidencia, Lote } from './partes'

type Termino = {
  id: number
  nombre?: string | null
  clave?: string | null
  activo?: boolean | null
}
type MediaObra = {
  id: number
  filename?: string | null
  url?: string | null
  alt?: string | null
  width?: number | null
  height?: number | null
  mimeType?: string | null
  privada?: boolean | null
}

// Obra leída con depth 1 (catálogos e imágenes como objetos).
export type ObraExport = {
  id: number
  sigropam?: string | null
  clavePublica?: string | null
  titulo?: string | null
  museo?: string | null
  publicada?: boolean | null
  revision?: string | null
  derechos?: string | null
  fechaTexto?: string | null
  anioInicio?: number | null
  anioFin?: number | null
  video?: string | null
  imagen?: MediaObra | number | null
  galeria?: (MediaObra | number)[] | null
  createdAt?: string | null
  updatedAt?: string | null
  [campo: string]: unknown
}

const DERECHOS: Record<string, string> = {
  libre: 'Libre / dominio público',
  autorizada: 'Uso autorizado',
  restringida: 'Restringida (no mostrar imagen)',
  'por-confirmar': 'Por confirmar',
}

// Estado editorial de la ficha según su publicación y su revisión.
export function estadoEditorial(o: Pick<ObraExport, 'publicada' | 'revision'>): string {
  if (o.revision === 'enviada')
    return o.publicada ? 'Publicada, con cambios en revisión' : 'En revisión'
  if (o.revision === 'rechazada') return 'Devuelta con observaciones'
  if (o.publicada) return 'Publicada'
  if (o.revision === 'aprobada') return 'Aprobada sin publicar'
  return 'Oculta (borrador)'
}

const comoTermino = (v: unknown): Termino | null =>
  v && typeof v === 'object' && 'id' in v ? (v as Termino) : null

const comoMedia = (v: unknown): MediaObra | null =>
  v && typeof v === 'object' && 'id' in v ? (v as MediaObra) : null

const CATALOGO_DE_CAMPO = Object.fromEntries(
  SLUGS_CATALOGO.map((slug) => [CATALOGOS[slug].campoObra, slug]),
) as Record<string, CatalogoSlug>

// Valor de cada columna de la plantilla. Un campo sin regla propia se lee de la obra con el
// mismo nombre.
const VALOR_PLANTILLA: Partial<Record<CampoCarga, (o: ObraExport) => Valor>> = {
  fecha: (o) => o.fechaTexto,
  acervo: (o) => o.museo,
  // La medida en formato SIGROPAM no se guarda tal cual: la ficha ya trae Dimensiones. Vacía,
  // la carga no recalcula las medidas de la obra.
  medida: () => null,
}

function valorPlantilla(campo: CampoCarga, o: ObraExport): Valor {
  const regla = VALOR_PLANTILLA[campo]
  if (regla) return regla(o)
  const slug = CATALOGO_DE_CAMPO[campo]
  if (slug) {
    // El nombre del término ligado; si la obra aún no está ligada al catálogo, su texto.
    const t = comoTermino(o[`${campo}Cat`])
    return t?.nombre ?? ((o[campo] as Valor) || null)
  }
  const v = o[campo]
  return typeof v === 'string' || typeof v === 'number' ? v : null
}

const fechaHora = (iso?: string | null) => {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  // 12/11/2026 17:05, en la hora del centro de México.
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(d)
    .replace(',', '')
}

export const nombreAcervo = (clave?: string | null) =>
  MUSEOS.find((m) => m.value === clave)?.label ?? clave ?? null

const imagenesDe = (o: ObraExport) =>
  [o.imagen, ...(o.galeria ?? [])].map(comoMedia).filter((m): m is MediaObra => Boolean(m))

// Columnas de la hoja Obras (sin la de miniaturas, que agrega el libro).
export function columnasObras(): ColumnaLibro[] {
  const plantilla: ColumnaLibro[] = COLUMNAS_CARGA.map((c) => ({
    clave: c.campo,
    encabezado: c.encabezado,
    ancho:
      c.campo === 'titulo' || c.campo === 'descripcion' || c.campo === 'observaciones'
        ? 40
        : undefined,
    largo: ['descripcion', 'observaciones', 'localizacion'].includes(c.campo),
    // Los años son columnas de la plantilla (INBAL-18): salen como número y se vuelven a leer.
    numero: c.campo === 'anioInicio' || c.campo === 'anioFin' ? true : undefined,
    nota:
      c.campo === 'medida'
        ? 'Se deja vacía: las medidas de la ficha van en Dimensiones.'
        : undefined,
  }))
  const catalogos: ColumnaLibro[] = SLUGS_CATALOGO.map((slug) => ({
    clave: `clave_${slug}`,
    encabezado: `Clave de ${CATALOGOS[slug].singular.toLowerCase()}`,
    consulta: true,
    nota: 'Identificador del término en su catálogo. La carga reconoce el término por su nombre.',
  }))
  return [
    {
      clave: 'id',
      encabezado: 'ID del registro',
      consulta: true,
      nota: 'Identificador de la ficha en el panel. Al cargar el archivo, la obra se reconoce por su No. SIGROPAM o, si no tiene, por su No. de Pago en Especie.',
    },
    ...plantilla,
    { clave: 'acervoNombre', encabezado: 'Nombre del acervo', consulta: true, ancho: 36 },
    { clave: 'estado', encabezado: 'Estado editorial', consulta: true, ancho: 24 },
    { clave: 'publicada', encabezado: 'Publicada en el sitio', consulta: true },
    { clave: 'derechos', encabezado: 'Derechos de imagen', consulta: true, ancho: 28 },
    ...catalogos,
    {
      clave: 'inactivos',
      encabezado: 'Términos inactivos',
      consulta: true,
      ancho: 36,
      largo: true,
      nota: 'Términos del catálogo que esta obra conserva aunque ya estén desactivados. Se pueden volver a cargar en esta obra, no asignar a otras.',
    },
    { clave: 'video', encabezado: 'Video', consulta: true },
    {
      clave: 'imagenes',
      encabezado: 'Imágenes',
      consulta: true,
      numero: true,
      nota: 'Detalle en la hoja Imágenes.',
    },
    { clave: 'creada', encabezado: 'Fecha de creación del registro', consulta: true, ancho: 20 },
    { clave: 'modificada', encabezado: 'Última modificación', consulta: true, ancho: 20 },
  ]
}

export function filaObra(o: ObraExport): Record<string, Valor> {
  const fila: Record<string, Valor> = { id: String(o.id) }
  for (const c of COLUMNAS_CARGA) fila[c.campo] = valorPlantilla(c.campo, o)
  const inactivos: string[] = []
  for (const slug of SLUGS_CATALOGO) {
    const { campoObra, singular } = CATALOGOS[slug]
    const t = comoTermino(o[`${campoObra}Cat`])
    fila[`clave_${slug}`] = t?.clave ?? null
    if (t && t.activo === false) inactivos.push(`${singular}: ${t.nombre ?? t.clave ?? t.id}`)
  }
  return {
    ...fila,
    sigropam: o.sigropam ?? null,
    acervoNombre: nombreAcervo(o.museo),
    estado: estadoEditorial(o),
    publicada: o.publicada ? 'Sí' : 'No',
    derechos: DERECHOS[o.derechos ?? ''] ?? o.derechos ?? null,
    inactivos: inactivos.join('\n') || null,
    anioInicio: o.anioInicio ?? null,
    anioFin: o.anioFin ?? null,
    video: o.video ?? null,
    imagenes: imagenesDe(o).length,
    creada: fechaHora(o.createdAt),
    modificada: fechaHora(o.updatedAt),
  }
}

export const COLUMNAS_IMAGENES: ColumnaLibro[] = [
  { clave: 'obra', encabezado: 'ID del registro' },
  { clave: 'sigropam', encabezado: 'No. SIGROPAM o de Pago en Especie' },
  { clave: 'titulo', encabezado: 'Título', ancho: 36 },
  { clave: 'orden', encabezado: 'Orden', numero: true },
  { clave: 'principal', encabezado: 'Principal' },
  { clave: 'archivo', encabezado: 'Archivo', ancho: 36 },
  { clave: 'url', encabezado: 'URL', ancho: 60 },
  { clave: 'alt', encabezado: 'Texto alternativo', ancho: 40, largo: true },
  { clave: 'ancho', encabezado: 'Ancho (px)', numero: true },
  { clave: 'alto', encabezado: 'Alto (px)', numero: true },
  { clave: 'tipo', encabezado: 'Formato' },
  { clave: 'publica', encabezado: 'Visible en el sitio' },
  { clave: 'media', encabezado: 'ID de la imagen' },
]

// Una fila por imagen: la principal primero y luego la galería, en su orden. La URL es la
// liga permanente del panel, sin tokens ni firmas: quien la abre necesita su propia sesión
// si la imagen es privada.
export function filasImagenes(o: ObraExport, sitio: string): Record<string, Valor>[] {
  const principal = comoMedia(o.imagen)
  return imagenesDe(o).map((m, i) => ({
    obra: String(o.id),
    // Sin No. SIGROPAM, la clave de la obra: su No. de Pago en Especie (INBAL-330).
    sigropam: o.sigropam || o.clavePublica || null,
    titulo: o.titulo ?? null,
    orden: i + 1,
    principal: principal && i === 0 ? 'Sí' : 'No',
    archivo: m.filename ?? null,
    url: m.url ? new URL(m.url, sitio).toString() : null,
    alt: m.alt ?? null,
    ancho: m.width ?? null,
    alto: m.height ?? null,
    tipo: m.mimeType ?? null,
    publica: m.privada ? 'No' : 'Sí',
    media: String(m.id),
  }))
}

export const COLUMNAS_INCIDENCIAS: ColumnaLibro[] = [
  { clave: 'sigropam', encabezado: 'No. SIGROPAM o de Pago en Especie' },
  { clave: 'titulo', encabezado: 'Título', ancho: 40 },
  { clave: 'motivo', encabezado: 'Incidencia', ancho: 90, largo: true },
]

export const hojaIncidencias = (incidencias: Incidencia[]): HojaLibro => ({
  nombre: 'Incidencias',
  columnas: COLUMNAS_INCIDENCIAS,
  filas: incidencias.map((i) => ({ sigropam: i.sigropam, titulo: i.titulo, motivo: i.motivo })),
})

// Hojas de un archivo de la exportación del panel con los lotes de esa parte.
export function hojasPanel(
  lotes: Lote[],
  o: { miniaturas: boolean; notas: [string, Valor][] },
): HojaLibro[] {
  const obras = lotes.flatMap((l) => l.obras)
  const incidencias = lotes.flatMap((l) => l.incidencias ?? [])
  return [
    {
      nombre: 'Obras',
      columnas: columnasObras(),
      filas: obras,
      ...(o.miniaturas
        ? {
            miniaturas: {
              encabezado: 'Miniatura',
              nota: 'Imagen principal reducida, solo de referencia. La carga de Excel no reemplaza imágenes con ella.',
              lista: lotes.flatMap((l) => l.miniaturas ?? l.obras.map(() => null)),
            },
          }
        : {}),
    },
    {
      nombre: 'Imágenes',
      columnas: COLUMNAS_IMAGENES,
      filas: lotes.flatMap((l) => l.imagenes ?? []),
    },
    ...(incidencias.length ? [hojaIncidencias(incidencias)] : []),
    hojaNotas([
      ...o.notas,
      ['Fichas en este archivo', obras.length],
      [
        'Incidencias',
        incidencias.length ? `${incidencias.length}; detalle en la hoja Incidencias.` : 'Ninguna',
      ],
      [
        'Hojas y columnas',
        'Obras se puede volver a cargar en Importar Excel: las columnas con encabezado verde son las de la plantilla; las grises son solo de consulta y la carga no las lee. Imágenes, Incidencias y Acerca de son solo de consulta. Las miniaturas son una referencia y nunca sustituyen las imágenes de las obras.',
      ],
    ]),
  ]
}
