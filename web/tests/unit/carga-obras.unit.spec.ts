import { describe, expect, it } from 'vitest'

import {
  clasificar,
  compararObra,
  indiceCatalogo,
  periodoDeFecha,
  prepararFila,
  sugerencias,
  type Catalogos,
} from '@/lib/importar/carga-obras'
import {
  filaComoObjeto,
  filaDeEncabezados,
  letraColumna,
  mapearEncabezados,
  ubicarProblemas,
  valorCelda,
} from '@/lib/importar/plantilla-obras'
import { leerAcervo } from '@/lib/importar/sigropam'
import { cargaObras } from '@/access/roles'

const catalogos: Catalogos = {
  autores: indiceCatalogo([
    { id: 1, nombre: 'Orozco, José Clemente', activo: true },
    { id: 2, nombre: 'Izquierdo, María', activo: true, variante: 'Maria Izquierdo' },
    { id: 3, nombre: 'Autor viejo', activo: false },
  ]),
  tecnicas: indiceCatalogo([{ id: 10, nombre: 'Óleo sobre tela', activo: true }]),
  disciplinas: indiceCatalogo([{ id: 20, nombre: 'Pintura', activo: true }]),
  periodos: indiceCatalogo([{ id: 30, nombre: 'Siglo XX', activo: true }]),
}

const fila = {
  sigropam: '67575',
  titulo: 'PAISAJE',
  autor: 'OROZCO, JOSÉ CLEMENTE, 1883-1949',
  fecha: '1940',
  tecnica: 'ÓLEO/TELA',
  disciplina: 'PINTURA',
  acervo: 'MUSEO DE ARTE MODERNO',
  medida: 'Obra Alto 39.5 CM Obra Ancho 48.0 CM',
}
const todos = () => true

describe('encabezados de la carga', () => {
  it('acepta la plantilla y los nombres de SIGROPAM', () => {
    const m = mapearEncabezados([
      'No_Sigropam',
      'Título',
      'Autor(es)',
      'Fecha',
      'Técnica',
      'Disciplina',
      'Acervo',
      'Extra',
    ])
    expect(m.faltan).toEqual([])
    expect(m.indices.autor).toBe(2)
    expect(m.ignoradas).toEqual(['Extra'])
    const p = mapearEncabezados(['No. SIGROPAM', 'titulo', 'AUTOR', 'Fecha de creación'])
    expect(p.faltan).toEqual(['Técnica', 'Disciplina', 'Acervo'])
  })
  it('detecta columnas repetidas y la fila de encabezados', () => {
    expect(mapearEncabezados(['Título', 'Titulo']).repetidas).toEqual(['Titulo'])
    expect(filaDeEncabezados([['Reporte'], [], ['No. SIGROPAM', 'Título']])).toBe(2)
    expect(filaDeEncabezados([['nada']])).toBe(-1)
  })
  it('lee celdas de exceljs y arma la fila', () => {
    expect(valorCelda(new Date(Date.UTC(1943, 10, 21)))).toBe('21/11/1943')
    expect(valorCelda({ richText: [{ text: 'a' }, { text: 'b' }] })).toBe('ab')
    expect(valorCelda({ formula: 'A1', result: 5 } as never)).toBe(5)
    expect(valorCelda(null)).toBe('')
    expect(filaComoObjeto(['1', 'x'], { sigropam: 0, titulo: 1 })).toEqual({
      sigropam: '1',
      titulo: 'x',
    })
  })
  it('reconoce el acervo por clave o por nombre con clave', () => {
    expect(leerAcervo('MAM')).toEqual({ clave: 'MAM', slug: 'mam' })
    expect(leerAcervo('Museo Nacional de Arte (MUNAL)')).toMatchObject({ clave: 'MUNAL' })
    expect(leerAcervo('XYZ')).toBeNull()
  })
})

