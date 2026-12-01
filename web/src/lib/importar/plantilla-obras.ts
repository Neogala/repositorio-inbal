// Columnas de la carga de obras por Excel desde el panel (INBAL-294). Funciones puras: las
// usan el navegador (leer el archivo), el servidor (validar) y la plantilla descargable.
// Los nombres de SIGROPAM (COLUMNAS) se aceptan como alias: un Excel exportado de SIGROPAM
// también sirve.
import type { CellValue } from 'exceljs'

import { normalizar } from '../normalizar'
import { EJEMPLO_PAGO_ESPECIE } from '../pago-especie'
import { COLUMNAS, COLUMNAS_OPCIONALES } from './sigropam'

export type CampoCarga =
  | keyof typeof COLUMNAS
  | keyof typeof COLUMNAS_OPCIONALES
  | 'periodo'
  | 'dimensiones'
  | 'autorVida'
  | 'descripcion'
  | 'fondo'
  | 'anioInicio'
  | 'anioFin'

export type ColumnaCarga = {
  campo: CampoCarga
  encabezado: string
  alias: string[]
  obligatoria: boolean
  formato: string
  ejemplo: string
}

// En el orden de la plantilla, que sigue al de la ficha de obra.
export const COLUMNAS_CARGA: ColumnaCarga[] = [
  {
    campo: 'sigropam',
    encabezado: 'No. SIGROPAM',
    alias: [COLUMNAS.sigropam, 'SIGROPAM', 'No SIGROPAM', 'ID SIGROPAM'],
    // La columna va siempre; la celda puede quedar vacía en una obra de Pago en Especie sin
    // No. SIGROPAM, que se reconoce por su No. de Pago en Especie (INBAL-330).
    obligatoria: true,
    formato:
      'Solo números. Es la llave de la obra: si ya existe, se actualiza; si no, se crea. Si la obra es de Pago en Especie y no tiene No. SIGROPAM, deja la celda vacía y escribe su No. de Pago en Especie.',
    ejemplo: '67575',
  },
  {
    // INBAL-330: aparte del No. SIGROPAM; no lo sustituye.
    campo: 'pagoEspecie',
    encabezado: COLUMNAS_OPCIONALES.pagoEspecie,
    alias: ['No. Pago en Especie', 'Pago en Especie', 'No de Pago en Especie'],
    obligatoria: false,
    formato: `Solo para obras de Pago en Especie: PE- y cinco dígitos, con sus ceros (${EJEMPLO_PAGO_ESPECIE}). Obligatorio si la obra no tiene No. SIGROPAM: entonces es su llave. Si la obra no es de Pago en Especie, déjala vacía.`,
    ejemplo: EJEMPLO_PAGO_ESPECIE,
  },
  {
    campo: 'titulo',
    encabezado: 'Título',
    alias: [COLUMNAS.titulo],
    obligatoria: true,
    formato: 'Texto.',
    ejemplo: 'Paisaje con volcán',
  },
  {
    campo: 'autor',
    encabezado: 'Autor',
    alias: [COLUMNAS.autor],
    obligatoria: true,
    formato:
      'Nombre como está en el catálogo de Autores (hoja Autores), por ejemplo "Izquierdo, María". También se acepta el formato de SIGROPAM "APELLIDO, NOMBRE, 1902-1955".',
    ejemplo: 'Izquierdo, María',
  },
  {
    campo: 'fecha',
    encabezado: 'Fecha de creación',
    alias: [COLUMNAS.fecha, 'Fecha obra'],
    obligatoria: true,
    formato: 'Año, rango, "ca." o siglo. Si no tiene fecha escribe S/F.',
    ejemplo: 'ca. 1940',
  },
  // INBAL-18: la base final trae los años ya separados. Si vienen, mandan sobre lo que se
  // lee de la fecha (ordenar y filtrar por año); si no, se sacan de la fecha como antes.
  {
    campo: 'anioInicio',
    encabezado: 'Año inicial',
    alias: ['AÑO_INICIO_OBRA', 'Año de inicio', 'Año inicio'],
    obligatoria: false,
    formato: 'Número de cuatro dígitos. Si se deja vacío se toma de la fecha de creación.',
    ejemplo: '1939',
  },
  {
    campo: 'anioFin',
    encabezado: 'Año final',
    alias: ['AÑO_FIN_OBRA', 'Año de fin', 'Año fin'],
    obligatoria: false,
    formato:
      'Número de cuatro dígitos, igual o mayor que el año inicial. Vacío: se toma de la fecha.',
    ejemplo: '1940',
  },
  {
    campo: 'periodo',
    encabezado: 'Periodo',
    alias: [],
    obligatoria: false,
    formato: 'Un valor de la hoja Periodos.',
    ejemplo: '',
  },
  {
    campo: 'tecnica',
    encabezado: 'Técnica',
    alias: [COLUMNAS.tecnica],
    obligatoria: true,
    formato: 'Un valor de la hoja Técnicas. "Óleo/tela" se lee como "Óleo sobre tela".',
    ejemplo: 'Óleo sobre tela',
  },
  {
    campo: 'disciplina',
    encabezado: 'Disciplina',
    alias: [COLUMNAS.disciplina, 'Tipo de obra'],
    obligatoria: true,
    formato: 'Un valor de la hoja Disciplinas.',
    ejemplo: 'Pintura',
  },
  {
    campo: 'acervo',
    encabezado: 'Acervo',
    alias: [COLUMNAS.acervo, 'Museo'],
    obligatoria: true,
    formato: 'Clave o nombre de la hoja Acervos. Solo el acervo asignado a tu usuario.',
    ejemplo: 'MAM',
  },
  {
    campo: 'dimensiones',
    encabezado: 'Dimensiones',
    alias: [],
    obligatoria: false,
    formato: 'Texto libre como se mostrará en la ficha.',
    ejemplo: '39.5 × 48 cm',
  },
  {
    campo: 'medida',
    encabezado: 'Medida',
    alias: [COLUMNAS.medida],
    obligatoria: false,
    formato:
      'Formato de SIGROPAM ("Obra Alto 39.5 CM Obra Ancho 48 CM"). Si no hay Dimensiones, de aquí se escriben.',
    ejemplo: '',
  },
  {
    campo: 'autorVida',
    encabezado: 'Vida del autor',
    alias: ['Vida autor'],
    obligatoria: false,
    formato: 'Texto, como se mostrará junto al nombre.',
    ejemplo: '1902 – 1955',
  },
  {
    campo: 'descripcion',
    encabezado: 'Descripción pública',
    alias: ['Descripción'],
    obligatoria: false,
    formato: 'Texto breve que se muestra en la ficha del sitio.',
    ejemplo: '',
  },
  {
    campo: 'fondo',
    encabezado: 'Fondo o colección',
    alias: ['Fondo'],
    obligatoria: false,
    formato: 'Texto.',
    ejemplo: '',
  },
  {
    campo: 'localizacion',
    encabezado: 'Localización',
    alias: [COLUMNAS.localizacion],
    obligatoria: false,
    formato: 'Interna, no se publica.',
    ejemplo: '',
  },
  {
    campo: 'observaciones',
    encabezado: 'Observaciones',
    alias: [COLUMNAS.observaciones],
    obligatoria: false,
    formato: 'Interna, no se publica.',
    ejemplo: '',
  },
]

