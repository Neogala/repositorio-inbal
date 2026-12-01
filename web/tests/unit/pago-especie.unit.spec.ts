import { describe, expect, it } from 'vitest'

import {
  clasificar,
  indiceCatalogo,
  prepararFila,
  type Catalogos,
} from '@/lib/importar/carga-obras'
import { COLUMNAS_CARGA, mapearEncabezados } from '@/lib/importar/plantilla-obras'
import { normalizarFila } from '@/lib/importar/sigropam'
import { etiquetaObra } from '@/lib/campos-obra'
import {
  digitosPagoEspecie,
  MENSAJE_PAGO_ESPECIE,
  normalizarPagoEspecie,
  pagoEspecieDeDigitos,
  validarPagoEspecie,
} from '@/lib/pago-especie'

// INBAL-330: No. de Pago en Especie, aparte del No. SIGROPAM.
describe('formato del No. de Pago en Especie', () => {
  it('acepta PE- y cinco dígitos, y vacío', () => {
    expect(validarPagoEspecie('PE-00125')).toBe(true)
    expect(validarPagoEspecie(' pe-00125 ')).toBe(true)
    expect(validarPagoEspecie('')).toBe(true)
    expect(validarPagoEspecie(null)).toBe(true)
    expect(validarPagoEspecie(undefined)).toBe(true)
  })

  it('rechaza lo incompleto con un mensaje que dice cuántos dígitos lleva', () => {
    for (const v of ['PE-125', 'PE-', 'PE0012', '125'])
      expect(validarPagoEspecie(v)).toMatch(/incompleto.*cinco dígitos.*PE-00125/)
  })

  it('rechaza otro formato', () => {
    for (const v of ['PE-001255', 'PX-00125', 'PE-0012A', 'pago 125', '00125-PE'])
      expect(validarPagoEspecie(v)).toBe(MENSAJE_PAGO_ESPECIE)
  })

  it('normaliza sin espacios y en mayúsculas; vacío es null', () => {
    expect(normalizarPagoEspecie(' pe-00125 ')).toBe('PE-00125')
    expect(normalizarPagoEspecie('PE - 00125')).toBe('PE-00125')
    expect(normalizarPagoEspecie('   ')).toBeNull()
    expect(normalizarPagoEspecie(undefined)).toBeNull()
  })

  it('el panel captura solo los dígitos con el prefijo fijo y conserva los ceros', () => {
    expect(digitosPagoEspecie('PE-00125')).toBe('00125')
    expect(digitosPagoEspecie('pe00125')).toBe('00125')
    expect(digitosPagoEspecie('0012a5')).toBe('00125')
    expect(digitosPagoEspecie('1234567')).toBe('12345')
    expect(digitosPagoEspecie(null)).toBe('')
    expect(pagoEspecieDeDigitos('00125')).toBe('PE-00125')
    expect(pagoEspecieDeDigitos('')).toBeNull()
  })

  it('se nombra igual en la bitácora y en la revisión', () => {
    expect(etiquetaObra('pagoEspecie')).toBe('No. de Pago en Especie')
    expect(etiquetaObra('sigropam')).toBe('No. SIGROPAM')
  })
})

const catalogos: Catalogos = {
  autores: indiceCatalogo([{ id: 1, nombre: 'Orozco, José Clemente', activo: true }]),
  tecnicas: indiceCatalogo([{ id: 10, nombre: 'Óleo sobre tela', activo: true }]),
  disciplinas: indiceCatalogo([{ id: 20, nombre: 'Pintura', activo: true }]),
  periodos: indiceCatalogo([]),
}
const fila = {
  sigropam: '67575',
  titulo: 'Paisaje',
  autor: 'Orozco, José Clemente',
  fecha: '1940',
  tecnica: 'Óleo sobre tela',
  disciplina: 'Pintura',
  acervo: 'MAM',
}
const todos = () => true

