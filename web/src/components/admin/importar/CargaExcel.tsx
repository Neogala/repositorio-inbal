'use client'

// Carga de obras por Excel (INBAL-294): elegir archivo -> validar -> vista previa -> confirmar ->
// aplicar por lotes -> resultado. El archivo se lee aquí, en el navegador, y viaja en lotes:
// ningún envío pasa del límite de Vercel. Nada cambia en las obras hasta confirmar.
import { SetStepNav } from '@payloadcms/ui'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'

import { cargarLibro } from '@/lib/importar/leer-libro'
import {
  filaDeEncabezados,
  LOTE_VALIDAR,
  MAX_ARCHIVO_CARGA_MB,
  MAX_FILAS_CARGA,
  valorCelda,
} from '@/lib/importar/plantilla-obras'
import { cuantas, textoConfirmacion, textoErrores } from '@/lib/importar/textos-carga'

type Problema = {
  columna: string
  mensaje: string
  valor?: string
  ayuda?: string
  celda?: string
}
type Cambio = { campo: string; etiqueta: string; antes: unknown; ahora: unknown; celda?: string }
type Fila = {
  fila: number
  sigropam: string | null
  titulo: string | null
  accion: string
  cambios: Cambio[] | null
  errores: Problema[] | null
  avisos: Problema[] | null
  resultado: string | null
  mensaje: string | null
}
type Importacion = {
  id: string
  archivo: string
  usuario: string | null
  total: number
  estado: 'validando' | 'lista' | 'aplicando' | 'terminada' | 'cancelada'
  ignoradas: string[]
  hoja?: string | null
  resultado: Record<string, number> | null
  creado: string
  terminado: string | null
  propia?: boolean
}
type Resumen = {
  importacion: Importacion
  porAccion: Record<string, number>
  porResultado: Record<string, number>
  avisos: number
  pendientes: number
}

const API = '/api/importar-obras'

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(url, {
      credentials: 'include',
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    })
  } catch {
    throw new Error('Se perdió la conexión. Revisa tu internet e inténtalo de nuevo.')
  }
  const datos = await r.json().catch(() => ({}))
  if (!r.ok)
    throw Object.assign(
      new Error(
        datos?.errors?.[0]?.message ?? 'El servidor falló. Intenta de nuevo en unos minutos.',
      ),
      { status: r.status },
    )
  return datos as T
}

const enviar = <T,>(url: string, cuerpo: unknown = {}) =>
  pedir<T>(url, { method: 'POST', body: JSON.stringify(cuerpo) })

// Un reintento ante un corte de red: reenviar un lote no duplica filas.
async function conReintento<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch {
    await new Promise((r) => setTimeout(r, 1500))
    return fn()
  }
}

