// Reglas de la carga de obras por Excel desde el panel (INBAL-294): validar una fila,
// resolverla contra los catálogos y decidir si crea, actualiza o no cambia nada. Sin base
// de datos, para probarlas; el endpoint (endpoints/importar-obras.ts) pone los datos.
// La lectura de cada campo (fecha, medidas, acervo, autor) es la del importador de
// terminal: normalizarFila de sigropam.ts.
import { etiquetaObra } from '../campos-obra'
import { CATALOGOS, type CatalogoSlug } from '../catalogos'
import { textoMedidas } from '../medidas'
import { normalizar } from '../normalizar'
import { esPagoEspecie } from '../clave-obra'
import { normalizarPagoEspecie } from '../pago-especie'
import { encabezadoDe, type CampoCarga } from './plantilla-obras'
import { leerAutor, normalizarFila, normalizarTecnica } from './sigropam'

export type Termino = { id: number; nombre: string; activo: boolean }
export type IndiceCatalogo = Map<string, Termino>
export type Catalogos = Record<CatalogoSlug, IndiceCatalogo>

// Un problema de una celda: la columna (y su campo, para ubicar la letra de la celda), qué
// está mal, el valor que se rechazó y cómo corregirlo.
export type Problema = {
  columna: string
  mensaje: string
  campo?: string
  valor?: string
  ayuda?: string
  // Letra y fila de la celda en la hoja (la pone el endpoint, que conoce el orden de columnas).
  celda?: string
}

// Índice por nombre y variantes sin acentos ni mayúsculas. El nombre manda sobre una variante
// igual de otro término; entre repetidos queda el activo.
export function indiceCatalogo(
  filas: { id: number; nombre: string; activo: boolean | null; variante?: string | null }[],
): IndiceCatalogo {
  const indice: IndiceCatalogo = new Map()
  const poner = (texto: string, t: Termino) => {
    const k = normalizar(texto)
    const previo = indice.get(k)
    if (k && (!previo || (!previo.activo && t.activo))) indice.set(k, t)
  }
  const terminos = new Map<number, Termino>()
  for (const f of filas)
    terminos.set(f.id, { id: f.id, nombre: f.nombre, activo: f.activo !== false })
  for (const t of terminos.values()) poner(t.nombre, t)
  for (const f of filas) {
    if (!f.variante) continue
    const k = normalizar(f.variante)
    if (!indice.has(k)) indice.set(k, terminos.get(f.id)!)
  }
  return indice
}

// Términos del catálogo que se parecen a lo escrito, para sugerirlos cuando no hay coincidencia
// exacta. Compara por trigramas (y con las palabras ordenadas, para "María Izquierdo" contra
// "Izquierdo, María"); solo sugiere: nunca elige ni crea un término.
const trigramas = (s: string) => {
  const t = `  ${s} `
  const r = new Set<string>()
  for (let i = 0; i < t.length - 2; i++) r.add(t.slice(i, i + 3))
  return r
}
const parecido = (a: string, b: string) => {
  const x = trigramas(a)
  const y = trigramas(b)
  let comunes = 0
  for (const g of x) if (y.has(g)) comunes++
  return (2 * comunes) / (x.size + y.size)
}
const palabras = (s: string) =>
  s
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ')

export function sugerencias(indice: IndiceCatalogo, valor: string, max = 3): string[] {
  const v = normalizar(valor)
  if (!v) return []
  const vp = palabras(v)
  const mejor = new Map<number, { nombre: string; puntos: number }>()
  for (const [clave, t] of indice) {
    if (!t.activo) continue
    const puntos = Math.max(parecido(v, clave), parecido(vp, palabras(clave)))
    if (puntos > (mejor.get(t.id)?.puntos ?? 0)) mejor.set(t.id, { nombre: t.nombre, puntos })
  }
  return [...mejor.values()]
    .filter((m) => m.puntos >= 0.45)
    .sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, max)
    .map((m) => m.nombre)
}

// INBAL-356: la base final no trae columna de periodo, pero su fecha a veces es justo un
// periodo del catálogo ("Siglo XIX", "Novohispano", "ca. Finales del siglo XVII"). Solo esa
// coincidencia exacta: un año suelto (1965) no se convierte en siglo, la clasificación es
// del INBAL. Inactivo no cuenta.
export function periodoDeFecha(
  fecha: string | null | undefined,
  periodos: IndiceCatalogo,
): Termino | null {
  const t = normalizar(String(fecha ?? '')).replace(/^ca\.?\s*/, '')
  const termino = t ? periodos.get(t) : undefined
  return termino?.activo ? termino : null
}

