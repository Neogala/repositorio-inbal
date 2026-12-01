import { describe, expect, it } from 'vitest'

import {
  claveDeArchivo,
  claveDeObra,
  esPagoEspecie,
  identificadorDe,
  normalizarClave,
} from '@/lib/clave-obra'
import { filaInvestigacion } from '@/lib/exportar/investigacion'
import { filaObra, filasImagenes } from '@/lib/exportar/obras'
import { citasDe, sigropamVisible, type RegistroInvestigacion } from '@/lib/filtros-investigacion'
import {
  clasificar,
  columnaDeClave,
  indiceCatalogo,
  nombreDeClave,
  prepararFila,
  type Catalogos,
} from '@/lib/importar/carga-obras'
import { COLUMNAS_CARGA } from '@/lib/importar/plantilla-obras'
import { MENSAJE_SIN_IDENTIFICADOR, normalizarFila } from '@/lib/importar/sigropam'
import { mensajePagoOcupado } from '@/lib/pago-especie'

// INBAL-330: obras de Pago en Especie sin No. SIGROPAM. Se identifican por su No. de Pago en
// Especie: URL de la ficha, nombre de la imagen y llave de la carga por Excel.
describe('clave pública de la obra', () => {
  it('es el No. SIGROPAM o, si no hay, el No. de Pago en Especie', () => {
    expect(claveDeObra({ sigropam: '13061', pagoEspecie: 'PE-00125' })).toBe('13061')
    expect(claveDeObra({ sigropam: ' 13061 ' })).toBe('13061')
    expect(claveDeObra({ sigropam: null, pagoEspecie: 'pe-00125' })).toBe('PE-00125')
    expect(claveDeObra({ sigropam: '', pagoEspecie: 'PE-00125', sinSigropam: true })).toBe(
      'PE-00125',
    )
    // Marcada sin SIGROPAM, un número viejo no cuenta.
    expect(claveDeObra({ sigropam: '13061', pagoEspecie: 'PE-00125', sinSigropam: true })).toBe(
      'PE-00125',
    )
    expect(claveDeObra({})).toBeNull()
  })

  it('la ruta acepta dígitos o PE-XXXXX y nada más', () => {
    expect(normalizarClave('13061')).toBe('13061')
    expect(normalizarClave('pe-00125')).toBe('PE-00125')
    expect(normalizarClave(' PE-00125 ')).toBe('PE-00125')
    expect(normalizarClave('PE%2D00125')).toBe('PE-00125')
    for (const v of ['PE-125', 'PE-001255', 'abc', '', null, '13061;drop', '%E0%A4%A', '1'.repeat(21)])
      expect(normalizarClave(v)).toBeNull()
    expect(esPagoEspecie('PE-00125')).toBe(true)
    expect(esPagoEspecie('13061')).toBe(false)
    expect(esPagoEspecie(null)).toBe(false)
  })

  it('el nombre de la imagen lleva el SIGROPAM o el PE', () => {
    expect(claveDeArchivo('MAM_10494.jpg')).toBe('10494')
    expect(claveDeArchivo('MAM_10494-1.jpg')).toBe('10494')
    expect(claveDeArchivo('MAM_PE-00125.jpg')).toBe('PE-00125')
    expect(claveDeArchivo('mam_pe-00125-2.TIF')).toBe('PE-00125')
    expect(claveDeArchivo('PE-00125.jpg')).toBe('PE-00125')
    expect(claveDeArchivo('PE-00125-1.png')).toBe('PE-00125')
    // Un número suelto no se asocia (así era antes); tampoco un PE incompleto.
    for (const n of ['10494.jpg', 'PE-125.jpg', 'foto.jpg', 'MAM_PE-00125', '', null])
      expect(claveDeArchivo(n)).toBeNull()
  })

  it('la ficha nombra el identificador que tiene la obra', () => {
    expect(identificadorDe({ sigropam: '13061', pagoEspecie: 'PE-00125' })).toEqual({
      etiqueta: 'No. SIGROPAM',
      valor: '13061',
    })
    expect(identificadorDe({ sigropam: null, pagoEspecie: 'PE-00125', sinSigropam: true })).toEqual(
      { etiqueta: 'No. de Pago en Especie', valor: 'PE-00125' },
    )
    // El público no lee pagoEspecie (es interno): sale de la clave pública.
    expect(identificadorDe({ sigropam: null, clavePublica: 'PE-00125' })).toEqual({
      etiqueta: 'No. de Pago en Especie',
      valor: 'PE-00125',
    })
    expect(identificadorDe({})).toEqual({ etiqueta: 'No. de Pago en Especie', valor: '' })
  })

  it('el aviso de número repetido dice que ya está en otra obra', () => {
    expect(mensajePagoOcupado('PE-00125', { sigropam: '13061' })).toBe(
      'El No. de Pago en Especie PE-00125 ya está registrado en otra obra (No. SIGROPAM 13061).',
    )
    expect(mensajePagoOcupado('PE-00125', { sigropam: null, titulo: 'Paisaje' })).toBe(
      'El No. de Pago en Especie PE-00125 ya está registrado en otra obra («Paisaje»).',
    )
    expect(mensajePagoOcupado('PE-00125', {})).toBe(
      'El No. de Pago en Especie PE-00125 ya está registrado en otra obra.',
    )
  })
})