export const OBLIGATORIAS = COLUMNAS_CARGA.filter((c) => c.obligatoria).map((c) => c.campo)

// Límites de la carga. El archivo se lee en el navegador y viaja en lotes, así que el
// límite de 4.5 MB por petición de Vercel no aplica al archivo completo.
export const MAX_FILAS_CARGA = 60_000
export const MAX_ARCHIVO_CARGA_MB = 40
export const LOTE_VALIDAR = 500
export const LOTE_APLICAR = 50

export const encabezadoDe = (campo: string) =>
  COLUMNAS_CARGA.find((c) => c.campo === campo)?.encabezado ?? campo

// Encabezado sin acentos, mayúsculas ni guiones bajos: la base final del INBAL escribe
// "ID_SIGROPAM", "VIDA_AUTOR" o "FECHA_OBRA".
export const normalizarEncabezado = (texto: string) => normalizar(texto.replace(/_/g, ' '))

const nombres = new Map<string, CampoCarga>()
for (const c of COLUMNAS_CARGA)
  for (const n of [c.encabezado, ...c.alias]) nombres.set(normalizarEncabezado(n), c.campo)

export type Mapeo = {
  // Campo -> posición (desde 0) de la columna en la fila de encabezados.
  indices: Partial<Record<CampoCarga, number>>
  faltan: string[]
  repetidas: string[]
  ignoradas: string[]
}

