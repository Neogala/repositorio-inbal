'use client'

// Lo que la exportación a Excel hace en el navegador (INBAL-327 y 328): cargar exceljs bajo
// demanda, juntar varios archivos en un .zip y descargar.
import type { HojaLibro } from '@/lib/exportar/libro'

export async function armarEnNavegador(hojas: HojaLibro[]): Promise<ArrayBuffer> {
  const [{ default: ExcelJS }, { armarLibro }] = await Promise.all([
    import('exceljs'),
    import('@/lib/exportar/libro'),
  ])
  return armarLibro(() => new ExcelJS.Workbook(), hojas)
}

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function descargar(datos: Blob, nombre: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(datos)
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Después del clic: Safari aún lee la URL al empezar la descarga.
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

export async function comprimir(archivos: { nombre: string; datos: ArrayBuffer }[]) {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const a of archivos) zip.file(a.nombre, a.datos)
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' })
}

// Entrega cada archivo terminado: uno solo se descarga tal cual; pocos se juntan en un .zip
// al final; muchos se descargan conforme se terminan (el navegador puede pedir permiso para
// descargar varios archivos).
export function entregaDeArchivos(base: string, plan: { archivos: number; zip: boolean }) {
  const pendientes: { nombre: string; datos: ArrayBuffer }[] = []
  return {
    entregar: async (datos: ArrayBuffer, parte: number, partes: number) => {
      const { nombreArchivo } = await import('@/lib/exportar/partes')
      const nombre = nombreArchivo(base, parte, partes)
      if (plan.zip) pendientes.push({ nombre, datos })
      else descargar(new Blob([datos], { type: TIPO_XLSX }), nombre)
    },
    terminar: async () => {
      if (plan.zip && pendientes.length) descargar(await comprimir(pendientes), `${base}.zip`)
    },
  }
}

// Mensaje del servidor ({ errors: [{ message }] }) o uno según el estado.
export async function pedirJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { credentials: 'include', ...init })
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as {
      errors?: { message?: string }[]
      error?: string
    } | null
    const { mensajePorEstado } = await import('@/lib/mensajes-error')
    throw new Error(cuerpo?.errors?.[0]?.message ?? cuerpo?.error ?? mensajePorEstado(r.status))
  }
  return r.json() as Promise<T>
}

export const postJson = <T>(url: string, datos: unknown, senal?: AbortSignal) =>
  pedirJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
    signal: senal,
  })