const buscar = (indice: IndiceCatalogo, candidatos: string[]) => {
  for (const c of candidatos) {
    const t = indice.get(normalizar(c))
    if (t) return t
  }
  return null
}

// SIGROPAM escribe "APELLIDO, NOMBRE, 1883-1949"; el catálogo, "Apellido, Nombre".
// La base final a veces completa el nombre entre paréntesis ("Garcés, L. (Luis)") y el
// catálogo lo tiene sin él ("Garcés, L."): se busca también sin el paréntesis final.
const candidatosAutor = (v: string) => {
  const sinVida = v.replace(/,\s*[\d\s¿?.-]*$/, '').trim()
  const sinParentesis = sinVida.replace(/\s*\([^()]*\)$/, '').trim()
  return [v, sinVida, sinParentesis, leerAutor(v).nombre]
}

const texto = (v: unknown) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()

// Lo que una fila escribe en la obra. Las celdas vacías no cambian nada en una obra que ya
// existe: para borrar un dato se hace en su ficha.
export type DatosObra = Record<string, unknown>

// `clave` identifica la fila y la obra (INBAL-330): el No. SIGROPAM o, en una obra de Pago en
// Especie sin él, su No. de Pago en Especie. Con ella se reconoce la obra al volver a cargar.
export type FilaPreparada =
  | { tipo: 'error'; clave: string; titulo: string; errores: Problema[] }
  | { tipo: 'omitida'; clave: string; titulo: string; motivo: string }
  | {
      tipo: 'valida'
      clave: string
      titulo: string
      museo: string
      datos: DatosObra
      // Solo para una obra nueva.
      alta: DatosObra
      // Términos inactivos: valen solo si la obra ya los tiene.
      inactivos: { campo: string; termino: Termino }[]
      avisos: Problema[]
    }

const CAMPO_CATALOGO: Record<'autor' | 'tecnica' | 'disciplina' | 'periodo', CatalogoSlug> = {
  autor: 'autores',
  tecnica: 'tecnicas',
  disciplina: 'disciplinas',
  periodo: 'periodos',
}