async function huella(datos: ArrayBuffer) {
  const h = await crypto.subtle.digest('SHA-256', datos)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function leerExcel(archivo: File) {
  const { default: ExcelJS } = await import('exceljs')
  const datos = await archivo.arrayBuffer()
  let libro: InstanceType<typeof ExcelJS.Workbook>
  try {
    libro = await cargarLibro(() => new ExcelJS.Workbook(), datos)
  } catch (e) {
    throw new Error(
      `No se pudo abrir "${archivo.name}" como libro de Excel. Si lo editaste en Numbers, ` +
        'Google Sheets u otro programa, ábrelo en Excel, guárdalo con Archivo > Guardar como > ' +
        `Libro de Excel (.xlsx) y vuelve a intentarlo. Detalle técnico: ${(e as Error).message}`,
    )
  }
  const hoja = libro.getWorksheet('Obras') ?? libro.worksheets[0]
  if (!hoja) throw new Error('El archivo no tiene hojas. Usa la plantilla (Descargar plantilla).')
  const filas: { n: number; celdas: (string | number)[] }[] = []
  hoja.eachRow((row, n) => {
    const celdas = Array.from({ length: row.cellCount }, (_, i) =>
      valorCelda(row.getCell(i + 1).value),
    )
    if (celdas.some((c) => String(c).trim())) filas.push({ n, celdas })
  })
  const enc = filaDeEncabezados(filas.slice(0, 10).map((f) => f.celdas))
  if (enc < 0)
    throw new Error(
      `No se encontró la fila de encabezados en la hoja "${hoja.name}": en las primeras 10 filas ` +
        'debe estar la columna "No. SIGROPAM". Copia los encabezados de la plantilla ' +
        '(Descargar plantilla) o pon tus datos en una hoja llamada Obras.',
    )
  return {
    hoja: hoja.name,
    encabezados: filas[enc].celdas,
    filas: filas.slice(enc + 1),
    hash: await huella(datos),
  }
}

const mostrar = (v: unknown) =>
  v === null || v === undefined || v === ''
    ? '(vacío)'
    : typeof v === 'object'
      ? JSON.stringify(v)
      : String(v)

const ACCIONES: { valor: string; etiqueta: string }[] = [
  { valor: 'error', etiqueta: 'Con errores' },
  { valor: 'actualizar', etiqueta: 'Por actualizar' },
  { valor: 'nueva', etiqueta: 'Nuevas' },
  { valor: 'sin-cambios', etiqueta: 'Sin cambios' },
  { valor: 'omitida', etiqueta: 'Omitidas' },
  { valor: 'avisos', etiqueta: 'Con avisos' },
]

const RESULTADO: Record<string, string> = {
  creada: 'Creada (oculta)',
  actualizada: 'Actualizada',
  'por-aprobar': 'Enviada a revisión',
  'sin-cambios': 'Sin cambios',
  omitida: 'Omitida',
  fallida: 'Fallida',
}

const ACCION: Record<string, string> = {
  nueva: 'Nueva',
  actualizar: 'Por actualizar',
  'sin-cambios': 'Sin cambios',
  omitida: 'Omitida',
  error: 'Con error',
}

const csv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

// Reporte descargable: una línea por error, aviso o campo que cambia, con la hoja, la celda,
// el valor rechazado (o el actual y el propuesto) y cómo corregirlo.
async function descargarReporte(imp: Importacion) {
  const lineas = [
    'hoja,fila,no_sigropam,titulo,accion,resultado,tipo,columna,celda,valor_en_archivo,valor_actual,detalle,como_corregir',
  ]
  let desde = 0
  for (;;) {
    const r = await pedir<{ docs: Fila[]; siguiente: number | null }>(
      `${API}/${imp.id}/filas?desde=${desde}&limite=1000`,
    )
    for (const f of r.docs) {
      const base = [
        imp.hoja ?? '',
        f.fila,
        f.sigropam,
        f.titulo,
        ACCION[f.accion] ?? f.accion,
        f.resultado ? (RESULTADO[f.resultado] ?? f.resultado) : '',
      ]
      // tipo, columna, celda, valor en el archivo, valor actual, detalle, cómo corregir
      const problema = (tipo: string, e: Problema) => [
        tipo,
        e.columna,
        e.celda ?? '',
        e.valor ?? '',
        '',
        e.mensaje,
        e.ayuda ?? '',
      ]
      const detalles: unknown[][] = [
        ...(f.errores ?? []).map((e) => problema('Error en los datos', e)),
        ...(f.avisos ?? []).map((e) => problema('Aviso', e)),
        ...(f.cambios ?? []).map((c) => [
          'Cambio',
          c.etiqueta,
          c.celda ?? '',
          mostrar(c.ahora),
          mostrar(c.antes),
          'Se reemplaza el valor actual por el del archivo.',
          '',
        ]),
      ]
      if (f.mensaje)
        detalles.push([
          f.resultado === 'fallida' ? 'Error al guardar' : 'Nota',
          '',
          '',
          '',
          '',
          f.mensaje,
          '',
        ])
      if (!detalles.length) detalles.push(['', '', '', '', '', '', ''])
      for (const d of detalles) lineas.push([...base, ...d].map(csv).join(','))
    }
    if (r.siguiente == null) break
    desde = r.siguiente
  }
  const url = URL.createObjectURL(
    new Blob(['﻿' + lineas.join('\n')], { type: 'text/csv;charset=utf-8' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = `reporte-${imp.archivo.replace(/\.xlsx$/i, '')}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

type Fase = 'inicio' | 'leyendo' | 'validando' | 'vista' | 'confirmar' | 'aplicando' | 'terminada'

// Un error del archivo (no abre, sin encabezados, faltan columnas) impide revisar las filas; los
// errores en los datos se ven fila por fila en la vista previa.
type ErrorCarga = { tipo: 'archivo' | 'general'; mensaje: string }

export function CargaExcel({ admin }: { admin: boolean }) {
  const [fase, setFase] = useState<Fase>('inicio')
  const [error, setErrorCarga] = useState<ErrorCarga | null>(null)
  const setError = (mensaje: string | null, tipo: ErrorCarga['tipo'] = 'general') =>
    setErrorCarga(mensaje ? { tipo, mensaje } : null)
  const [progreso, setProgreso] = useState({ hechas: 0, total: 0 })
  const [resumen, setResumen] = useState<Resumen | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [historial, setHistorial] = useState<Importacion[]>([])
  const [ocupado, setOcupado] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const detener = useRef(false)

  const cargarHistorial = useCallback(() => {
    pedir<{ docs: Importacion[] }>(API)
      .then((r) => setHistorial(r.docs))
      .catch(() => {})
  }, [])
  useEffect(cargarHistorial, [cargarHistorial])

  const leerResumen = (id: string) => pedir<Resumen>(`${API}/${id}`).then((r) => (setResumen(r), r))

  async function elegir(archivo: File | undefined) {
    if (!archivo) return
    // Al elegir el archivo corregido desde la vista previa, la carga anterior se descarta.
    const anterior = resumen?.importacion
    if (anterior?.estado === 'lista') enviar(`${API}/${anterior.id}/cancelar`).catch(() => {})
    setError(null)
    setAviso(null)
    setResumen(null)
    setFase('inicio')
    if (!/\.xlsx$/i.test(archivo.name))
      return setError('Elige un archivo de Excel (.xlsx).', 'archivo')
    if (archivo.size > MAX_ARCHIVO_CARGA_MB * 1024 * 1024)
      return setError(
        `El archivo pesa más de ${MAX_ARCHIVO_CARGA_MB} MB. Divídelo en varios archivos.`,
        'archivo',
      )
    let id: string | null = null
    // Hasta que el servidor acepta los encabezados, un error es del archivo.
    let tipoError: ErrorCarga['tipo'] = 'archivo'
    try {
      setFase('leyendo')
      const { hoja, encabezados, filas, hash } = await leerExcel(archivo)
      if (!filas.length)
        throw new Error(`La hoja "${hoja}" no trae filas de obras debajo de los encabezados.`)
      if (filas.length > MAX_FILAS_CARGA)
        throw new Error(
          `El archivo trae ${filas.length.toLocaleString('es-MX')} filas; el máximo por carga es ${MAX_FILAS_CARGA.toLocaleString('es-MX')}. Divídelo en varios archivos.`,
        )
      const inicio = await enviar<{ id: string; ignoradas: string[]; yaCargado: string | null }>(
        `${API}/iniciar`,
        {
          archivo: archivo.name,
          hoja,
          hash,
          encabezados,
          total: filas.length,
        },
      ).catch((e) => {
        // 400: el servidor rechazó la estructura (columnas). Lo demás no es del archivo.
        if ((e as { status?: number }).status !== 400) tipoError = 'general'
        throw e
      })
      id = inicio.id
      tipoError = 'general'
      const avisos = []
      if (inicio.yaCargado)
        avisos.push(
          `Este mismo archivo ya se cargó el ${new Date(inicio.yaCargado).toLocaleString('es-MX')}; volver a cargarlo no duplica obras.`,
        )
      if (inicio.ignoradas.length)
        avisos.push(`Columnas que no se usan: ${inicio.ignoradas.join(', ')}.`)
      setAviso(avisos.join(' ') || null)
      setFase('validando')
      setProgreso({ hechas: 0, total: filas.length })
      for (let i = 0; i < filas.length; i += LOTE_VALIDAR) {
        const lote = filas.slice(i, i + LOTE_VALIDAR).map((f) => ({ fila: f.n, celdas: f.celdas }))
        await conReintento(() => enviar(`${API}/${id}/filas`, { filas: lote }))
        setProgreso({ hechas: Math.min(i + LOTE_VALIDAR, filas.length), total: filas.length })
      }
      await enviar(`${API}/${id}/validado`)
      await leerResumen(id)
      setFase('vista')
    } catch (e) {
      setError((e as Error).message, tipoError)
      setFase('inicio')
      // Lo que alcanzó a validarse se descarta: nada se escribió en las obras.
      if (id) enviar(`${API}/${id}/cancelar`).catch(() => {})
    } finally {
      if (entrada.current) entrada.current.value = ''
      cargarHistorial()
    }
  }

  async function aplicar(id: string) {
    setFase('aplicando')
    setError(null)
    detener.current = false
    try {
      const r = await leerResumen(id)
      const total = r.porAccion.nueva + r.porAccion.actualizar
      setProgreso({ hechas: total - r.pendientes, total })
      for (;;) {
        // Lo que falta queda omitido; lo ya guardado se queda.
        if (detener.current) {
          detener.current = false
          await enviar(`${API}/${id}/cancelar`)
        }
        const paso = await conReintento(() =>
          enviar<{ estado: string; pendientes: number }>(`${API}/${id}/aplicar`),
        )
        setProgreso({ hechas: total - paso.pendientes, total })
        if (paso.estado === 'terminada') break
      }
      await leerResumen(id)
      setFase('terminada')
    } catch (e) {
      setError(
        `${(e as Error).message} Lo que ya se guardó se queda; vuelve a esta pantalla y elige Continuar para seguir donde quedó.`,
      )
      setFase('inicio')
    } finally {
      cargarHistorial()
    }
  }

  async function confirmar() {
    if (!resumen) return
    setOcupado(true)
    try {
      await enviar(`${API}/${resumen.importacion.id}/confirmar`)
      await aplicar(resumen.importacion.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  async function cancelar() {
    if (!resumen) return
    setOcupado(true)
    try {
      await enviar(`${API}/${resumen.importacion.id}/cancelar`)
      setResumen(null)
      setAviso('Carga cancelada. No se modificó ninguna obra.')
      setFase('inicio')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
      cargarHistorial()
    }
  }

  async function abrir(imp: Importacion) {
    setError(null)
    setAviso(null)
    try {
      const r = await leerResumen(imp.id)
      if (r.importacion.estado === 'lista') setFase('vista')
      else if (r.importacion.estado === 'terminada') setFase('terminada')
      else if (r.importacion.estado === 'aplicando' && imp.propia) await aplicar(imp.id)
      else setFase('terminada')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const pa = resumen?.porAccion
  const porCargar = pa ? pa.nueva + pa.actualizar : 0

  return (
    <div className="inbal-galeria inbal-carga">
      <SetStepNav nav={[{ label: 'Importar Excel' }]} />
      <header className="inbal-galeria__cabeza">
        <div>
          <h1>Importar obras desde Excel</h1>
          <p>
            Crea o actualiza varias fichas a la vez. Primero verás una vista previa; nada cambia
            hasta que confirmes.
          </p>
        </div>
        <div className="inbal-galeria__herramientas">
          <Link className="inbal-btn" href="/admin/collections/obras">
            Volver a Obras
          </Link>
          <a className="inbal-btn" href={`${API}/plantilla`} download>
            Descargar plantilla
          </a>
        </div>
      </header>

      {error && (
        <div className="inbal-carga__mensaje inbal-carga__mensaje--error" role="alert">
          {error.tipo === 'archivo' && (
            <b>No se pudo leer el archivo; no se revisó ninguna fila. </b>
          )}
          {error.mensaje}
        </div>
      )}
      {/* Fuera de las fases: también sirve para elegir el archivo corregido desde la vista previa. */}
      <input
        ref={entrada}
        id="inbal-carga-archivo"
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="inbal-oculto"
        onChange={(e) => elegir(e.target.files?.[0])}
      />
      {aviso && <p className="inbal-carga__mensaje">{aviso}</p>}

      {fase === 'inicio' && (
        <>
          <label
            htmlFor="inbal-carga-archivo"
            className="inbal-carga__soltar"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              elegir(e.dataTransfer.files[0])
            }}
          >
            <b>Elige o suelta aquí tu archivo .xlsx</b>
            <span>
              Usa la plantilla o un Excel de SIGROPAM. Hasta{' '}
              {MAX_FILAS_CARGA.toLocaleString('es-MX')} filas y {MAX_ARCHIVO_CARGA_MB} MB.
              {admin ? '' : ' Solo se cargan obras del acervo asignado a tu usuario.'} Las obras
              nuevas entran ocultas
              {admin
                ? '.'
                : ' y los cambios a obras publicadas pasan a revisión del responsable de su acervo.'}
            </span>
          </label>
          <Historial docs={historial} alAbrir={abrir} />
        </>
      )}

      {(fase === 'leyendo' || fase === 'validando' || fase === 'aplicando') && (
        <div className="inbal-carga__progreso" aria-live="polite">
          <b>
            {fase === 'leyendo'
              ? 'Leyendo el archivo…'
              : fase === 'validando'
                ? `Validando fila ${progreso.hechas.toLocaleString('es-MX')} de ${progreso.total.toLocaleString('es-MX')}…`
                : `Guardando ${progreso.hechas.toLocaleString('es-MX')} de ${progreso.total.toLocaleString('es-MX')} obras…`}
          </b>
          <progress value={progreso.hechas} max={progreso.total || 1} />
          <span>
            {fase === 'aplicando'
              ? 'No cierres esta pestaña. Si se corta, vuelve aquí y elige Continuar: sigue donde quedó.'
              : 'Todavía no se modifica ninguna obra.'}
          </span>
          {fase === 'aplicando' && (
            <button type="button" className="inbal-btn" onClick={() => (detener.current = true)}>
              Detener
            </button>
          )}
        </div>
      )}

      {(fase === 'vista' || fase === 'confirmar') && resumen && pa && (
        <>
          <div className="inbal-carga__cifras">
            <Cifra n={pa.nueva} texto="Nuevas" />
            <Cifra n={pa.actualizar} texto="Por actualizar" />
            <Cifra n={pa['sin-cambios']} texto="Sin cambios" />
            <Cifra n={pa.omitida} texto="Omitidas" />
            <Cifra n={pa.error} texto="Con errores" tono={pa.error ? 'error' : undefined} />
          </div>
          <p className="inbal-carga__nota">
            {resumen.importacion.archivo}
            {resumen.importacion.hoja ? `, hoja "${resumen.importacion.hoja}"` : ''}:{' '}
            {cuantas(resumen.importacion.total, 'fila revisada', 'filas revisadas')}. Las filas
            con error y las omitidas no se cargan: descarga el reporte, corrígelas en el archivo y
            elige el archivo corregido. Una celda vacía no borra el dato que ya tiene la obra.
          </p>
          <Filas id={resumen.importacion.id} conteos={{ ...pa, avisos: resumen.avisos }} />
          <div className="inbal-carga__acciones">
            <button
              type="button"
              className="inbal-btn"
              onClick={() => descargarReporte(resumen.importacion)}
            >
              Descargar reporte
            </button>
            {!!pa.error && (
              <button
                type="button"
                className="inbal-btn"
                disabled={ocupado}
                onClick={() => entrada.current?.click()}
              >
                Elegir archivo corregido
              </button>
            )}
            <button type="button" className="inbal-btn" disabled={ocupado} onClick={cancelar}>
              Cancelar
            </button>
            {fase === 'vista' ? (
              <button
                type="button"
                className="inbal-btn inbal-btn--primario"
                disabled={!porCargar || ocupado}
                onClick={() => setFase('confirmar')}
              >
                {porCargar ? `Cargar ${cuantas(porCargar, 'obra', 'obras')}…` : 'Nada que cargar'}
              </button>
            ) : null}
          </div>
          {fase === 'confirmar' && (
            <div
              className="inbal-carga__confirmar"
              role="alertdialog"
              aria-label="Confirmar la carga"
            >
              <b>¿Confirmas la carga?</b>
              <p>
                {textoConfirmacion(pa.nueva, pa.actualizar)}
                {admin ? '' : ' Los cambios a obras publicadas quedan por aprobar.'}
                {pa.error ? ` ${textoErrores(pa.error)}` : ''}
              </p>
              <div className="inbal-carga__acciones">
                <button type="button" className="inbal-btn" onClick={() => setFase('vista')}>
                  Volver
                </button>
                <button
                  type="button"
                  className="inbal-btn inbal-btn--primario"
                  disabled={ocupado}
                  onClick={confirmar}
                >
                  Sí, cargar
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {fase === 'terminada' && resumen && (
        <>
          <div className="inbal-carga__cifras">
            <Cifra
              n={resumen.importacion.resultado?.procesadas ?? resumen.importacion.total}
              texto="Filas procesadas"
            />
            <Cifra n={resumen.importacion.resultado?.creadas ?? 0} texto="Creadas" />
            <Cifra n={resumen.importacion.resultado?.actualizadas ?? 0} texto="Actualizadas" />
            {!!resumen.importacion.resultado?.porAprobar && (
              <Cifra n={resumen.importacion.resultado.porAprobar} texto="De ellas, por aprobar" />
            )}
            <Cifra n={resumen.importacion.resultado?.sinCambios ?? 0} texto="Sin cambios" />
            {resumen.importacion.resultado?.rechazadas != null && (
              <Cifra
                n={resumen.importacion.resultado.rechazadas}
                texto="Rechazadas por errores"
                tono={resumen.importacion.resultado.rechazadas ? 'error' : undefined}
              />
            )}
            <Cifra n={resumen.importacion.resultado?.omitidas ?? 0} texto="Omitidas" />
            <Cifra
              n={resumen.importacion.resultado?.fallidas ?? 0}
              texto="Fallidas"
              tono={resumen.importacion.resultado?.fallidas ? 'error' : undefined}
            />
          </div>
          <p className="inbal-carga__nota">
            {resumen.importacion.estado === 'terminada'
              ? `Carga terminada${resumen.importacion.terminado ? ` el ${new Date(resumen.importacion.terminado).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })}` : ''}${resumen.importacion.usuario ? ` por ${resumen.importacion.usuario}` : ''}. Quedó en la bitácora. Las obras nuevas están ocultas hasta que se publiquen.${resumen.importacion.resultado?.rechazadas ? ' Las filas rechazadas no se guardaron: corrígelas y vuelve a cargar el archivo; las obras ya guardadas no se duplican.' : ''}`
              : 'Esta carga no ha terminado.'}
          </p>
          {(!!resumen.importacion.resultado?.fallidas ||
            !!resumen.importacion.resultado?.rechazadas) && (
            <Filas
              id={resumen.importacion.id}
              conteos={{
                error: resumen.importacion.resultado?.rechazadas ?? 0,
                fallida: resumen.importacion.resultado?.fallidas ?? 0,
              }}
            />
          )}
          <div className="inbal-carga__acciones">
            <button
              type="button"
              className="inbal-btn"
              onClick={() => descargarReporte(resumen.importacion)}
            >
              Descargar reporte
            </button>
            <button
              type="button"
              className="inbal-btn inbal-btn--primario"
              onClick={() => {
                setResumen(null)
                setFase('inicio')
              }}
            >
              Cargar otro archivo
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Cifra({ n, texto, tono }: { n: number; texto: string; tono?: 'error' }) {
  return (
    <div className="inbal-carga__cifra" data-tono={tono}>
      <b>{n.toLocaleString('es-MX')}</b>
      <span>{texto}</span>
    </div>
  )
}

const POR_PAGINA = 50

function Filas({ id, conteos }: { id: string; conteos: Record<string, number> }) {
  const opciones = [...ACCIONES, { valor: 'fallida', etiqueta: 'Fallidas' }].filter(
    (a) => conteos[a.valor],
  )
  const [accion, setAccion] = useState(opciones[0]?.valor ?? '')
  const [filas, setFilas] = useState<Fila[]>([])
  const [siguiente, setSiguiente] = useState<number | null>(null)

  const cargar = useCallback(
    async (desde: number) => {
      const r = await pedir<{ docs: Fila[]; siguiente: number | null }>(
        `${API}/${id}/filas?accion=${accion}&desde=${desde}&limite=${POR_PAGINA}`,
      )
      setFilas((prev) => (desde ? [...prev, ...r.docs] : r.docs))
      setSiguiente(r.siguiente)
    },
    [id, accion],
  )
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (accion) cargar(0).catch(() => {})
  }, [accion, cargar])

  if (!opciones.length) return null
  return (
    <section className="inbal-carga__filas">
      <div className="inbal-chips" role="group" aria-label="Ver filas">
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            className="inbal-chip"
            aria-pressed={accion === o.valor}
            onClick={() => setAccion(o.valor)}
          >
            {o.etiqueta}
            <span>{conteos[o.valor].toLocaleString('es-MX')}</span>
          </button>
        ))}
      </div>
      <table className="inbal-carga__tabla inbal-carga__tabla--filas">
        <thead>
          <tr>
            <th scope="col">Fila</th>
            <th scope="col">No. SIGROPAM o PE</th>
            <th scope="col">Título</th>
            <th scope="col">Detalle</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.fila}>
              <td data-etiqueta="Fila">{f.fila}</td>
              <td data-etiqueta="No. SIGROPAM o PE">{f.sigropam}</td>
              <td>{f.titulo}</td>
              <td>
                {accion !== 'error' && !!f.cambios?.length && (
                  <table className="inbal-carga__cambios">
                    <thead>
                      <tr>
                        <th scope="col">Campo</th>
                        <th scope="col">Valor actual</th>
                        <th scope="col">Valor propuesto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.cambios.map((c) => (
                        <tr key={c.campo}>
                          <th scope="row">{c.etiqueta}</th>
                          <td>{mostrar(c.antes)}</td>
                          <td>{mostrar(c.ahora)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <ul>
                  {(f.errores ?? []).map((e, i) => (
                    <li key={`e${i}`} data-tono="error">
                      <DetalleProblema p={e} />
                    </li>
                  ))}
                  {(f.avisos ?? []).map((e, i) => (
                    <li key={`a${i}`} data-tono="aviso">
                      <DetalleProblema p={e} />
                    </li>
                  ))}
                  {f.mensaje && (
                    <li data-tono={f.resultado === 'fallida' ? 'error' : undefined}>{f.mensaje}</li>
                  )}
                  {f.accion === 'nueva' && !f.avisos?.length && !f.mensaje && (
                    <li>Se crea oculta.</li>
                  )}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {siguiente != null && (
        <button type="button" className="inbal-btn" onClick={() => cargar(siguiente)}>
          Ver más
        </button>
      )}
    </section>
  )
}

// Columna y celda, qué está mal, el valor rechazado y cómo corregirlo.
function DetalleProblema({ p }: { p: Problema }) {
  return (
    <>
      <b>
        {p.columna}
        {p.celda ? ` (celda ${p.celda})` : ''}:
      </b>{' '}
      {p.mensaje}
      {!!p.valor && <span className="inbal-carga__valor"> Valor en el archivo: «{p.valor}».</span>}
      {p.ayuda && <span className="inbal-carga__ayuda"> Cómo corregir: {p.ayuda}</span>}
    </>
  )
}

const ESTADO: Record<string, string> = {
  validando: 'Sin terminar de validar',
  lista: 'Vista previa sin confirmar',
  aplicando: 'Cargando (interrumpida)',
  terminada: 'Terminada',
}

function Historial({ docs, alAbrir }: { docs: Importacion[]; alAbrir: (i: Importacion) => void }) {
  if (!docs.length) return null
  return (
    <section className="inbal-carga__historial">
      <h2>Cargas recientes</h2>
      <table className="inbal-carga__tabla inbal-carga__tabla--historial">
        <thead>
          <tr>
            <th scope="col">Archivo</th>
            <th scope="col">Quién</th>
            <th scope="col">Fecha</th>
            <th scope="col">Estado</th>
            <th scope="col">
              <span className="inbal-oculto">Acción</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {docs.map((i) => (
            <tr key={i.id}>
              <td>{i.archivo}</td>
              <td>{i.usuario}</td>
              <td>{new Date(i.terminado ?? i.creado).toLocaleString('es-MX')}</td>
              <td>
                {ESTADO[i.estado] ?? i.estado}
                {i.resultado &&
                  ` · ${i.resultado.creadas} creadas, ${i.resultado.actualizadas} actualizadas` +
                    (i.resultado.rechazadas != null
                      ? `, ${i.resultado.rechazadas} rechazadas`
                      : '') +
                    `, ${i.resultado.fallidas} fallidas`}
              </td>
              <td>
                {i.estado !== 'validando' && (i.estado !== 'aplicando' || i.propia) && (
                  <button type="button" className="inbal-btn" onClick={() => alAbrir(i)}>
                    {i.estado === 'aplicando' ? 'Continuar' : 'Ver'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
