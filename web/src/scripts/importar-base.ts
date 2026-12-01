/**
 * Carga la base final de obras del INBAL (INBAL-18) con sus imágenes. Usa las mismas reglas
 * que la carga de obras del panel (lib/importar/carga-obras.ts): lectura de cada campo,
 * catálogos y qué cambia en una obra que ya existe. Actualiza por No. SIGROPAM, así que se
 * puede correr las veces que haga falta.
 *
 * Uso:
 *   npm run importar:base -- <archivo.xlsx> [imagenes=<carpeta>] [escribir] [publicar]
 *                            [paralelo=N] [max=N] [acervo=CLAVE,CLAVE]
 *
 *   archivo    la base final (columnas ID_SIGROPAM, TITULO, AUTOR, VIDA_AUTOR, FECHA_OBRA...)
 *   imagenes   carpeta con los archivos que nombra la columna ARCHIVO_IMAGEN
 *   escribir   guarda en la base; sin esta palabra solo valida y deja el reporte
 *   publicar   aplica la columna PUBLICAR (Sí publica, No oculta); sin esta palabra las
 *              obras nuevas entran ocultas y las que ya existen no cambian
 *   paralelo   obras que se guardan a la vez (2 por omisión, hasta 6)
 *   max        guarda a lo más N obras (y N obras con imágenes) y termina; la siguiente
 *              corrida sigue con las que faltan, porque lo ya guardado queda sin cambios
 *   acervo     solo las obras de esos acervos, por clave (MUNAL, MAM, CENCROPAM...)
 *
 *   Son palabras sueltas y no --opciones: `payload run` se come las opciones.
 *
 * - Las celdas vacías no borran nada en una obra que ya existe.
 * - ARCHIVO_IMAGEN puede traer varias separadas por ";": la primera es la principal y las
 *   demás van a "Otras imágenes". Una imagen que ya está en el panel (mismo nombre de
 *   archivo) no se vuelve a subir. Nunca se cambia la imagen de una obra que ya tiene.
 * - Las obras del sistema que no vienen en el archivo no se tocan: se listan en el reporte,
 *   primero las que esperan decisión y después las que el INBAL ya decidió conservar u
 *   ocultar (lib/importar/obras-fuera-de-base.ts).
 * - Las obras nuevas entran con derechos "Uso autorizado" (INBAL-53) y AUTOR acepta varios
 *   autores separados por ";", cada uno del catálogo.
 *
 * Deja en web/reportes/ un CSV por fila (errores, avisos, imágenes que faltan) y otro con
 * las obras que no vienen en el archivo.
 */
import ExcelJS from 'exceljs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPayload, type Payload } from 'payload'

import { avisarAlSitio } from '../lib/avisar-sitio'
import { SLUGS_CATALOGO } from '../lib/catalogos'
import {
  clasificar,
  indiceCatalogo,
  prepararFila,
  type Catalogos,
  type DatosObra,
  type FilaPreparada,
} from '../lib/importar/carga-obras'
import {
  filaComoObjeto,
  filaDeEncabezados,
  mapearEncabezados,
  normalizarEncabezado,
  valorCelda,
} from '../lib/importar/plantilla-obras'
import { etiquetaDecision, separarFueraDeBase } from '../lib/importar/obras-fuera-de-base'
import { normalizar } from '../lib/normalizar'
import config from '../payload.config'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const web = path.resolve(dirname, '../..')

const args = process.argv.slice(2)
const prueba = !args.includes('escribir')
const DERECHOS_BASE_FINAL = 'autorizada'
const publicar = args.includes('publicar')
const archivo = args.find((a) => /\.xlsx$/i.test(a))
const dirImagenes = args.find((a) => a.startsWith('imagenes='))?.slice('imagenes='.length)

// Escrituras a la vez (paralelo=N). Contra una base remota cada consulta tarda ~100 ms y
// conviene subirlo; cada escritura retiene una conexión y pide otras, así que no más de 6
// con el pool por omisión de 10.
const EN_PARALELO = Math.min(
  6,
  Math.max(1, Number(args.find((a) => a.startsWith('paralelo='))?.slice('paralelo='.length)) || 2),
)
const MAX_GALERIA = 12
// Cargar por tandas: lo ya guardado sale "sin cambios" en la siguiente corrida.
const maximo = Number(args.find((a) => a.startsWith('max='))?.slice('max='.length)) || Infinity
const soloAcervos = args
  .find((a) => a.startsWith('acervo='))
  ?.slice('acervo='.length)
  .split(',')
  .map((c) => c.trim().toUpperCase())
  .filter(Boolean)