export function prepararFila(
  cruda: Partial<Record<CampoCarga, unknown>>,
  catalogos: Catalogos,
  puedeAcervo: (museo: string) => boolean,
  hoy = new Date(),
): FilaPreparada {
  const valor = (c: CampoCarga) => texto(cruda[c])
  const clave =
    valor('sigropam').replace(/\.0$/, '') || normalizarPagoEspecie(cruda.pagoEspecie) || ''
  const titulo = valor('titulo')
  const errores: Problema[] = []
  const error = (campo: CampoCarga, mensaje: string, ayuda = AYUDA[campo]) =>
    errores.push({
      columna: encabezadoDe(campo),
      campo,
      mensaje,
      ...(valor(campo) ? { valor: valor(campo) } : {}),
      ...(ayuda ? { ayuda } : {}),
    })

  // Las reglas del importador de terminal; sus errores llegan por campo.
  // La base final trae la vida del autor en su propia columna ("1900-1990") y el autor sin
  // ella ("Aguirre, Ignacio"). Se juntan como los escribe SIGROPAM para que el año de muerte
  // cuente en los derechos (vida más 100 años).
  const autorConVida =
    valor('autorVida') && valor('autor').split(',').length === 2
      ? `${valor('autor')}, ${valor('autorVida')}`
      : cruda.autor
  const r = normalizarFila(
    {
      sigropam: cruda.sigropam,
      titulo: cruda.titulo,
      autor: autorConVida,
      fecha: cruda.fecha,
      tecnica: cruda.tecnica,
      medida: cruda.medida,
      localizacion: cruda.localizacion,
      disciplina: cruda.disciplina,
      acervo: cruda.acervo,
      observaciones: cruda.observaciones,
      pagoEspecie: cruda.pagoEspecie,
    },
    hoy,
  )
  if (r.estado === 'descartada') return { tipo: 'omitida', clave, titulo, motivo: r.motivo }
  if (r.estado === 'error') for (const e of r.errores) error(e.campo as CampoCarga, e.mensaje)

  if (!valor('fecha')) error('fecha', 'Falta la fecha de creación.')

  const datos: DatosObra = {}
  const inactivos: { campo: string; termino: Termino }[] = []
  for (const [campo, slug] of Object.entries(CAMPO_CATALOGO) as [
    keyof typeof CAMPO_CATALOGO,
    CatalogoSlug,
  ][]) {
    const v = valor(campo)
    if (!v) {
      if (campo !== 'periodo' && campo !== 'autor')
        error(
          campo,
          `Falta ${articulo(slug)}.`,
          `Escribe un valor de la hoja ${CATALOGOS[slug].plural} de la plantilla.`,
        )
      continue
    }
    // Varios autores en una celda, separados por ";" (así los trae la base final, INBAL-18):
    // cada uno debe estar en el catálogo. La obra guarda los nombres del catálogo juntos y
    // queda sin liga, porque la relación admite un solo término.
    const partes = campo === 'autor' ? v.split(';').map(texto).filter(Boolean) : []
    if (partes.length > 1) {
      const terminos = partes.map((p) => buscar(catalogos[slug], candidatosAutor(p)))
      const faltan = partes.filter((_, i) => !terminos[i])
      if (faltan.length) {
        const parecidos = faltan.flatMap((p) => sugerencias(catalogos[slug], candidatosAutor(p)[1]))
        error(
          campo,
          `${faltan.map((p) => `"${p}"`).join(', ')} no ${faltan.length > 1 ? 'están' : 'está'} en el catálogo de Autores.`,
          (parecidos.length
            ? `Coincidencias parecidas en el catálogo de Autores: ${parecidos.map((p) => `"${p}"`).join(', ')}. `
            : '') +
            'Separa los autores con punto y coma y escribe cada uno como aparece en la hoja Autores de la plantilla. La carga no crea términos nuevos.',
        )
        continue
      }
      for (const t of terminos) if (!t!.activo) inactivos.push({ campo, termino: t! })
      datos.autor = terminos.map((t) => t!.nombre).join('; ')
      datos.autorCat = null
      continue
    }
    const candidatos =
      campo === 'autor' ? candidatosAutor(v) : campo === 'tecnica' ? [v, normalizarTecnica(v)] : [v]
    const t = buscar(catalogos[slug], candidatos)
    if (!t) {
      const { plural } = CATALOGOS[slug]
      const escrito =
        campo === 'autor' ? candidatosAutor(v)[1] : campo === 'tecnica' ? normalizarTecnica(v) : v
      const parecidos = sugerencias(catalogos[slug], escrito)
      error(
        campo,
        `"${v}" no está en el catálogo de ${plural}.`,
        (parecidos.length
          ? `Coincidencias parecidas en el catálogo de ${plural}: ${parecidos.map((p) => `"${p}"`).join(', ')}. Si es ${parecidos.length > 1 ? 'alguna de ellas' : 'esa'}, escríbela tal como aparece. `
          : `No hay términos parecidos en el catálogo de ${plural}. `) +
          `Revisa la hoja ${plural} de la plantilla; si no aparece ahí, pide al administrador que lo agregue al catálogo. La carga no crea términos nuevos.`,
      )
      continue
    }
    if (!t.activo) inactivos.push({ campo, termino: t })
    datos[campo] = t.nombre
    datos[`${campo}Cat`] = t.id
  }

  if (r.estado === 'error' || errores.length) return { tipo: 'error', clave, titulo, errores }

  // Sin columna Periodo, el de la fecha; solo al dar de alta, para no tocar el periodo que
  // alguien ya eligió en una obra existente (esas se ligan con npm run ligar:periodos).
  const periodoFecha = valor('periodo') ? null : periodoDeFecha(valor('fecha'), catalogos.periodos)

  const o = r.obra
  if (!puedeAcervo(o.museo)) {
    return {
      tipo: 'error',
      clave,
      titulo,
      errores: [
        {
          columna: encabezadoDe('acervo'),
          campo: 'acervo',
          mensaje: `El acervo ${o.museo} no está asignado a tu usuario.`,
          valor: valor('acervo'),
          ayuda: 'Quita esta fila del archivo o pide al administrador que te asigne ese acervo.',
        },
      ],
    }
  }

  Object.assign(datos, {
    titulo: o.titulo,
    fechaTexto: o.fechaTexto,
    anioInicio: o.anioInicio,
    anioFin: o.anioFin,
    fechaAproximada: o.fechaAproximada,
    museo: o.museo,
  })
  // INBAL-18: los años de sus columnas mandan sobre los que se leen de la fecha. Solo si son
  // años válidos y en orden; si no, se queda lo que salió de la fecha y se avisa.
  const anio = (campo: CampoCarga) => {
    const t = valor(campo)
    // Vacío o sin números ("S/F", "Sin fecha"): no hay año que tomar.
    if (!/\d/.test(t)) return undefined
    const n = Number(t)
    return Number.isInteger(n) && n >= 1 && n <= hoy.getFullYear() ? n : null
  }
  const avisosAnios: { columna: string; campo: string; mensaje: string }[] = []
  const ini = anio('anioInicio')
  const fin = anio('anioFin')
  if (ini === null || fin === null || (ini != null && fin != null && fin < ini)) {
    avisosAnios.push({
      columna: encabezadoDe(
        ini === null || (ini != null && fin != null && fin < ini) ? 'anioInicio' : 'anioFin',
      ),
      campo: 'anioInicio',
      mensaje: 'Los años no son válidos o están al revés; se tomaron de la fecha de creación.',
    })
  } else if (ini != null || fin != null) {
    datos.anioInicio = ini ?? fin
    datos.anioFin = fin ?? ini
  }
  if (o.autorMuerte != null) datos.autorMuerte = o.autorMuerte
  // Vacío no lo borra, igual que las demás celdas; se quita desde la ficha.
  if (o.pagoEspecie) datos.pagoEspecie = o.pagoEspecie
  // Solo las medidas que trae la celda: una que falta no borra la que ya tiene la obra.
  if (valor('medida'))
    for (const m of ['altoCm', 'anchoCm', 'profundidadCm'] as const)
      if (o[m] != null) datos[m] = o[m]
  const dimensiones = valor('dimensiones') || (valor('medida') ? textoMedidas(o) : '')
  if (dimensiones) datos.dimensiones = dimensiones
  for (const campo of [
    'autorVida',
    'descripcion',
    'fondo',
    'localizacion',
    'observaciones',
  ] as const) {
    if (valor(campo)) datos[campo] = valor(campo)
  }

  // Avisos útiles para quien carga; el del tipo de obra ya no aplica (ahora es Disciplina).
  const avisos = r.avisos
    .filter((a) => a.campo === 'fecha' || (a.campo === 'medida' && valor('medida')))
    .map((a) => ({
      columna: encabezadoDe(a.campo),
      campo: a.campo,
      mensaje: a.mensaje,
      ...(valor(a.campo as CampoCarga) ? { valor: valor(a.campo as CampoCarga) } : {}),
    }))
    .concat(avisosAnios)

  return {
    tipo: 'valida',
    clave: o.clave,
    titulo: o.titulo,
    museo: o.museo,
    datos,
    alta: {
      sigropam: o.sigropam,
      // Sin No. SIGROPAM la obra se crea con la casilla marcada (INBAL-330).
      ...(o.sinSigropam ? { sinSigropam: true } : {}),
      // Nunca se publica desde la carga: entra oculta y sigue el flujo de revisión.
      publicada: false,
      origen: 'excel',
      derechos: o.derechos,
      original: o.original,
      ...(periodoFecha ? { periodo: periodoFecha.nombre, periodoCat: periodoFecha.id } : {}),
    },
    inactivos,
    avisos,
  }
}

