// Reparto de una exportación a Excel en lotes (peticiones) y archivos (INBAL-327 y 328).
//
// Cada lote es una petición corta: el servidor arma sus filas y miniaturas y responde en
// segundos, lejos del límite de 300 s de Vercel y de los 4.5 MB por respuesta. El navegador
// junta los lotes de cada archivo y lo arma con exceljs. Si un lote falla se reintenta; si
// sigue fallando, la exportación se detiene y "Reintentar" sigue desde ese lote. Nunca se
// omite una obra: lo que no se pudo leer se informa.
import type { Miniatura, Valor } from './libro'

export type Incidencia = { sigropam?: string | null; titulo?: string | null; motivo: string }

export type Lote = {
  obras: Record<string, Valor>[]
  imagenes?: Record<string, Valor>[]
  miniaturas?: Miniatura[]
  incidencias?: Incidencia[]
}

export type Tamanos = { porLote: number; porArchivo: number }

// Con miniaturas cada lote pesa ~10 KB por obra (JPEG en base64); cada archivo, ~8 KB.
export const TAMANOS_PANEL = {
  conMiniaturas: { porLote: 200, porArchivo: 2_000 },
  sinMiniaturas: { porLote: 1_000, porArchivo: 10_000 },
} satisfies Record<string, Tamanos>

// Investigación (sitio público): lotes más chicos para que quepan en la caché de datos de
// Next (2 MB por entrada).
export const TAMANOS_SITIO = {
  conMiniaturas: { porLote: 100, porArchivo: 2_000 },
  sinMiniaturas: { porLote: 1_000, porArchivo: 10_000 },
} satisfies Record<string, Tamanos>

// Con más archivos que esto se descargan uno por uno al terminar cada uno; con menos, juntos
// en un .zip (el navegador no tiene que guardar decenas de archivos pesados a la vez).
export const MAX_ARCHIVOS_ZIP = 5

export type Plan = {
  total: number
  archivos: number
  porArchivo: number
  porLote: number
  lotes: number
  zip: boolean
}

export function planExportacion(total: number, t: Tamanos): Plan {
  const archivos = total > 0 ? Math.ceil(total / t.porArchivo) : 0
  return {
    total,
    archivos,
    porArchivo: t.porArchivo,
    porLote: t.porLote,
    lotes: Math.ceil(total / t.porLote),
    zip: archivos > 1 && archivos <= MAX_ARCHIVOS_ZIP,
  }
}

const dos = (n: number) => String(n).padStart(2, '0')

export function nombreArchivo(base: string, parte: number, partes: number) {
  return partes > 1 ? `${base}-parte-${dos(parte)}-de-${dos(partes)}.xlsx` : `${base}.xlsx`
}

export const fechaArchivo = (d = new Date()) =>
  `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`

export type Avance = {
  hechas: number
  total: number
  archivo: number
  archivos: number
  fase: 'datos' | 'archivo'
}

// Lo ya hecho de una exportación: llamarla otra vez con el mismo estado sigue donde quedó.
export type EstadoExportacion = {
  archivo: number
  // Lotes del archivo en curso y cuántas posiciones cubre cada uno.
  lotes: { lote: Lote; pedidas: number }[]
  hechas: number
  incidencias: Incidencia[]
}

export const estadoInicial = (): EstadoExportacion => ({
  archivo: 0,
  lotes: [],
  hechas: 0,
  incidencias: [],
})

export class ExportacionDetenida extends Error {}

export async function exportarEnArchivos(o: {
  plan: Plan
  estado: EstadoExportacion
  // Obras desde la posición `desde` (contada desde 0) del total confirmado.
  pedirLote: (desde: number, cantidad: number) => Promise<Lote>
  // Arma un archivo con los lotes de esa parte (contada desde 1).
  armar: (lotes: Lote[], parte: number, partes: number) => Promise<ArrayBuffer>
  // Recibe cada archivo terminado.
  entregar: (datos: ArrayBuffer, parte: number, partes: number) => void | Promise<void>
  alAvanzar?: (a: Avance) => void
  senal?: AbortSignal
  reintentos?: number
  espera?: (ms: number) => Promise<void>
}): Promise<{ exportadas: number; incidencias: Incidencia[] }> {
  const { plan, estado, reintentos = 2 } = o
  const espera = o.espera ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const detener = () => {
    if (o.senal?.aborted) throw new ExportacionDetenida('Exportación cancelada.')
  }
  const avisar = (fase: Avance['fase']) =>
    o.alAvanzar?.({
      hechas: estado.hechas,
      total: plan.total,
      archivo: estado.archivo + 1,
      archivos: plan.archivos,
      fase,
    })

  while (estado.archivo < plan.archivos) {
    const inicio = estado.archivo * plan.porArchivo
    const fin = Math.min(plan.total, inicio + plan.porArchivo)
    let desde = inicio + estado.lotes.reduce((n, l) => n + l.pedidas, 0)
    while (desde < fin) {
      detener()
      avisar('datos')
      const cantidad = Math.min(plan.porLote, fin - desde)
      let lote: Lote | null = null
      for (let intento = 0; !lote; intento++) {
        try {
          lote = await o.pedirLote(desde, cantidad)
        } catch (e) {
          detener()
          if (intento >= reintentos) throw e
          await espera(1000 * 2 ** intento)
        }
      }
      // Un lote con menos obras de las pedidas se informa; esas posiciones no se vuelven a pedir.
      if (lote.obras.length < cantidad)
        lote = {
          ...lote,
          incidencias: [
            ...(lote.incidencias ?? []),
            {
              motivo: `Se pidieron ${cantidad} fichas y llegaron ${lote.obras.length}: las demás ya no están disponibles (se borraron o cambiaron durante la exportación).`,
            },
          ],
        }
      estado.lotes.push({ lote, pedidas: cantidad })
      estado.hechas += lote.obras.length
      desde += cantidad
    }
    detener()
    avisar('archivo')
    const lotes = estado.lotes.map((l) => l.lote)
    const datos = await o.armar(lotes, estado.archivo + 1, plan.archivos)
    await o.entregar(datos, estado.archivo + 1, plan.archivos)
    for (const l of lotes) estado.incidencias.push(...(l.incidencias ?? []))
    estado.lotes = []
    estado.archivo++
  }
  return { exportadas: estado.hechas, incidencias: estado.incidencias }
}
