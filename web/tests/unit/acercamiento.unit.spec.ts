import { describe, expect, it } from 'vitest'

import {
  aRecuadro,
  centrarEn,
  conZoom,
  deRecuadro,
  describir,
  mover,
  normalizar,
  redimensionar,
} from '@/lib/acercamiento'

// Lo que hace el recorrido: transform-origin X% Y% y scale(zoom) sobre la imagen que llena el
// cuadro. Un punto p (fracción del cuadro) termina en origen + zoom · (p − origen).
const transformar = (p: number, origen: number, zoom: number) => origen + zoom * (p - origen)

describe('aRecuadro', () => {
  it('el recuadro elegido es justo lo que el recorrido deja a la vista', () => {
    for (const a of [
      { x: 30, y: 70, zoom: 2.5 },
      { x: 0, y: 100, zoom: 4 },
      { x: 50, y: 50, zoom: 1.3 },
    ]) {
      const r = aRecuadro(a)
      expect(transformar(r.izquierda, a.x / 100, a.zoom)).toBeCloseTo(0)
      expect(transformar(r.izquierda + r.lado, a.x / 100, a.zoom)).toBeCloseTo(1)
      expect(transformar(r.arriba, a.y / 100, a.zoom)).toBeCloseTo(0)
      expect(transformar(r.arriba + r.lado, a.y / 100, a.zoom)).toBeCloseTo(1)
    }
  })

  it('zoom 1 es el cuadro completo', () => {
    expect(aRecuadro({ x: 20, y: 80, zoom: 1 })).toEqual({ izquierda: 0, arriba: 0, lado: 1 })
  })
})

describe('deRecuadro', () => {
  it('ida y vuelta conserva los valores', () => {
    const a = { x: 35, y: 62, zoom: 2.4 }
    expect(deRecuadro(aRecuadro(a), a)).toEqual(a)
  })

  it('sin acercamiento conserva X y Y de antes', () => {
    expect(deRecuadro({ izquierda: 0, arriba: 0, lado: 1 }, { x: 20, y: 30, zoom: 2 })).toEqual({
      x: 20,
      y: 30,
      zoom: 1,
    })
  })

  it('no deja el recuadro fuera del cuadro ni más chico que el zoom máximo', () => {
    expect(deRecuadro({ izquierda: 0.9, arriba: -1, lado: 0.1 }, { x: 50, y: 50, zoom: 1 })).toEqual({
      x: 100,
      y: 0,
      zoom: 4,
    })
  })
})

describe('normalizar', () => {
  it('redondea y limita lo que llega del formulario', () => {
    expect(normalizar({ x: 33.6, y: -4, zoom: 2.04 })).toEqual({ x: 34, y: 0, zoom: 2 })
    expect(normalizar({ x: 120, y: 50, zoom: 9 })).toEqual({ x: 100, y: 50, zoom: 4 })
  })

  it('campos vacíos toman los valores por defecto del esquema', () => {
    expect(normalizar({ x: null, y: undefined, zoom: Number.NaN })).toEqual({ x: 50, y: 50, zoom: 1 })
  })
})

describe('mover y centrarEn', () => {
  it('mover se detiene en los bordes', () => {
    const r = { izquierda: 0.2, arriba: 0.2, lado: 0.5 }
    expect(mover(r, 1, -1)).toEqual({ izquierda: 0.5, arriba: 0, lado: 0.5 })
  })

  it('centrarEn pone el centro en el punto si cabe', () => {
    const r = centrarEn({ izquierda: 0, arriba: 0, lado: 0.4 }, 0.5, 0.9)
    expect(r.izquierda).toBeCloseTo(0.3)
    expect(r.arriba).toBeCloseTo(0.6)
  })
})

describe('conZoom', () => {
  it('acerca manteniendo el centro de la zona', () => {
    const a = { x: 50, y: 50, zoom: 2 }
    expect(conZoom(a, 3)).toEqual({ x: 50, y: 50, zoom: 3 })
    const r0 = aRecuadro({ x: 20, y: 80, zoom: 2 })
    const r1 = aRecuadro(conZoom({ x: 20, y: 80, zoom: 2 }, 3))
    expect(r1.izquierda + r1.lado / 2).toBeCloseTo(r0.izquierda + r0.lado / 2, 1)
    expect(r1.arriba + r1.lado / 2).toBeCloseTo(r0.arriba + r0.lado / 2, 1)
  })

  it('respeta los límites de 1 a 4', () => {
    expect(conZoom({ x: 50, y: 50, zoom: 2 }, 0.2).zoom).toBe(1)
    expect(conZoom({ x: 50, y: 50, zoom: 2 }, 7).zoom).toBe(4)
  })
})

describe('redimensionar', () => {
  it('la esquina superior izquierda queda fija', () => {
    expect(redimensionar({ izquierda: 0.1, arriba: 0.2, lado: 0.5 }, 0.4, 0.5)).toEqual({
      izquierda: 0.1,
      arriba: 0.2,
      lado: 0.30000000000000004,
    })
  })

  it('si ya no cabe, recorre el recuadro hacia dentro', () => {
    expect(redimensionar({ izquierda: 0.6, arriba: 0.6, lado: 0.3 }, 1.8, 1.8)).toEqual({
      izquierda: 0,
      arriba: 0,
      lado: 1,
    })
  })

  it('no baja de la cuarta parte (zoom 4)', () => {
    expect(redimensionar({ izquierda: 0.5, arriba: 0.5, lado: 0.3 }, 0.5, 0.5).lado).toBe(0.25)
  })
})

describe('describir', () => {
  it('nombra la zona en palabras', () => {
    expect(describir({ x: 50, y: 50, zoom: 1 })).toBe('Sin acercamiento: se ve la obra completa.')
    expect(describir({ x: 50, y: 50, zoom: 2 })).toBe('Acercamiento de 2.0× hacia el centro (X 50, Y 50).')
    expect(describir({ x: 10, y: 50, zoom: 2.5 })).toBe('Acercamiento de 2.5× hacia la izquierda (X 10, Y 50).')
    expect(describir({ x: 50, y: 90, zoom: 3 })).toBe('Acercamiento de 3.0× hacia abajo (X 50, Y 90).')
    expect(describir({ x: 90, y: 5, zoom: 3 })).toBe('Acercamiento de 3.0× hacia arriba a la derecha (X 90, Y 5).')
  })
})