type Linea = { fila: number; clave: string; nivel: string; campo: string; mensaje: string }

type Fila = {
  fila: number
  preparada: FilaPreparada
  archivos: string[]
  video: string
  publicar: boolean | null
}

const csv = (v: unknown) => {
  const t = String(v ?? '')
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

async function enParalelo<T>(items: T[], n: number, fn: (item: T, i: number) => Promise<void>) {
  let siguiente = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (siguiente < items.length) {
        const i = siguiente++
        await fn(items[i], i)
      }
    }),
  )
}

function avance(etiqueta: string, total: number) {
  let hechas = 0
  return () => {
    hechas++
    if (hechas % 1000 === 0 || hechas === total) console.log(`  ${etiqueta}: ${hechas} de ${total}`)
  }
}

async function leerCatalogos(payload: Payload): Promise<Catalogos> {
  const catalogos = {} as Catalogos
  for (const slug of SLUGS_CATALOGO) {
    const { docs } = await payload.find({
      collection: slug,
      pagination: false,
      depth: 0,
      select: { nombre: true, activo: true, variantes: true },
    } as never)
    const filas = (
      docs as unknown as {
        id: number
        nombre: string
        activo: boolean | null
        variantes?: { texto: string }[] | null
      }[]
    ).flatMap((d) => [
      { id: d.id, nombre: d.nombre, activo: d.activo, variante: null },
      ...(d.variantes ?? []).map((v) => ({
        id: d.id,
        nombre: d.nombre,
        activo: d.activo,
        variante: v.texto,
      })),
    ])
    catalogos[slug] = indiceCatalogo(filas)
  }
  return catalogos
}

// Lee la hoja que trae la fila de encabezados (la primera con No. SIGROPAM).
async function leerFilas(ruta: string) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.readFile(ruta)
  for (const hoja of libro.worksheets) {
    const filas: unknown[][] = []
    hoja.eachRow({ includeEmpty: true }, (r) => {
      filas.push((r.values as ExcelJS.CellValue[]).slice(1).map(valorCelda))
    })
    const inicio = filaDeEncabezados(filas)
    if (inicio < 0) continue
    return { hoja: hoja.name, encabezados: filas[inicio], datos: filas.slice(inicio + 1), inicio }
  }
  throw new Error('No encontré una hoja con la columna del No. SIGROPAM.')
}

const indiceExtra = (encabezados: unknown[], nombre: string) =>
  encabezados.findIndex((e) => normalizarEncabezado(String(e ?? '')) === nombre)

