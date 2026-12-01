// Cuentas del selector de acercamientos de las curadurías (INBAL-269).
//
// En el recorrido la imagen llena el cuadro (object-fit: cover) y cada detalle aplica
// `transform-origin: X% Y%` y `transform: scale(zoom)`. X y Y son, por tanto, un punto
// del cuadro (no del archivo completo) que se queda quieto mientras la imagen crece.
// Con eso, la zona que queda a la vista es un recuadro de lado 1/zoom cuya esquina
// superior izquierda está en X·(1 − 1/zoom), Y·(1 − 1/zoom). Aquí se pasa de esos
// números al recuadro que dibuja el editor y de vuelta, sin cambiar lo que se guarda.

export const ZOOM_MIN = 1
export const ZOOM_MAX = 4

export type Acercamiento = { x: number; y: number; zoom: number }
// Recuadro visible en fracciones del cuadro (0 a 1): esquina superior izquierda y lado.
export type Recuadro = { izquierda: number; arriba: number; lado: number }

const limitar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const numero = (v: unknown, otro: number) => (typeof v === 'number' && Number.isFinite(v) ? v : otro)

// Valores como los guarda el panel: X y Y enteros de 0 a 100, zoom con un decimal.
export function normalizar(a: Partial<Record<keyof Acercamiento, unknown>>): Acercamiento {
  return {
    x: Math.round(limitar(numero(a.x, 50), 0, 100)),
    y: Math.round(limitar(numero(a.y, 50), 0, 100)),
    zoom: Math.round(limitar(numero(a.zoom, 1), ZOOM_MIN, ZOOM_MAX) * 10) / 10,
  }
}

export function aRecuadro(a: Acercamiento): Recuadro {
  const lado = 1 / a.zoom
  return { izquierda: (a.x / 100) * (1 - lado), arriba: (a.y / 100) * (1 - lado), lado }
}

// Sin acercar no hay hacia dónde: X y Y se conservan para no perder lo que había.
export function deRecuadro(r: Recuadro, antes: Acercamiento): Acercamiento {
  const lado = limitar(r.lado, 1 / ZOOM_MAX, 1)
  const zoom = 1 / lado
  const libre = 1 - lado
  if (libre < 1e-6) return normalizar({ x: antes.x, y: antes.y, zoom })
  return normalizar({
    x: (limitar(r.izquierda, 0, libre) / libre) * 100,
    y: (limitar(r.arriba, 0, libre) / libre) * 100,
    zoom,
  })
}

// Mueve el recuadro sin que se salga del cuadro.
export function mover(r: Recuadro, dx: number, dy: number): Recuadro {
  const libre = 1 - r.lado
  return {
    lado: r.lado,
    izquierda: limitar(r.izquierda + dx, 0, libre),
    arriba: limitar(r.arriba + dy, 0, libre),
  }
}

// Coloca el centro del recuadro en un punto (tocar o dar clic en la imagen).
export function centrarEn(r: Recuadro, cx: number, cy: number): Recuadro {
  return mover({ ...r, izquierda: 0, arriba: 0 }, cx - r.lado / 2, cy - r.lado / 2)
}

// Cambia el zoom conservando el centro de la zona elegida.
export function conZoom(a: Acercamiento, zoom: number): Acercamiento {
  const r = aRecuadro(a)
  const nuevo = 1 / (Math.round(limitar(zoom, ZOOM_MIN, ZOOM_MAX) * 10) / 10)
  return deRecuadro(centrarEn({ ...r, lado: nuevo }, r.izquierda + r.lado / 2, r.arriba + r.lado / 2), a)
}

// Arrastre de la esquina inferior derecha: la esquina opuesta queda fija mientras quepa.
export function redimensionar(r: Recuadro, px: number, py: number): Recuadro {
  const lado = limitar(Math.max(px - r.izquierda, py - r.arriba), 1 / ZOOM_MAX, 1)
  return { lado, izquierda: Math.min(r.izquierda, 1 - lado), arriba: Math.min(r.arriba, 1 - lado) }
}

export const zoomTexto = (z: number) => `${z.toLocaleString('es-MX', { minimumFractionDigits: 1 })}×`

// Texto para lectores de pantalla y para el resumen bajo el selector.
export function describir(a: Acercamiento): string {
  if (a.zoom <= 1) return 'Sin acercamiento: se ve la obra completa.'
  const h = a.x < 34 ? 'izquierda' : a.x > 66 ? 'derecha' : 'centro'
  const v = a.y < 34 ? 'arriba' : a.y > 66 ? 'abajo' : 'centro'
  const donde = h === v ? 'el centro' : v === 'centro' ? `la ${h}` : h === 'centro' ? `${v}` : `${v} a la ${h}`
  return `Acercamiento de ${zoomTexto(a.zoom)} hacia ${donde} (X ${a.x}, Y ${a.y}).`
}