const catalogos: Catalogos = {
  autores: indiceCatalogo([{ id: 1, nombre: 'Orozco, José Clemente', activo: true }]),
  tecnicas: indiceCatalogo([{ id: 10, nombre: 'Óleo sobre tela', activo: true }]),
  disciplinas: indiceCatalogo([{ id: 20, nombre: 'Pintura', activo: true }]),
  periodos: indiceCatalogo([]),
}
const fila = {
  sigropam: '',
  pagoEspecie: 'PE-00125',
  titulo: 'Paisaje',
  autor: 'Orozco, José Clemente',
  fecha: '1940',
  tecnica: 'Óleo sobre tela',
  disciplina: 'Pintura',
  acervo: 'MAM',
}
const todos = () => true

describe('carga por Excel de una obra sin No. SIGROPAM', () => {
  it('sin SIGROPAM pero con PE válido se crea marcada y con el PE de llave', () => {
    const p = prepararFila(fila, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    expect(p.clave).toBe('PE-00125')
    expect(p.alta).toMatchObject({ sigropam: null, sinSigropam: true })
    const c = clasificar(p, null, todos)
    expect(c.accion === 'nueva' && c.escribir).toMatchObject({
      sigropam: null,
      sinSigropam: true,
      pagoEspecie: 'PE-00125',
    })
  })

  it('al volver a cargarla se reconoce por su PE y no cambia nada', () => {
    const p = prepararFila(fila, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    const actual = { ...p.datos, id: 9, sigropam: null, sinSigropam: true, clavePublica: 'PE-00125' }
    expect(clasificar(p, actual, todos).accion).toBe('sin-cambios')
  })

  it('con SIGROPAM la obra se crea como siempre, sin la casilla', () => {
    const p = prepararFila({ ...fila, sigropam: '67575' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    expect(p.clave).toBe('67575')
    expect(p.alta).toMatchObject({ sigropam: '67575' })
    expect(p.alta).not.toHaveProperty('sinSigropam')
  })

  it('sin ninguno de los dos números la fila es un error claro en la columna No. SIGROPAM', () => {
    const p = prepararFila({ ...fila, pagoEspecie: '' }, catalogos, todos)
    expect(p.tipo).toBe('error')
    if (p.tipo !== 'error') return
    expect(p.clave).toBe('')
    expect(p.errores[0]).toMatchObject({
      columna: 'No. SIGROPAM',
      campo: 'sigropam',
      mensaje: MENSAJE_SIN_IDENTIFICADOR,
      ayuda: expect.stringMatching(/deja la celda vacía y escribe su No. de Pago en Especie/),
    })
  })

  it('sin SIGROPAM y con un PE mal escrito, el error va en su columna', () => {
    const p = prepararFila({ ...fila, pagoEspecie: 'PE-12' }, catalogos, todos)
    expect(p.tipo).toBe('error')
    if (p.tipo !== 'error') return
    expect(p.clave).toBe('PE-12')
    expect(p.errores.map((e) => e.campo)).toEqual(['pagoEspecie'])
  })

  it('una obra de otro acervo se señala en la columna de su clave', () => {
    const p = prepararFila(fila, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    const c = clasificar(p, { id: 1, museo: 'MUNAL' }, (m) => m === 'MAM')
    expect(c.accion === 'error' && c.errores[0]).toMatchObject({
      columna: 'No. de Pago en Especie',
      campo: 'pagoEspecie',
      valor: 'PE-00125',
    })
    expect(columnaDeClave('13061')).toEqual({ columna: 'No. SIGROPAM', campo: 'sigropam' })
    expect(nombreDeClave('PE-00125')).toBe('No. de Pago en Especie')
    expect(nombreDeClave('13061')).toBe('No. SIGROPAM')
  })

  it('la plantilla explica que la celda del SIGROPAM puede ir vacía', () => {
    const sig = COLUMNAS_CARGA.find((c) => c.campo === 'sigropam')!
    const pe = COLUMNAS_CARGA.find((c) => c.campo === 'pagoEspecie')!
    expect(sig.formato).toMatch(/no tiene No. SIGROPAM, deja la celda vacía/)
    expect(pe.formato).toMatch(/Obligatorio si la obra no tiene No. SIGROPAM/)
  })

  it('el importador de terminal acepta la fila sin SIGROPAM con su PE', () => {
    const base = {
      sigropam: '',
      titulo: 'PAISAJE',
      autor: 'OROZCO, JOSÉ CLEMENTE, 1883-1949',
      fecha: '1940',
      acervo: 'MUSEO DE ARTE MODERNO',
    }
    const r = normalizarFila({ ...base, pagoEspecie: 'pe-00125' })
    expect(r.estado === 'ok' && r.obra).toMatchObject({
      sigropam: null,
      sinSigropam: true,
      clave: 'PE-00125',
    })
    const sin = normalizarFila(base)
    expect(sin).toEqual({
      estado: 'error',
      sigropam: '',
      errores: [{ campo: 'sigropam', mensaje: MENSAJE_SIN_IDENTIFICADOR }],
    })
    // Otros errores se juntan con el de la llave faltante.
    const mal = normalizarFila({ ...base, titulo: '' })
    expect(mal.estado === 'error' && mal.errores.map((e) => e.campo)).toEqual([
      'sigropam',
      'titulo',
    ])
    const baja = normalizarFila({ ...base, pagoEspecie: 'PE-00125', acervo: 'BAJA' })
    expect(baja.estado === 'descartada' || baja.estado === 'error').toBe(true)
    if (baja.estado !== 'ok') expect(baja.sigropam).toBe('PE-00125')
  })
})

describe('Investigación y exportación con una obra sin No. SIGROPAM', () => {
  const registro: RegistroInvestigacion = {
    sigropam: '',
    clave: 'PE-00125',
    titulo: 'Paisaje',
    autor: 'Orozco, José Clemente',
    anio: 1940,
    fechaTexto: '1940',
    periodo: '',
    disciplina: 'Pintura',
    tecnica: '',
    museo: 'MAM',
    museoNombre: 'Museo de Arte Moderno',
    ubicacion: '',
  }

  it('la columna No. SIGROPAM y la liga usan su PE', () => {
    expect(sigropamVisible(registro)).toBe('PE-00125 (Pago en Especie)')
    expect(sigropamVisible({ sigropam: '13061', clave: '13061' })).toBe('13061')
    expect(sigropamVisible({ sigropam: '', clave: '' })).toBe('')
    const f = filaInvestigacion(registro, 'https://s.example')
    expect(f.sigropam).toBe('')
    expect(f.enlace).toBe('https://s.example/obras/PE-00125')
    expect(citasDe(registro, 'https://s.example').apa).toContain('https://s.example/obras/PE-00125')
  })

  it('el Excel del panel deja vacío el SIGROPAM y trae el PE, como para volver a cargarlo', () => {
    const fila = filaObra({
      id: 7,
      sigropam: null,
      clavePublica: 'PE-00125',
      pagoEspecie: 'PE-00125',
      museo: 'MAM',
      imagen: { id: 3, filename: 'MAM_PE-00125.jpg', url: '/m/MAM_PE-00125.jpg' },
    })
    expect(fila.sigropam).toBeNull()
    expect(fila.pagoEspecie).toBe('PE-00125')
    const [img] = filasImagenes(
      {
        id: 7,
        sigropam: null,
        clavePublica: 'PE-00125',
        imagen: { id: 3, filename: 'MAM_PE-00125.jpg', url: '/m/MAM_PE-00125.jpg' },
      },
      'https://s.example',
    )
    expect(img).toMatchObject({ sigropam: 'PE-00125', archivo: 'MAM_PE-00125.jpg' })
  })
})