// Columna del Excel de la que sale la clave de la fila, para señalar la celda del error.
export const columnaDeClave = (clave: string) => {
  const campo: CampoCarga = esPagoEspecie(clave) ? 'pagoEspecie' : 'sigropam'
  return { columna: encabezadoDe(campo), campo }
}

// Cómo se llama la clave en los mensajes.
export const nombreDeClave = (clave: string) =>
  esPagoEspecie(clave) ? 'No. de Pago en Especie' : 'No. SIGROPAM'

const articulo = (slug: CatalogoSlug) =>
  ({
    autores: 'el autor',
    tecnicas: 'la técnica',
    disciplinas: 'la disciplina',
    periodos: 'el periodo',
  })[slug]

// Cómo corregir los errores de lectura de cada columna.
const AYUDA: Partial<Record<CampoCarga, string>> = {
  sigropam:
    'Escribe solo el número, sin letras, espacios ni guiones (por ejemplo 13061). Si la obra es de Pago en Especie y no tiene No. SIGROPAM, deja la celda vacía y escribe su No. de Pago en Especie.',
  titulo: 'Escribe el título de la obra.',
  autor: 'Escribe el autor como aparece en la hoja Autores, por ejemplo "Izquierdo, María".',
  fecha: 'Escribe el año, un rango, "ca." o el siglo. Si la obra no tiene fecha, escribe S/F.',
  acervo: 'Usa una clave o nombre de la hoja Acervos, por ejemplo MAM.',
  pagoEspecie:
    'Escribe PE- y cinco dígitos, por ejemplo PE-00125. Si Excel quitó los ceros o el prefijo, pon la columna en formato Texto y vuelve a escribirlo. Si la obra no es de Pago en Especie, deja la celda vacía.',
}

