import ExcelJS from 'exceljs'
import { describe, expect, it, vi } from 'vitest'

import { CATALOGOS, SLUGS_CATALOGO } from '@/lib/catalogos'
import { MUSEOS } from '@/lib/museos'
import { generarPlantilla } from '@/lib/importar/plantilla-excel'
import { COLUMNAS_CARGA } from '@/lib/importar/plantilla-obras'

// La plantilla de la carga de obras (INBAL-294) se arma al pedirla: encabezados de la ficha,
// instrucciones, los acervos que el usuario puede editar y los catálogos vigentes.
function peticion(user: Record<string, unknown>) {
  const query = vi.fn(async (sql: string) => {
    const slug = /FROM "(\w+)"/.exec(sql)?.[1] ?? ''
    return { rows: [{ nombre: `Término de ${slug}`, clave: `${slug.toUpperCase()}-1` }] }
  })
  return { req: { user, payload: { db: { pool: { query } } } } as never, query }
}

async function leer(archivo: ArrayBuffer) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(archivo)
  const valores = (nombre: string) => {
    const filas: unknown[][] = []
    libro.getWorksheet(nombre)!.eachRow((f) => filas.push((f.values as unknown[]).slice(1)))
    return filas
  }
  return { libro, valores }
}

describe('plantilla de la carga de obras', () => {
  it('la hoja Obras trae los encabezados de la ficha en orden y marca los opcionales', async () => {
    const { req } = peticion({ id: 1, rol: 'editor', acervo: 'MAM' })
    const { libro, valores } = await leer(await generarPlantilla(req))
    expect(libro.worksheets[0].name).toBe('Obras')
    expect(valores('Obras')[0]).toEqual(COLUMNAS_CARGA.map((c) => c.encabezado))
    const fila = libro.getWorksheet('Obras')!.getRow(1)
    COLUMNAS_CARGA.forEach((c, i) => {
      const celda = fila.getCell(i + 1)
      expect(String(celda.note)).toMatch(c.obligatoria ? /^Obligatoria\./ : /^Opcional\./)
      // Los opcionales llevan otro fondo; los obligatorios se quedan en verde.
      expect((celda.fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
        c.obligatoria ? 'FF1E5B4F' : 'FFDBD3B6',
      )
    })
    // Texto: Excel no convierte "1940" en número.
    expect(libro.getWorksheet('Obras')!.getColumn(1).numFmt).toBe('@')
  })

  it('las instrucciones explican cada columna y las reglas de la carga', async () => {
    const { req } = peticion({ id: 1, rol: 'editor', acervo: 'MAM' })
    const { valores } = await leer(await generarPlantilla(req))
    const filas = valores('Instrucciones')
    expect(filas[0]).toEqual(['Columna', 'Obligatoria', 'Formato', 'Ejemplo'])
    const sigropam = filas.find((f) => f[0] === 'No. SIGROPAM')!
    expect(sigropam[1]).toBe('Sí')
    expect(filas.flat().join(' ')).toMatch(/no duplica obras/)
    expect(filas.flat().join(' ')).toMatch(/revisión del responsable de su acervo/)
  })

  it('un editor solo ve su acervo; el superadministrador, todos', async () => {
    const editor = await leer(
      await generarPlantilla(peticion({ id: 1, rol: 'editor', acervo: 'MAM' }).req),
    )
    expect(editor.valores('Acervos').slice(1)).toEqual([
      ['MAM', MUSEOS.find((m) => m.value === 'MAM')!.label],
    ])
    const contenidos = await leer(
      await generarPlantilla(peticion({ id: 2, rol: 'contenidos' }).req),
    )
    expect(contenidos.valores('Acervos').slice(1)).toEqual([])
    const admin = await leer(await generarPlantilla(peticion({ id: 3, rol: 'admin' }).req))
    expect(
      admin
        .valores('Acervos')
        .slice(1)
        .map((f) => f[0]),
    ).toEqual(MUSEOS.map((m) => m.value))
  })

  it('cada catálogo trae solo los términos activos; los periodos por su orden', async () => {
    const { req, query } = peticion({ id: 1, rol: 'admin' })
    const { valores } = await leer(await generarPlantilla(req))
    expect(query).toHaveBeenCalledTimes(SLUGS_CATALOGO.length)
    for (const [sql] of query.mock.calls) expect(sql).toMatch(/WHERE activo IS NOT FALSE/)
    const periodos = query.mock.calls.find(([sql]) => sql.includes('"periodos"'))![0]
    expect(periodos).toMatch(/ORDER BY orden NULLS LAST, nombre/)
    const autores = query.mock.calls.find(([sql]) => sql.includes('"autores"'))![0]
    expect(autores).toMatch(/ORDER BY\s+nombre/)
    for (const slug of SLUGS_CATALOGO) {
      expect(valores(CATALOGOS[slug].plural)).toEqual([
        ['Nombre', 'Clave'],
        [`Término de ${slug}`, `${slug.toUpperCase()}-1`],
      ])
    }
  })
})