describe('No. de Pago en Especie en la carga por Excel', () => {
  it('la plantilla trae su propia columna, opcional, después del No. SIGROPAM', () => {
    const i = COLUMNAS_CARGA.findIndex((c) => c.campo === 'pagoEspecie')
    expect(COLUMNAS_CARGA[i - 1].campo).toBe('sigropam')
    expect(COLUMNAS_CARGA[i]).toMatchObject({
      encabezado: 'No. de Pago en Especie',
      obligatoria: false,
      ejemplo: 'PE-00125',
    })
    const m = mapearEncabezados(['No. SIGROPAM', 'Pago en especie', 'Título'])
    expect(m.indices.pagoEspecie).toBe(1)
    expect(mapearEncabezados(['No. de Pago en Especie']).indices.pagoEspecie).toBe(0)
  })

  it('guarda el No. SIGROPAM y el de Pago en Especie juntos, con sus ceros', () => {
    const p = prepararFila({ ...fila, pagoEspecie: 'pe-00125' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    expect(p.datos.pagoEspecie).toBe('PE-00125')
    expect(p.clave).toBe('67575')
    const c = clasificar(p, null, todos)
    expect(c.accion === 'nueva' && c.escribir).toMatchObject({
      sigropam: '67575',
      pagoEspecie: 'PE-00125',
    })
  })

  it('vacío no escribe nada ni borra el que ya tiene la obra', () => {
    const p = prepararFila({ ...fila, pagoEspecie: '' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    expect(p.datos).not.toHaveProperty('pagoEspecie')
    const actual = { ...p.datos, id: 1, pagoEspecie: 'PE-00001', sigropam: '67575' }
    expect(clasificar(p, actual, todos).accion).toBe('sin-cambios')
  })

  it('cambiarlo no toca el No. SIGROPAM', () => {
    const p = prepararFila({ ...fila, pagoEspecie: 'PE-00200' }, catalogos, todos)
    if (p.tipo !== 'valida') throw new Error('debería ser válida')
    const actual = { ...p.datos, id: 1, sigropam: '67575', pagoEspecie: 'PE-00100' }
    const c = clasificar(p, actual, todos)
    expect(c.accion === 'actualizar' && c.escribir).toEqual({ pagoEspecie: 'PE-00200' })
    expect(c.accion === 'actualizar' && c.cambios[0]).toMatchObject({
      etiqueta: 'No. de Pago en Especie',
      antes: 'PE-00100',
      ahora: 'PE-00200',
    })
  })

  it('rechaza el formato malo con la columna, el valor y cómo corregirlo', () => {
    for (const [valor, mensaje] of [
      ['PE-125', /incompleto/],
      ['125', /incompleto/],
      [125, /incompleto/],
      ['PE-001255', /PE- y cinco dígitos/],
      ['A-00125', /PE- y cinco dígitos/],
    ] as const) {
      const p = prepararFila({ ...fila, pagoEspecie: valor }, catalogos, todos)
      expect(p.tipo).toBe('error')
      if (p.tipo !== 'error') continue
      expect(p.errores).toHaveLength(1)
      expect(p.errores[0]).toMatchObject({
        columna: 'No. de Pago en Especie',
        campo: 'pagoEspecie',
        valor: String(valor),
        mensaje: expect.stringMatching(mensaje),
        ayuda: expect.stringMatching(/formato Texto/),
      })
    }
  })

  it('el importador de terminal lo lee si la columna viene y lo valida igual', () => {
    const base = {
      sigropam: '67575',
      titulo: 'PAISAJE',
      autor: 'OROZCO, JOSÉ CLEMENTE, 1883-1949',
      fecha: '1940',
      acervo: 'MUSEO DE ARTE MODERNO',
    }
    const sin = normalizarFila(base)
    expect(sin.estado === 'ok' && sin.obra.pagoEspecie).toBeNull()
    const con = normalizarFila({ ...base, pagoEspecie: 'PE-00125' })
    expect(con.estado === 'ok' && con.obra.pagoEspecie).toBe('PE-00125')
    const mal = normalizarFila({ ...base, pagoEspecie: 'PE-12' })
    expect(mal.estado === 'error' && mal.errores).toEqual([
      { campo: 'pagoEspecie', mensaje: expect.stringMatching(/incompleto/) },
    ])
  })
})
