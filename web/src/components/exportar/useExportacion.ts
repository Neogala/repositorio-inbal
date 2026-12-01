'use client'

// Estado de una exportación a Excel en curso (INBAL-327 y 328): avance, error con
// "Reintentar" desde el lote que falló y cancelar. La interfaz la pone cada sitio.
import { useCallback, useRef, useState } from 'react'

import {
  ExportacionDetenida,
  estadoInicial,
  exportarEnArchivos,
  type Avance,
  type EstadoExportacion,
  type Incidencia,
  type Lote,
  type Plan,
} from '@/lib/exportar/partes'

import { entregaDeArchivos } from './archivos'

export type Ejecucion = {
  plan: Plan
  base: string
  pedirLote: (desde: number, cantidad: number, senal: AbortSignal) => Promise<Lote>
  armar: (lotes: Lote[], parte: number, partes: number) => Promise<ArrayBuffer>
  // Al terminar, cancelar o fallar (para la bitácora).
  alCerrar?: (r: {
    estado: 'terminada' | 'cancelada' | 'fallida'
    exportadas: number
    archivos: number
    incidencias: Incidencia[]
  }) => void | Promise<void>
}

export type Fase = 'inactiva' | 'corriendo' | 'error' | 'lista' | 'cancelada'

export function useExportacion() {
  const [fase, setFase] = useState<Fase>('inactiva')
  const [avance, setAvance] = useState<Avance | null>(null)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{
    exportadas: number
    archivos: number
    incidencias: Incidencia[]
  } | null>(null)
  const ejecucion = useRef<Ejecucion | null>(null)
  const estado = useRef<EstadoExportacion>(estadoInicial())
  const entrega = useRef<ReturnType<typeof entregaDeArchivos> | null>(null)
  const control = useRef<AbortController | null>(null)

  const correr = useCallback(async () => {
    const e = ejecucion.current
    if (!e) return
    const c = new AbortController()
    control.current = c
    setFase('corriendo')
    setMensaje(null)
    try {
      const r = await exportarEnArchivos({
        plan: e.plan,
        estado: estado.current,
        pedirLote: (desde, cantidad) => e.pedirLote(desde, cantidad, c.signal),
        armar: e.armar,
        entregar: (datos, parte, partes) => entrega.current!.entregar(datos, parte, partes),
        alAvanzar: setAvance,
        senal: c.signal,
      })
      await entrega.current!.terminar()
      const final = { ...r, archivos: e.plan.archivos }
      // Primero la bitácora: "Listo" sale cuando ya quedó registrada.
      await e.alCerrar?.({ estado: 'terminada', ...final })
      setResultado(final)
      setFase('lista')
    } catch (err) {
      if (err instanceof ExportacionDetenida || c.signal.aborted) {
        setFase('cancelada')
        await e.alCerrar?.({
          estado: 'cancelada',
          exportadas: estado.current.hechas,
          archivos: estado.current.archivo,
          incidencias: estado.current.incidencias,
        })
        return
      }
      setMensaje(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo generar la exportación. Revisa tu conexión e intenta de nuevo.',
      )
      setFase('error')
    }
  }, [])

  const iniciar = useCallback(
    (e: Ejecucion) => {
      ejecucion.current = e
      estado.current = estadoInicial()
      entrega.current = entregaDeArchivos(e.base, e.plan)
      setResultado(null)
      setAvance({
        hechas: 0,
        total: e.plan.total,
        archivo: 1,
        archivos: e.plan.archivos,
        fase: 'datos',
      })
      return correr()
    },
    [correr],
  )

  // Sigue desde el lote que falló: lo ya hecho no se vuelve a pedir.
  const reintentar = useCallback(() => correr(), [correr])

  const cancelar = useCallback(async () => {
    if (fase === 'corriendo') {
      control.current?.abort()
      return
    }
    // Detenida por un error: también se anota en la bitácora.
    if (fase === 'error' && ejecucion.current) {
      setFase('cancelada')
      await ejecucion.current.alCerrar?.({
        estado: 'fallida',
        exportadas: estado.current.hechas,
        archivos: estado.current.archivo,
        incidencias: estado.current.incidencias,
      })
    }
  }, [fase])

  const reiniciar = useCallback(() => {
    ejecucion.current = null
    setFase('inactiva')
    setAvance(null)
    setMensaje(null)
    setResultado(null)
  }, [])

  return { fase, avance, mensaje, resultado, iniciar, reintentar, cancelar, reiniciar }
}

export function textoAvance(a: Avance | null, fase: Fase): string {
  if (!a || fase !== 'corriendo') return ''
  const archivo = a.archivos > 1 ? ` · archivo ${a.archivo} de ${a.archivos}` : ''
  if (a.fase === 'archivo') return `Armando el archivo${archivo}…`
  return `Preparando ${a.hechas.toLocaleString('es-MX')} de ${a.total.toLocaleString('es-MX')} fichas${archivo}…`
}
