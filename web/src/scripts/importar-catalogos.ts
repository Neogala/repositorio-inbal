/**
 * Carga los catálogos del INBAL (INBAL-284) y liga a ellos las obras. Actualiza por clave
 * (AUT-00001, TEC-00001…), así que se puede correr cada vez que los museos manden una
 * versión nueva.
 *
 * Uso:
 *   npm run importar:catalogos -- <carpeta> [escribir]
 *
 *   carpeta    donde están Catalogo_AUTOR.xlsx, Catalogo_TECNICA.xlsx,
 *              Catalogo_DISCIPLINA.xlsx y Catalogo_PERIODO.xlsx (columnas ID y nombre)
 *   escribir   guarda en la base; sin esta palabra solo cuenta lo que haría
 *
 *   Son palabras sueltas y no --opciones: `payload run` se come las opciones.
 *
 * - Término nuevo: se crea activo. Término existente con otro nombre: se renombra y sus
 *   obras toman el nombre nuevo. Lo que ya no viene en el archivo no se borra.
 * - Obras: se ligan las que tienen el mismo valor escrito, sin contar acentos ni
 *   mayúsculas, o el de una variante. Su texto toma el nombre del catálogo.
 * - En Periodos, el orden del archivo es el orden del filtro del sitio.
 *
 * Deja en web/reportes/ un CSV con los valores de las obras que no encontraron término
 * (pendientes de normalizar) y los nombres repetidos dentro de cada catálogo.
 */
import ExcelJS from 'exceljs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPayload } from 'payload'

import { avisarAlSitio } from '../lib/avisar-sitio'
import { CATALOGOS, SLUGS_CATALOGO, type CatalogoSlug } from '../lib/catalogos'
import { ligarValor, valoresSinLigar } from '../lib/catalogos-obras'
import { normalizar } from '../lib/normalizar'
import config from '../payload.config'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const web = path.resolve(dirname, '../..')

const args = process.argv.slice(2)
const prueba = !args.includes('escribir')
const carpeta = args.find((a) => a !== 'escribir')
const csv = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`

type Fila = { clave: string; nombre: string; orden: number }
type Termino = { id: number; clave: string; nombre: string; variantes?: { texto: string }[] | null }

async function leer(slug: CatalogoSlug): Promise<Fila[] | null> {
  const archivo = path.join(carpeta!, `Catalogo_${CATALOGOS[slug].hoja}.xlsx`)
  if (!fs.existsSync(archivo)) return null
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.readFile(archivo)
  const hoja = libro.worksheets[0]
  const filas: Fila[] = []
  hoja.eachRow((fila, n) => {
    if (n === 1) return
    const clave = String(fila.getCell(1).text ?? '').trim()
    const nombre = String(fila.getCell(2).text ?? '').trim().replace(/\s+/g, ' ')
    if (clave && nombre) filas.push({ clave, nombre, orden: filas.length + 1 })
  })
  return filas
}

async function main() {
  if (!carpeta) throw new Error('Indica la carpeta con los Excel de catálogos.')
  console.log(`${prueba ? 'Prueba sin escribir (agrega "escribir" para guardar)' : 'Carga'}: ${carpeta}`)
  const payload = await getPayload({ config })
  const reporte: string[] = ['catalogo,tipo,valor,obras']

  for (const slug of SLUGS_CATALOGO) {
    const { plural, campoObra } = CATALOGOS[slug]
    const filas = await leer(slug)
    if (!filas) {
      console.log(`${plural}: sin archivo, se omite`)
      continue
    }
    const { docs } = await payload.find({ collection: slug, limit: 0, pagination: false, depth: 0 })
    const porClave = new Map((docs as Termino[]).map((d) => [d.clave, d]))
    let nuevos = 0
    let renombrados = 0
    for (const f of filas) {
      const actual = porClave.get(f.clave)
      const datos = { clave: f.clave, nombre: f.nombre, ...(slug === 'periodos' ? { orden: f.orden } : {}) }
      if (!actual) {
        nuevos++
        if (!prueba) porClave.set(f.clave, (await payload.create({ collection: slug, data: datos, depth: 0 })) as Termino)
      } else if (actual.nombre !== f.nombre) {
        renombrados++
        if (!prueba) await payload.update({ collection: slug, id: actual.id, data: datos, depth: 0 })
        actual.nombre = f.nombre
      }
    }

    // Repetidos dentro del catálogo: se cargan y se reportan para unificarlos en el panel.
    const grupos = new Map<string, string[]>()
    for (const f of filas) grupos.set(normalizar(f.nombre), [...(grupos.get(normalizar(f.nombre)) ?? []), f.nombre])
    const repetidos = [...grupos.values()].filter((g) => g.length > 1)
    repetidos.forEach((g) => reporte.push([plural, 'repetido en el catálogo', g.join(' | '), ''].map(csv).join(',')))

    // Ligar obras por nombre o variante.
    const indice = new Map<string, Termino>()
    for (const t of porClave.values()) {
      for (const texto of [t.nombre, ...(t.variantes ?? []).map((v) => v.texto)]) {
        if (!indice.has(normalizar(texto))) indice.set(normalizar(texto), t)
      }
    }
    let ligadas = 0
    const sinTermino: { valor: string; obras: number }[] = []
    for (const v of await valoresSinLigar(payload, campoObra)) {
      const t = indice.get(normalizar(v.valor))
      if (!t) sinTermino.push(v)
      else ligadas += prueba ? v.obras : await ligarValor(payload, campoObra, v.valor, t)
    }
    sinTermino.forEach((v) => reporte.push([plural, 'sin término', v.valor, v.obras].map(csv).join(',')))

    console.log(
      `${plural}: ${filas.length} en el archivo; ${prueba ? 'se crearían' : 'creados'} ${nuevos}, ` +
        `${prueba ? 'se renombrarían' : 'renombrados'} ${renombrados}, repetidos ${repetidos.length}; ` +
        `obras ${prueba ? 'por ligar' : 'ligadas'} ${ligadas}, ` +
        `sin término ${sinTermino.reduce((n, v) => n + v.obras, 0)} (${sinTermino.length} valores)`,
    )
  }

  const dirReportes = path.join(web, 'reportes')
  fs.mkdirSync(dirReportes, { recursive: true })
  const sello = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  const salida = path.join(dirReportes, `catalogos-${sello}${prueba ? '-prueba' : ''}.csv`)
  fs.writeFileSync(salida, '﻿' + reporte.join('\n'))
  console.log(`Reporte: ${path.relative(process.cwd(), salida)}`)
  if (!prueba) await avisarAlSitio()
  process.exit(0)
}

// `payload run` cierra el proceso al terminar de importar este módulo,
// así que hay que esperar aquí mismo.
try {
  await main()
} catch (err) {
  console.error((err as Error).message)
  process.exit(1)
}