// INBAL-356: la base final no trae periodo; se toma de la fecha solo si es un periodo del
// catálogo tal cual.
describe('periodoDeFecha', () => {
  const periodos = indiceCatalogo([
    { id: 1, nombre: 'Siglo XIX', activo: true },
    { id: 2, nombre: 'Finales del siglo XVII', activo: true },
    { id: 3, nombre: 'Periodo Bunka', activo: false },
  ])

  it('reconoce la fecha que es un periodo, sin acentos, mayúsculas ni "ca."', () => {
    expect(periodoDeFecha('Siglo XIX', periodos)?.id).toBe(1)
    expect(periodoDeFecha('  SIGLO  xix ', periodos)?.id).toBe(1)
    expect(periodoDeFecha('ca. Finales del siglo XVII', periodos)?.id).toBe(2)
  })

  it('no convierte años ni rangos en siglos ni usa términos inactivos', () => {
    for (const f of ['1857', 'ca. 1850', 'S/F', 'ca. Siglos XIX-XX', '', null])
      expect(periodoDeFecha(f, periodos)).toBeNull()
    expect(periodoDeFecha('Periodo Bunka', periodos)).toBeNull()
  })

  it('al dar de alta sin columna Periodo toma el de la fecha, solo en la obra nueva', () => {
    const p = prepararFila({ ...fila, fecha: 'Siglo XX' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error(p.tipo)
    expect(p.alta).toMatchObject({ periodo: 'Siglo XX', periodoCat: 30 })
    // En una obra existente no cambia el periodo que ya tenga.
    expect(p.datos).not.toHaveProperty('periodoCat')
    const sinPeriodo = prepararFila(fila, catalogos, todos)
    if (sinPeriodo.tipo !== 'valida') throw new Error(sinPeriodo.tipo)
    expect(sinPeriodo.alta).not.toHaveProperty('periodoCat')
  })
})

describe('prepararFila', () => {
  it('resuelve catálogos con las reglas de SIGROPAM', () => {
    const p = prepararFila(fila, catalogos, todos)
    expect(p.tipo).toBe('valida')
    if (p.tipo !== 'valida') return
    expect(p.datos).toMatchObject({
      autor: 'Orozco, José Clemente',
      autorCat: 1,
      tecnica: 'Óleo sobre tela',
      tecnicaCat: 10,
      disciplinaCat: 20,
      museo: 'MAM',
      anioInicio: 1940,
      altoCm: 39.5,
      dimensiones: '39.5 × 48 cm',
      autorMuerte: 1949,
    })
    expect(p.alta).toMatchObject({ publicada: false, origen: 'excel', derechos: 'restringida' })
  })
  it('reporta por columna obligatorios, catálogos y acervos', () => {
    const p = prepararFila(
      { ...fila, fecha: '', tecnica: 'Acuarela', disciplina: '', acervo: 'XYZ' },
      catalogos,
      todos,
    )
    expect(p.tipo).toBe('error')
    if (p.tipo !== 'error') return
    const columnas = p.errores.map((e) => e.columna)
    expect(columnas).toEqual(
      expect.arrayContaining(['Fecha de creación', 'Técnica', 'Disciplina', 'Acervo']),
    )
    expect(p.errores.find((e) => e.columna === 'Técnica')?.mensaje).toMatch(
      /no está en el catálogo/,
    )
  })
  it('rechaza acervos que no son del usuario y omite bajas', () => {
    const p = prepararFila(fila, catalogos, (m) => m === 'MUNAL')
    expect(p.tipo === 'error' && p.errores[0].mensaje).toMatch(/no está asignado/)
    expect(prepararFila({ ...fila, acervo: 'BAJA DEL ACERVO INBAL' }, catalogos, todos).tipo).toBe(
      'omitida',
    )
  })
  it('un término desactivado solo vale si la obra ya lo tiene', () => {
    const p = prepararFila({ ...fila, autor: 'Autor viejo' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    expect(clasificar(p, null, todos)).toMatchObject({ accion: 'error' })
    expect(
      clasificar(p, { autorCat: 3, autor: 'Autor viejo', museo: 'MAM' }, todos).accion,
    ).not.toBe('error')
  })
})

describe('clasificar y compararObra', () => {
  const p = prepararFila(fila, catalogos, todos)
  if (p.tipo !== 'valida') throw new Error('debería ser válida')

  it('nueva lleva la ficha completa y oculta', () => {
    const c = clasificar(p, null, todos)
    expect(c.accion).toBe('nueva')
    if (c.accion === 'nueva')
      expect(c.escribir).toMatchObject({ sigropam: '67575', publicada: false })
  })
  it('sin cambios cuando la obra ya tiene esos datos', () => {
    const actual = { ...p.datos, id: 5, autorCat: { id: 1 }, publicada: true, imagen: 9 }
    expect(clasificar(p, actual, todos)).toEqual({ accion: 'sin-cambios' })
  })
  it('muestra antes y ahora y solo escribe lo que cambia', () => {
    const actual = { ...p.datos, titulo: 'OTRO', autorCat: null, autor: 'Orozco, José Clemente' }
    const c = compararObra(p.datos, actual)
    expect(Object.keys(c.escribir).sort()).toEqual(['autor', 'autorCat', 'titulo'])
    expect(c.cambios).toEqual([
      { campo: 'titulo', etiqueta: 'Título', antes: 'OTRO', ahora: 'PAISAJE' },
      {
        campo: 'autor',
        etiqueta: 'Autor',
        antes: 'Orozco, José Clemente (sin catálogo)',
        ahora: 'Orozco, José Clemente',
      },
    ])
  })
  it('no toca una obra de otro acervo', () => {
    const c = clasificar(p, { ...p.datos, museo: 'MUNAL' }, (m) => m === 'MAM')
    expect(c.accion === 'error' && c.errores[0].mensaje).toMatch(/MUNAL/)
  })
})

describe('quién puede cargar obras (INBAL-292)', () => {
  const u = (rol: string, acervo: string | null = null) => ({ id: 1, rol, acervo }) as never
  it('editor y responsable con acervo y el superadministrador; contenidos no', () => {
    expect(cargaObras(u('editor', 'MAM'))).toBe(true)
    expect(cargaObras(u('responsable', 'MAM'))).toBe(true)
    expect(cargaObras(u('admin'))).toBe(true)
    expect(cargaObras(u('contenidos'))).toBe(false)
    expect(cargaObras(u('editor'))).toBe(false)
    expect(cargaObras(null)).toBe(false)
  })

  it('una obra nueva nunca entra publicada ni con derechos confirmados', () => {
    const p = prepararFila(fila, catalogos, () => true)
    expect(p.tipo).toBe('valida')
    if (p.tipo !== 'valida') return
    expect(p.alta.publicada).toBe(false)
    expect(['por-confirmar', 'restringida']).toContain(p.alta.derechos)
  })
})

describe('detalles de lectura de la carga', () => {
  it('lee hipervínculos, casillas y celdas sin valor de exceljs', () => {
    expect(valorCelda({ text: 'Ver ficha', hyperlink: 'https://x.invalid' } as never)).toBe(
      'Ver ficha',
    )
    expect(valorCelda(true)).toBe('Sí')
    expect(valorCelda(false)).toBe('No')
    // Un error de fórmula u otro objeto sin texto no se vuelve "[object Object]".
    expect(valorCelda({ error: '#N/A' } as never)).toBe('')
    expect(valorCelda({ formula: 'B2', result: new Date(Date.UTC(1950, 0, 2)) } as never)).toBe(
      '02/01/1950',
    )
  })

  it('un acervo desconocido explica dónde están las claves válidas', () => {
    const p = prepararFila({ ...fila, acervo: 'XYZ' }, catalogos, todos)
    const e = p.tipo === 'error' ? p.errores.find((x) => x.columna === 'Acervo') : undefined
    expect(e).toMatchObject({ campo: 'acervo', valor: 'XYZ' })
    expect(e?.mensaje).toMatch(/^Acervo desconocido/)
    expect(e?.ayuda).toMatch(/hoja Acervos/)
  })

  it('el autor obligatorio lo marca la lectura de SIGROPAM; la técnica, el catálogo', () => {
    const sinAutor = prepararFila({ ...fila, autor: '' }, catalogos, todos)
    expect(sinAutor.tipo === 'error' && sinAutor.errores).toEqual([
      {
        columna: 'Autor',
        campo: 'autor',
        mensaje: 'Falta el autor',
        ayuda: expect.stringMatching(/hoja Autores/),
      },
    ])
    const sinTecnica = prepararFila({ ...fila, tecnica: '' }, catalogos, todos)
    expect(sinTecnica.tipo === 'error' && sinTecnica.errores.map((e) => e.mensaje)).toContain(
      'Falta la técnica.',
    )
  })

  it('la descripción pública y las medidas en texto pasan a la ficha', () => {
    const p = prepararFila(
      { ...fila, descripcion: 'Texto  para el sitio', dimensiones: '39.5 x 48 cm' },
      catalogos,
      todos,
    )
    expect(p.tipo).toBe('valida')
    if (p.tipo !== 'valida') return
    expect(p.datos).toMatchObject({
      descripcion: 'Texto para el sitio',
      dimensiones: '39.5 x 48 cm',
    })
  })
})

// INBAL-310: diagnóstico de cada error y obras que ya existen.
describe('diagnóstico de la carga (INBAL-310)', () => {
  it('cada error dice la columna, el valor rechazado y cómo corregirlo', () => {
    const p = prepararFila({ ...fila, sigropam: '13O61' }, catalogos, todos)
    expect(p.tipo).toBe('error')
    if (p.tipo !== 'error') return
    expect(p.errores[0]).toMatchObject({
      columna: 'No. SIGROPAM',
      campo: 'sigropam',
      valor: '13O61',
      ayuda: expect.stringMatching(/solo el número/),
    })
    const sinFecha = prepararFila({ ...fila, fecha: '' }, catalogos, todos)
    expect(sinFecha.tipo === 'error' && sinFecha.errores[0].ayuda).toMatch(/S\/F/)
  })

  it('ubica cada problema en su celda de la hoja', () => {
    expect([0, 3, 25, 26, 27, 51, 701].map(letraColumna)).toEqual([
      'A',
      'D',
      'Z',
      'AA',
      'AB',
      'AZ',
      'ZZ',
    ])
    expect(
      ubicarProblemas(
        [
          { columna: 'Fecha de creación', campo: 'fecha', mensaje: 'x' },
          { columna: 'Otra', mensaje: 'y' },
        ],
        7,
        { fecha: 3 },
      ),
    ).toEqual([
      { columna: 'Fecha de creación', campo: 'fecha', mensaje: 'x', celda: 'D7' },
      { columna: 'Otra', mensaje: 'y' },
    ])
    expect(ubicarProblemas([], 2, {})).toBeNull()
    expect(ubicarProblemas(null, 2, {})).toBeNull()
  })

  it('un término no reconocido nombra su catálogo y sugiere parecidos sin crear nada', () => {
    const p = prepararFila(
      { ...fila, autor: 'Izquierdo, Mari', tecnica: 'OLEO/TELLA', disciplina: 'Pinturas' },
      catalogos,
      todos,
    )
    expect(p.tipo).toBe('error')
    if (p.tipo !== 'error') return
    const de = (columna: string) => p.errores.find((e) => e.columna === columna)!
    expect(de('Autor').mensaje).toBe('"Izquierdo, Mari" no está en el catálogo de Autores.')
    expect(de('Autor').ayuda).toMatch(/catálogo de Autores: "Izquierdo, María"/)
    expect(de('Autor').ayuda).toMatch(/no crea términos nuevos/)
    expect(de('Técnica').ayuda).toMatch(/"Óleo sobre tela"/)
    expect(de('Disciplina').ayuda).toMatch(/catálogo de Disciplinas: "Pintura"/)
    const nada = prepararFila({ ...fila, disciplina: 'Xqzw' }, catalogos, todos)
    expect(nada.tipo === 'error' && nada.errores[0].ayuda).toMatch(/No hay términos parecidos/)
  })

  it('las sugerencias solo traen términos activos, ordenados por parecido', () => {
    expect(sugerencias(catalogos.autores, 'Maria Izquierdo')).toEqual(['Izquierdo, María'])
    expect(sugerencias(catalogos.autores, 'Autor viejo')).toEqual([])
    expect(sugerencias(catalogos.autores, '')).toEqual([])
    const varios = indiceCatalogo([
      { id: 1, nombre: 'Óleo sobre tela', activo: true },
      { id: 2, nombre: 'Óleo sobre tela y madera', activo: true },
      { id: 3, nombre: 'Grabado', activo: true },
    ])
    expect(sugerencias(varios, 'oleo sobre tel')).toEqual([
      'Óleo sobre tela',
      'Óleo sobre tela y madera',
    ])
  })

  it('el término desactivado explica cómo corregirlo', () => {
    const p = prepararFila({ ...fila, autor: 'Autor viejo' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    const c = clasificar(p, null, todos)
    expect(c.accion === 'error' && c.errores[0]).toMatchObject({
      campo: 'autor',
      valor: 'Autor viejo',
      ayuda: expect.stringMatching(/término vigente/),
    })
  })

  // Fila 2 del archivo de María Izquierdo que mandó Vania (No. SIGROPAM 13061).
  const f13061 = {
    sigropam: '13061',
    titulo: 'Naturaleza muerta (con cepillo de dientes)',
    autor: 'Izquierdo, María',
    fecha: 'S/F',
    periodo: '',
    tecnica: 'Óleo sobre tela',
    disciplina: 'Pintura',
    acervo: 'MAM',
    dimensiones:
      'Obra: 29.3 × 48.5 × 2.0 cm / Soporte: 29.3 × 48.5 × 2 cm / Marco: 55.9 × 74.9 × 5.4 cm / Otras medidas: 29.3 × 48.5 cm',
    medida: '',
    autorVida: '1902-1955',
    descripcion: '',
    fondo: '',
    localizacion: '',
    observaciones: 'Museo de Arte Moderno',
  }

  it('13061: S/F sin años (nunca cero), acervo MAM y dimensiones completas', () => {
    const p = prepararFila(f13061, catalogos, todos)
    expect(p.tipo).toBe('valida')
    if (p.tipo !== 'valida') return
    expect(p.datos).toMatchObject({
      fechaTexto: 'S/F',
      anioInicio: null,
      anioFin: null,
      museo: 'MAM',
      dimensiones: f13061.dimensiones,
      autorCat: 2,
    })
    expect(p.datos.anioInicio).not.toBe(0)
    // Sin medida en la celda no se escriben alto, ancho ni profundidad.
    expect(p.datos).not.toHaveProperty('altoCm')
    expect(p.datos).not.toHaveProperty('descripcion')
  })

  it('volver a cargar 13061 con celdas vacías no borra lo que ya tiene la obra', () => {
    const p = prepararFila(f13061, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    const actual = {
      ...p.datos,
      id: 9,
      autorCat: { id: 2 },
      tecnicaCat: 10,
      disciplinaCat: 20,
      descripcion: 'Obra pictórica con frutas y verduras.',
      altoCm: 29.3,
      anchoCm: 48.5,
      profundidadCm: 2,
      fondo: 'Colección',
    }
    expect(clasificar(p, actual, todos)).toEqual({ accion: 'sin-cambios' })
    // Si cambia la descripción, solo se escribe ese campo, con el valor actual y el propuesto.
    const otra = prepararFila({ ...f13061, descripcion: 'Nueva' }, catalogos, todos)
    if (otra.tipo !== 'valida') throw new Error('debería ser válida')
    const c = clasificar(otra, actual, todos)
    expect(c).toMatchObject({
      accion: 'actualizar',
      escribir: { descripcion: 'Nueva' },
      cambios: [
        {
          campo: 'descripcion',
          antes: 'Obra pictórica con frutas y verduras.',
          ahora: 'Nueva',
        },
      ],
    })
    if (c.accion === 'actualizar') expect(Object.keys(c.escribir)).toEqual(['descripcion'])
  })

  it('una medida que no viene en la celda no borra la que ya tiene la obra', () => {
    const p = prepararFila(
      { ...fila, medida: 'Obra Alto 40 CM Obra Ancho 50 CM' },
      catalogos,
      todos,
    )
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    expect(p.datos).toMatchObject({ altoCm: 40, anchoCm: 50 })
    expect(p.datos).not.toHaveProperty('profundidadCm')
  })
})

describe('base final del INBAL (INBAL-18)', () => {
  it('lee los encabezados en mayúsculas y con guion bajo', () => {
    const m = mapearEncabezados([
      'ID_SIGROPAM',
      'TITULO',
      'AUTOR',
      'VIDA_AUTOR',
      'FECHA_OBRA',
      'TECNICA',
      'DIMENSIONES',
      'ACERVO',
      'DISCIPLINA',
      'FONDO',
      'DESCRIPCIÓN',
      'ARCHIVO_IMAGEN',
    ])
    expect(m.faltan).toEqual([])
    expect(m.indices).toMatchObject({ sigropam: 0, autorVida: 3, fecha: 4, descripcion: 10 })
    expect(m.ignoradas).toEqual(['ARCHIVO_IMAGEN'])
    expect(filaDeEncabezados([['ID_SIGROPAM', 'TITULO']])).toBe(0)
  })
  it('la vida del autor en su columna cuenta para los derechos', () => {
    const base = { ...fila, autor: 'Orozco, José Clemente', autorVida: '1883-1949' }
    const r = prepararFila(base, catalogos, todos, new Date(Date.UTC(2026, 0, 1)))
    expect(r.tipo).toBe('valida')
    if (r.tipo !== 'valida') return
    expect(r.datos).toMatchObject({
      autor: 'Orozco, José Clemente',
      autorCat: 1,
      autorVida: '1883-1949',
    })
    expect(r.datos.autorMuerte).toBe(1949)
    const sinVida = prepararFila({ ...base, autorVida: '' }, catalogos, todos)
    expect(sinVida.tipo === 'valida' && sinVida.datos.autorMuerte).toBeFalsy()
  })
  it('toma los años de AÑO_INICIO_OBRA y AÑO_FIN_OBRA cuando vienen (ordenar y filtrar)', () => {
    const m = mapearEncabezados([
      'ID_SIGROPAM',
      'TITULO',
      'FECHA_OBRA',
      'AÑO_INICIO_OBRA',
      'AÑO_FIN_OBRA',
    ])
    expect(m.indices).toMatchObject({ anioInicio: 3, anioFin: 4 })
    expect(m.ignoradas).toEqual([])
    // "Siglo XX" daría 1901-2000; las columnas dicen 1941-1942.
    const r = prepararFila(
      { ...fila, fecha: 'Siglo XX', anioInicio: '1941', anioFin: '1942' },
      catalogos,
      todos,
    )
    expect(r.tipo === 'valida' && [r.datos.anioInicio, r.datos.anioFin]).toEqual([1941, 1942])
    // Solo una de las dos: la otra toma el mismo año.
    const solo = prepararFila(
      { ...fila, fecha: '1930', anioInicio: '1935', anioFin: '' },
      catalogos,
      todos,
    )
    expect(solo.tipo === 'valida' && [solo.datos.anioInicio, solo.datos.anioFin]).toEqual([
      1935, 1935,
    ])
    // "S/F" en las columnas es sin año: se lee la fecha y no hay aviso.
    const sf = prepararFila(
      { ...fila, fecha: 'S/F', anioInicio: 'S/F', anioFin: 'S/F' },
      catalogos,
      todos,
    )
    expect(sf.tipo === 'valida' && sf.datos.anioInicio).toBeFalsy()
    expect(sf.tipo === 'valida' && sf.avisos.some((a) => /Los años/.test(a.mensaje))).toBe(false)
    // Vacías: se leen de la fecha como antes.
    const vacias = prepararFila(
      { ...fila, fecha: '1930', anioInicio: '', anioFin: '' },
      catalogos,
      todos,
    )
    expect(vacias.tipo === 'valida' && vacias.datos.anioInicio).toBe(1930)
  })
  it('con años inválidos o al revés usa la fecha y avisa', () => {
    for (const [a, b] of [
      ['1942', '1941'],
      ['19x1', ''],
      ['', '3000'],
    ]) {
      const r = prepararFila(
        { ...fila, fecha: '1930', anioInicio: a, anioFin: b },
        catalogos,
        todos,
      )
      expect(r.tipo).toBe('valida')
      if (r.tipo !== 'valida') return
      expect(r.datos.anioInicio).toBe(1930)
      expect(r.avisos.map((x) => x.mensaje).join(' ')).toMatch(
        /Los años no son válidos o están al revés/,
      )
    }
  })
  it('reconoce al autor sin el nombre completo entre paréntesis, sin crear términos', () => {
    const r = prepararFila({ ...fila, autor: 'Izquierdo, María (María Cenobia)' }, catalogos, todos)
    expect(r.tipo === 'valida' && r.datos.autorCat).toBe(2)
  })
  it('acepta varios autores separados por ";" si cada uno está en el catálogo', () => {
    const varios = prepararFila(
      { ...fila, autor: 'IZQUIERDO, MARÍA ;  Orozco, José Clemente, 1883-1949' },
      catalogos,
      todos,
    )
    expect(varios.tipo).toBe('valida')
    if (varios.tipo !== 'valida') return
    expect(varios.datos).toMatchObject({
      autor: 'Izquierdo, María; Orozco, José Clemente',
      autorCat: null,
    })
    // Una obra que ya tiene la liga a un solo autor la pierde y guarda los dos nombres.
    const c = clasificar(varios, { museo: 'MAM', autor: 'Izquierdo, María', autorCat: 2 }, todos)
    expect(c.accion).toBe('actualizar')
    if (c.accion !== 'actualizar') return
    expect(c.escribir).toMatchObject({
      autor: 'Izquierdo, María; Orozco, José Clemente',
      autorCat: null,
    })
    // Si la obra ya los tiene, no hay cambios.
    const igual = clasificar(varios, { ...varios.datos, ...varios.alta }, todos)
    expect(igual.accion).toBe('sin-cambios')
  })
  it('con varios autores nombra los que faltan en el catálogo, sin crear términos', () => {
    const r = prepararFila(
      { ...fila, autor: 'Izquierdo, María; Castro, Casimiro; Auda, L.' },
      catalogos,
      todos,
    )
    expect(r.tipo).toBe('error')
    if (r.tipo !== 'error') return
    expect(r.errores).toHaveLength(1)
    expect(r.errores[0]).toMatchObject({ campo: 'autor' })
    expect(r.errores[0].mensaje).toBe(
      '"Castro, Casimiro", "Auda, L." no están en el catálogo de Autores.',
    )
    expect(r.errores[0].ayuda).toContain('punto y coma')
    const inactivo = prepararFila(
      { ...fila, autor: 'Izquierdo, María; Autor viejo' },
      catalogos,
      todos,
    )
    expect(inactivo.tipo === 'valida' && inactivo.inactivos.map((i) => i.termino.id)).toEqual([3])
  })
})