// ---------- Comparación con la obra que ya existe ----------

export type Cambio = { campo: string; etiqueta: string; antes: unknown; ahora: unknown }

const vacio = (v: unknown) => v == null || v === ''
const idDe = (v: unknown) => (v && typeof v === 'object' ? (v as { id: unknown }).id : v)
const igual = (a: unknown, b: unknown) =>
  (vacio(a) && vacio(b)) || JSON.stringify(idDe(a) ?? null) === JSON.stringify(idDe(b) ?? null)

// Qué cambiaría en la obra y qué hay que escribir. El nombre y su término de catálogo van
// juntos y se muestran como un solo cambio.
export function compararObra(
  datos: DatosObra,
  actual: Record<string, unknown>,
): { escribir: DatosObra; cambios: Cambio[] } {
  const escribir: DatosObra = {}
  const cambios: Cambio[] = []
  for (const [campo, v] of Object.entries(datos)) {
    if (campo.endsWith('Cat') || igual(actual[campo], v)) continue
    escribir[campo] = v
    cambios.push({ campo, etiqueta: etiquetaObra(campo), antes: actual[campo] ?? null, ahora: v })
  }
  for (const campo of Object.keys(CAMPO_CATALOGO)) {
    const cat = `${campo}Cat`
    if (!(cat in datos) || igual(actual[cat], datos[cat])) continue
    escribir[cat] = datos[cat]
    escribir[campo] = datos[campo]
    if (!cambios.some((c) => c.campo === campo)) {
      cambios.push({
        campo,
        etiqueta: etiquetaObra(campo),
        antes: `${actual[campo] ?? ''} (sin catálogo)`.trim(),
        ahora: datos[campo],
      })
    }
  }
  return { escribir, cambios }
}

export type Clasificacion =
  | { accion: 'nueva'; escribir: DatosObra; cambios: Cambio[] }
  | { accion: 'actualizar'; escribir: DatosObra; cambios: Cambio[] }
  | { accion: 'sin-cambios' }
  | { accion: 'error'; errores: Problema[] }

// Nueva, por actualizar o sin cambios. Revisa también los permisos sobre la obra que ya existe
// y los términos desactivados.
export function clasificar(
  fila: Extract<FilaPreparada, { tipo: 'valida' }>,
  actual: Record<string, unknown> | null,
  puedeAcervo: (museo: string) => boolean,
): Clasificacion {
  const errores: Problema[] = []
  for (const { campo, termino } of fila.inactivos) {
    if (!actual || idDe(actual[`${campo}Cat`]) !== termino.id)
      errores.push({
        columna: encabezadoDe(campo),
        campo,
        mensaje: `"${termino.nombre}" está desactivado en el catálogo.`,
        valor: termino.nombre,
        ayuda:
          'Usa el término vigente que lo sustituye; está en la hoja del catálogo de la plantilla.',
      })
  }
  if (actual && !puedeAcervo(String(actual.museo ?? ''))) {
    errores.push({
      ...columnaDeClave(fila.clave),
      mensaje: `La obra ya existe en el acervo ${actual.museo}, que no está asignado a tu usuario.`,
      valor: fila.clave,
      ayuda: 'Revisa el número; si es correcto, quita la fila: esa obra la edita su acervo.',
    })
  }
  if (errores.length) return { accion: 'error', errores }
  if (!actual) {
    const escribir = { ...fila.datos, ...fila.alta }
    return {
      accion: 'nueva',
      escribir,
      cambios: [],
    }
  }
  const { escribir, cambios } = compararObra(fila.datos, actual)
  return cambios.length ? { accion: 'actualizar', escribir, cambios } : { accion: 'sin-cambios' }
}