async function main() {
  if (!archivo) throw new Error('Falta el archivo .xlsx de la base final.')
  if (dirImagenes && !fs.existsSync(dirImagenes))
    throw new Error(`No existe la carpeta de imágenes: ${dirImagenes}`)
  console.log(
    `${prueba ? 'Prueba sin escribir (agrega "escribir" para guardar)' : 'Escribiendo en la base'}: ${archivo}`,
  )

  const { hoja, encabezados, datos, inicio } = await leerFilas(path.resolve(archivo))
  const mapeo = mapearEncabezados(encabezados)
  if (mapeo.faltan.length) throw new Error(`Faltan columnas: ${mapeo.faltan.join(', ')}`)
  const iImagen = indiceExtra(encabezados, 'archivo imagen')
  const iVideo = indiceExtra(encabezados, 'video')
  const iPublicar = indiceExtra(encabezados, 'publicar')
  console.log(
    `Hoja "${hoja}": ${datos.length} filas. Columnas sin uso: ${
      mapeo.ignoradas
        .filter((n) => !['archivo imagen', 'video', 'publicar'].includes(normalizarEncabezado(n)))
        .join(', ') || 'ninguna'
    }`,
  )

  const payload = await getPayload({ config })
  const catalogos = await leerCatalogos(payload)

  const reporte: Linea[] = []
  const anota = (fila: number, clave: string, nivel: string, campo: string, mensaje: string) =>
    reporte.push({ fila, clave, nivel, campo, mensaje })

  // 1. Validar cada fila.
  const filas: Fila[] = []
  const vistas = new Map<string, number>()
  const duplicadas = new Set<number>()
  datos.forEach((celdas, i) => {
    const fila = inicio + i + 2
    if (!celdas.some((c) => String(c ?? '').trim())) return
    const preparada = prepararFila(filaComoObjeto(celdas, mapeo.indices), catalogos, () => true)
    const texto = (j: number) => (j >= 0 ? String(celdas[j] ?? '').trim() : '')
    const marca = normalizar(texto(iPublicar))
    filas.push({
      fila,
      preparada,
      archivos: texto(iImagen)
        .split(';')
        .map((a) => a.trim())
        .filter(Boolean),
      video: texto(iVideo),
      publicar: marca === 'si' ? true : marca === 'no' ? false : null,
    })
    const previa = vistas.get(preparada.clave)
    if (preparada.clave && previa != null) duplicadas.add(fila)
    if (preparada.clave && previa != null)
      anota(
        fila,
        preparada.clave,
        'duplicada',
        'sigropam',
        `Repetida; la primera está en la fila ${previa}`,
      )
    else if (preparada.clave) vistas.set(preparada.clave, fila)
  })

  // 2. Comparar con lo que ya hay.
  const { docs: existentes } = await payload.find({
    collection: 'obras',
    pagination: false,
    depth: 0,
  })
  const porClave = new Map(existentes.map((d) => [String(d.clavePublica ?? d.sigropam), d]))

  type Accion = {
    fila: Fila
    accion: 'nueva' | 'actualizar' | 'sin-cambios'
    escribir: DatosObra
    actual: (typeof existentes)[number] | null
  }
  const acciones: Accion[] = []
  const conteo = { errores: 0, omitidas: 0, duplicadas: 0, avisos: 0 }
  const errorPorCampo = new Map<string, number>()
  for (const f of filas) {
    const p = f.preparada
    if (duplicadas.has(f.fila)) {
      conteo.duplicadas++
      continue
    }
    if (p.tipo === 'omitida') {
      conteo.omitidas++
      anota(f.fila, p.clave, 'omitida', '', p.motivo)
      continue
    }
    if (p.tipo === 'error') {
      conteo.errores++
      for (const e of p.errores) {
        anota(f.fila, p.clave, 'error', e.columna, [e.mensaje, e.ayuda].filter(Boolean).join(' '))
        errorPorCampo.set(e.columna, (errorPorCampo.get(e.columna) ?? 0) + 1)
      }
      continue
    }
    for (const a of p.avisos) {
      conteo.avisos++
      anota(f.fila, p.clave, 'aviso', a.columna, a.mensaje)
    }
    const actual = porClave.get(p.clave) ?? null
    const c = clasificar(p, actual as never, () => true)
    if (c.accion === 'error') {
      conteo.errores++
      for (const e of c.errores) anota(f.fila, p.clave, 'error', e.columna, e.mensaje)
      continue
    }
    const escribir: DatosObra = c.accion === 'sin-cambios' ? {} : { ...c.escribir }
    // INBAL-53: el INBAL autorizó mostrar todas las imágenes que entregó con la base final
    // (24 nov 2026), así que sus obras entran con uso autorizado y no con la regla de vida
    // más 100 años. Solo las nuevas: en una obra que ya existe se respeta lo que tenga.
    // La carga desde el panel sigue la regla (prepararFila).
    if (!actual) escribir.derechos = DERECHOS_BASE_FINAL
    if (f.video && (!actual || actual.video !== f.video)) escribir.video = f.video
    if (publicar && f.publicar != null && (!actual || Boolean(actual.publicada) !== f.publicar))
      escribir.publicada = f.publicar
    acciones.push({
      fila: f,
      accion: !actual ? 'nueva' : Object.keys(escribir).length ? 'actualizar' : 'sin-cambios',
      escribir,
      actual,
    })
  }

  // 3. Imágenes: cuáles existen en la carpeta y cuáles ya están en el panel.
  const enPanel = new Map<string, number>()
  if (dirImagenes) {
    const { docs } = await payload.find({
      collection: 'media',
      pagination: false,
      depth: 0,
      select: { filename: true },
    } as never)
    for (const d of docs as unknown as { id: number; filename?: string | null }[])
      if (d.filename) enPanel.set(d.filename.toLowerCase(), d.id)
  }
  const enCarpeta = new Map<string, string>()
  if (dirImagenes)
    for (const n of fs.readdirSync(dirImagenes))
      enCarpeta.set(n.toLowerCase(), path.join(dirImagenes, n))
  const conImagenes = acciones.filter((a) => a.fila.archivos.length)
  let imagenesFaltan = 0
  let imagenesSubir = 0
  let obrasConImagenPrevia = 0
  for (const a of conImagenes) {
    if (a.actual?.imagen) {
      obrasConImagenPrevia++
      continue
    }
    for (const n of a.fila.archivos) {
      const k = n.toLowerCase()
      if (enPanel.has(k)) continue
      if (!dirImagenes || !enCarpeta.has(k)) {
        imagenesFaltan++
        anota(
          a.fila.fila,
          a.fila.preparada.clave,
          'imagen',
          'ARCHIVO_IMAGEN',
          `No está el archivo ${n}`,
        )
      } else imagenesSubir++
    }
  }

  // 4. Escribir.
  const resultado = {
    creadas: 0,
    actualizadas: 0,
    fallidas: 0,
    imagenesSubidas: 0,
    obrasConImagen: 0,
    quedan: 0,
    quedanImagenes: 0,
  }
  if (!prueba) {
    const enTanda = (a: Accion) =>
      !soloAcervos ||
      (a.fila.preparada.tipo === 'valida' && soloAcervos.includes(a.fila.preparada.museo))
    const todasPorEscribir = acciones.filter((a) => a.accion !== 'sin-cambios' && enTanda(a))
    const porEscribir = todasPorEscribir.slice(0, maximo)
    resultado.quedan = todasPorEscribir.length - porEscribir.length
    console.log(`Guardando ${porEscribir.length} obras...`)
    const paso = avance('obras', porEscribir.length)
    await enParalelo(porEscribir, EN_PARALELO, async (a) => {
      try {
        if (a.accion === 'nueva') {
          const obra = await payload.create({
            collection: 'obras',
            data: a.escribir as never,
            depth: 0,
            context: { importacion: true },
          })
          a.actual = obra
          resultado.creadas++
        } else {
          a.actual = await payload.update({
            collection: 'obras',
            id: a.actual!.id,
            data: a.escribir as never,
            depth: 0,
            context: { importacion: true },
          })
          resultado.actualizadas++
        }
      } catch (e) {
        resultado.fallidas++
        anota(
          a.fila.fila,
          a.fila.preparada.clave,
          'error',
          '',
          `No se guardó: ${(e as Error).message}`,
        )
      }
      paso()
    })

    if (dirImagenes) {
      // Solo las que tienen algún archivo en la carpeta o en el panel: una obra sin ninguno
      // no recibe imagen, y con max=N ocupaba lugar en cada tanda sin avanzar (las primeras
      // del Excel eran justo las 214 de CENCROPAM sin archivo y la cadena se repetía).
      const hayArchivo = (a: Accion) =>
        a.fila.archivos.some((n) => enPanel.has(n.toLowerCase()) || enCarpeta.has(n.toLowerCase()))
      const todasConImagen = conImagenes.filter(
        (a) => a.actual && !a.actual.imagen && enTanda(a) && hayArchivo(a),
      )
      const pendientes = todasConImagen.slice(0, maximo)
      resultado.quedanImagenes = todasConImagen.length - pendientes.length
      console.log(`Imágenes de ${pendientes.length} obras...`)
      const pasoImg = avance('obras con imagen', pendientes.length)
      await enParalelo(pendientes, EN_PARALELO, async (a) => {
        const obra = a.actual!
        try {
          const ids: number[] = []
          for (const n of a.fila.archivos) {
            const k = n.toLowerCase()
            let id = enPanel.get(k)
            if (id == null && enCarpeta.has(k)) {
              const media = await payload.create({
                collection: 'media',
                data: { alt: [obra.titulo, obra.autor].filter(Boolean).join(', ') } as never,
                filePath: enCarpeta.get(k)!,
                depth: 0,
              })
              id = media.id as number
              enPanel.set(k, id)
              resultado.imagenesSubidas++
            }
            if (id != null) ids.push(id)
          }
          if (ids.length) {
            await payload.update({
              collection: 'obras',
              id: obra.id,
              data: { imagen: ids[0], galeria: ids.slice(1, 1 + MAX_GALERIA) } as never,
              depth: 0,
              context: { importacion: true },
            })
            resultado.obrasConImagen++
          }
        } catch (e) {
          resultado.fallidas++
          anota(
            a.fila.fila,
            a.fila.preparada.clave,
            'error',
            'ARCHIVO_IMAGEN',
            `Imagen no guardada: ${(e as Error).message}`,
          )
        }
        pasoImg()
      })
    }
  }

  // 5. Obras del sistema que no vienen en el archivo.
  const enArchivo = new Set(filas.map((f) => f.preparada.clave))
  const claveObra = (d: (typeof existentes)[number]) => String(d.clavePublica ?? d.sigropam)
  const { sinDecision, conDecision } = separarFueraDeBase(
    existentes.filter((d) => !enArchivo.has(claveObra(d))),
    claveObra,
  )
  const ausentes = [...sinDecision, ...conDecision]

  // Reportes.
  const dirReportes = path.join(web, 'reportes')
  fs.mkdirSync(dirReportes, { recursive: true })
  const sello = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  const sufijo = prueba ? '-prueba' : ''
  const salida = path.join(dirReportes, `base-final-${sello}${sufijo}.csv`)
  fs.writeFileSync(
    salida,
    '﻿' +
      [
        'fila,sigropam,nivel,columna,mensaje',
        ...reporte
          .sort((a, b) => a.fila - b.fila)
          .map((l) => [l.fila, l.clave, l.nivel, l.campo, l.mensaje].map(csv).join(',')),
      ].join('\n'),
  )
  const salidaAusentes = path.join(dirReportes, `base-final-${sello}${sufijo}-no-vienen.csv`)
  fs.writeFileSync(
    salidaAusentes,
    '﻿' +
      [
        'id,sigropam,titulo,acervo,publicada,origen,decision',
        ...ausentes.map((d) =>
          [
            d.id,
            claveObra(d),
            d.titulo,
            d.museo,
            d.publicada ? 'Sí' : 'No',
            d.origen,
            etiquetaDecision(claveObra(d)),
          ]
            .map(csv)
            .join(','),
        ),
      ].join('\n'),
  )

  const cuenta = (accion: string) => acciones.filter((a) => a.accion === accion).length
  const porAcervo = new Map<string, number>()
  for (const a of acciones) {
    const p = a.fila.preparada
    if (p.tipo === 'valida') porAcervo.set(p.museo, (porAcervo.get(p.museo) ?? 0) + 1)
  }
  const publicadas = acciones.filter((a) =>
    publicar ? a.fila.publicar === true : Boolean(a.actual?.publicada),
  ).length

  console.log(`\nFilas leídas: ${filas.length}`)
  console.log(
    `  ${prueba ? 'Se crearían' : 'Creadas'}: ${prueba ? cuenta('nueva') : resultado.creadas}`,
  )
  console.log(
    `  ${prueba ? 'Se actualizarían' : 'Actualizadas'}: ${prueba ? cuenta('actualizar') : resultado.actualizadas}`,
  )
  console.log(`  Sin cambios: ${cuenta('sin-cambios')}`)
  console.log(
    `  Con error: ${conteo.errores}${errorPorCampo.size ? ` (${[...errorPorCampo].map(([c, n]) => `${c} ${n}`).join(', ')})` : ''}`,
  )
  console.log(
    `  Omitidas (bajas): ${conteo.omitidas}  Duplicadas: ${conteo.duplicadas}  Avisos: ${conteo.avisos}`,
  )
  if (!prueba && resultado.fallidas) console.log(`  No se pudieron guardar: ${resultado.fallidas}`)
  console.log(
    `  Publicadas ${publicar ? 'según la columna PUBLICAR' : '(sin "publicar" no cambia)'}: ${publicadas}`,
  )
  console.log(`  Por acervo: ${[...porAcervo].map(([m, n]) => `${m} ${n}`).join(', ')}`)
  console.log(
    `Imágenes: ${conImagenes.length} obras las piden; ${obrasConImagenPrevia} ya tienen imagen y no se tocan; ` +
      (prueba
        ? `se subirían ${imagenesSubir}`
        : `subidas ${resultado.imagenesSubidas}, obras con imagen nueva ${resultado.obrasConImagen}`) +
      `; faltan ${imagenesFaltan} archivos${dirImagenes ? '' : ' (sin carpeta de imágenes)'}`,
  )
  if (soloAcervos) console.log(`Solo los acervos: ${soloAcervos.join(', ')}`)
  if (!prueba && (resultado.quedan || resultado.quedanImagenes))
    console.log(
      `FALTAN por guardar ${resultado.quedan} obras y ${resultado.quedanImagenes} obras con imagen: vuelve a correr el mismo comando.`,
    )
  else if (!prueba) console.log('Tanda completa: no queda nada por guardar.')
  console.log(
    `Obras del sistema que no vienen en el archivo: ${ausentes.length}` +
      (conDecision.length
        ? ` (${sinDecision.length} sin decisión; ${conDecision.length} ya decididas por el INBAL)`
        : ''),
  )
  console.log(`Reporte: ${path.relative(process.cwd(), salida)}`)
  console.log(`No vienen: ${path.relative(process.cwd(), salidaAusentes)}`)
  if (!prueba) await avisarAlSitio()
  process.exit(conteo.errores || resultado.fallidas ? 1 : 0)
}

// `payload run` cierra el proceso al terminar de importar este módulo,
// así que hay que esperar aquí mismo.
try {
  await main()
} catch (err) {
  console.error((err as Error).message)
  process.exit(1)
}