export function mapearEncabezados(encabezados: unknown[]): Mapeo {
  const indices: Mapeo['indices'] = {}
  const repetidas: string[] = []
  const ignoradas: string[] = []
  encabezados.forEach((e, i) => {
    const texto = String(e ?? '').trim()
    if (!texto) return
    const campo = nombres.get(normalizarEncabezado(texto))
    if (!campo) ignoradas.push(texto)
    else if (indices[campo] != null) repetidas.push(texto)
    else indices[campo] = i
  })
  const faltan = OBLIGATORIAS.filter((c) => indices[c] == null).map(encabezadoDe)
  return { indices, faltan, repetidas, ignoradas }
}

// La fila de encabezados es la primera, entre las 10 de arriba, que trae el No. SIGROPAM.
export function filaDeEncabezados(filas: unknown[][]): number {
  return filas
    .slice(0, 10)
    .findIndex((f) =>
      f.some((v) => nombres.get(normalizarEncabezado(String(v ?? ''))) === 'sigropam'),
    )
}

// Valor de una celda de exceljs como texto o número. Las fechas como día/mes/año.
export function valorCelda(v: CellValue): string | number {
  if (v == null) return ''
  if (v instanceof Date) {
    const d = String(v.getUTCDate()).padStart(2, '0')
    const m = String(v.getUTCMonth() + 1).padStart(2, '0')
    return `${d}/${m}/${v.getUTCFullYear()}`
  }
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('')
    if ('result' in v) return valorCelda(v.result as CellValue)
    if ('text' in v) return String(v.text)
    return ''
  }
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  return v
}

// Letra de Excel de una columna contada desde 0: 0 -> A, 25 -> Z, 26 -> AA.
export function letraColumna(i: number): string {
  let n = i + 1
  let letra = ''
  while (n > 0) {
    const r = (n - 1) % 26
    letra = String.fromCharCode(65 + r) + letra
    n = Math.floor((n - 1) / 26)
  }
  return letra
}

// Pone la celda (por ejemplo "D5") a cada problema de una fila, según el orden de columnas.
export function ubicarProblemas<T extends { campo?: string }>(
  problemas: T[] | null | undefined,
  fila: number,
  indices: Mapeo['indices'],
): (T & { celda?: string })[] | null {
  if (!problemas?.length) return null
  return problemas.map((p) => {
    const i = p.campo ? indices[p.campo as CampoCarga] : undefined
    return i == null ? p : { ...p, celda: `${letraColumna(i)}${fila}` }
  })
}

// Fila del archivo como objeto { campo: valor } según el mapeo de encabezados.
export function filaComoObjeto(celdas: unknown[], indices: Mapeo['indices']) {
  const datos: Partial<Record<CampoCarga, unknown>> = {}
  for (const [campo, i] of Object.entries(indices))
    datos[campo as CampoCarga] = celdas[i as number] ?? ''
  return datos
}
