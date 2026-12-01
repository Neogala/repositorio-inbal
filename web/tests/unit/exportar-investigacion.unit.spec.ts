import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'

import {
  COLUMNAS_INVESTIGACION,
  filaInvestigacion,
  hojasInvestigacion,
} from '@/lib/exportar/investigacion'
import { armarLibro } from '@/lib/exportar/libro'

// Excel de la búsqueda avanzada de Investigación (INBAL-328).
const registro = {
  sigropam: '013061',
  clave: '013061',
  titulo: '=Paisaje',
  autor: 'Velasco, José María',
  anio: 1875,
  fechaTexto: 'ca. 1875',
  periodo: 'Siglo XIX',
  disciplina: 'Pintura',
  tecnica: 'Óleo sobre tela',
  museo: 'MUNAL',
  museoNombre: 'Museo Nacional de Arte',
  ubicacion: 'Centro Histórico',
}

describe('exportación de Investigación', () => {
  it('una fila con los datos públicos de la tabla y la liga a la ficha', () => {
    expect(filaInvestigacion(registro, 'https://sitio.example')).toEqual({
      titulo: '=Paisaje',
      autor: 'Velasco, José María',
      fecha: 'ca. 1875',
      periodo: 'Siglo XIX',
      tecnica: 'Óleo sobre tela',
      disciplina: 'Pintura',
      acervo: 'Museo Nacional de Arte',
      ubicacion: 'Centro Histórico',
      sigropam: '013061',
      enlace: 'https://sitio.example/obras/013061',
    })
    expect(filaInvestigacion({ ...registro, museoNombre: '' }, 'https://s.example').acervo).toBe(
      'MUNAL',
    )
    expect(COLUMNAS_INVESTIGACION.map((c) => c.encabezado)).not.toContain('Localización')
  })

  it('la columna Imagen va primero; sin imagen lo dice y nada se pierde', async () => {
    const fila = filaInvestigacion(registro, 'https://s.example')
    const hojas = hojasInvestigacion(
      [
        { obras: [fila], miniaturas: [{ estado: 'sin' }] },
        { obras: [fila], incidencias: [{ sigropam: '1', motivo: 'Imagen no disponible' }] },
      ],
      { miniaturas: true, notas: [['Total', 2]] },
    )
    expect(hojas.map((h) => h.nombre)).toEqual(['Obras', 'Incidencias', 'Acerca de'])
    const libro = new ExcelJS.Workbook()
    await libro.xlsx.load(await armarLibro(() => new ExcelJS.Workbook(), hojas))
    const h = libro.getWorksheet('Obras')!
    expect(h.getCell('A1').value).toBe('Imagen')
    expect(h.getCell('A2').value).toBe('Sin imagen')
    expect(h.getCell('A3').value).toBe('Sin imagen')
    expect(h.getCell('J2').value).toBe('013061')
    expect(h.getCell('B2').value).toBe('=Paisaje')
    expect(h.getCell('B2').type).toBe(ExcelJS.ValueType.String)
  })

  it('sin miniaturas no hay columna Imagen ni hoja de incidencias', () => {
    const hojas = hojasInvestigacion([{ obras: [] }], { miniaturas: false, notas: [] })
    expect(hojas.map((h) => h.nombre)).toEqual(['Obras', 'Acerca de'])
    expect(hojas[0].miniaturas).toBeUndefined()
  })
})
