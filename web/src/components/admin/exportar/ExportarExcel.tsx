'use client'

// Exportar fichas de obra a Excel desde la galería de Obras (INBAL-327): elegir alcance
// (seleccionadas, resultados filtrados o todo lo autorizado) y si se incluyen miniaturas, ver
// el total antes de descargar, avance, reintento y resumen.
import { toast, useAuth } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { describirFiltros, type FiltrosGaleria } from '@/lib/filtros-galeria'
import { hojasPanel } from '@/lib/exportar/obras'
import { fechaArchivo, type Lote, type Plan } from '@/lib/exportar/partes'

import { armarEnNavegador, postJson } from '../../exportar/archivos'
import { textoAvance, useExportacion } from '../../exportar/useExportacion'

type Alcance = 'seleccion' | 'filtros' | 'todo'
type Conteo = { total: number; conMiniaturas: Plan; sinMiniaturas: Plan }
type Inicio = {
  registro: number
  ids: number[]
  plan: Plan
  alcance: string
  filtros: string | null
}

const API = '/api/exportar-obras'

const fichas = (n: number) => `${n.toLocaleString('es-MX')} ${n === 1 ? 'ficha' : 'fichas'} de obra`

// Estimaciones para el aviso previo: ~8 KB y ~0.05 s por miniatura.
function estimacion(total: number, conMiniaturas: boolean) {
  if (!conMiniaturas) return null
  const mb = Math.max(1, Math.round((total * 8) / 1024))
  const minutos = Math.max(1, Math.round((total * 0.05) / 60))
  return `Con miniaturas el archivo pesa más y tarda más: unos ${mb.toLocaleString('es-MX')} MB y ${minutos === 1 ? 'un minuto' : `${minutos.toLocaleString('es-MX')} minutos`}.`
}

export function BotonExportar({
  seleccion,
  filtros,
  hayFiltros,
}: {
  seleccion: number[]
  filtros: FiltrosGaleria
  hayFiltros: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button type="button" className="inbal-btn" onClick={() => setAbierto(true)}>
        Exportar a Excel
      </button>
      {abierto && (
        <DialogoExportar
          seleccion={seleccion}
          filtros={filtros}
          hayFiltros={hayFiltros}
          alCerrar={() => setAbierto(false)}
        />
      )}
    </>
  )
}

function DialogoExportar({
  seleccion,
  filtros,
  hayFiltros,
  alCerrar,
}: {
  seleccion: number[]
  filtros: FiltrosGaleria
  hayFiltros: boolean
  alCerrar: () => void
}) {
  const { user } = useAuth()
  const [alcance, setAlcance] = useState<Alcance>(
    seleccion.length ? 'seleccion' : hayFiltros ? 'filtros' : 'todo',
  )
  const [miniaturas, setMiniaturas] = useState(true)
  const [conteo, setConteo] = useState<Conteo | null>(null)
  const [contando, setContando] = useState(true)
  const [errorConteo, setErrorConteo] = useState<string | null>(null)
  const exp = useExportacion()
  const caja = useRef<HTMLDivElement>(null)
  const ocupado = exp.fase === 'corriendo'

  const peticion = { alcance, filtros, ids: alcance === 'seleccion' ? seleccion : undefined }

  // Total del alcance elegido, antes de descargar.
  useEffect(() => {
    let vigente = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setContando(true)
    setErrorConteo(null)
    postJson<Conteo>(`${API}/contar`, {
      alcance,
      filtros,
      ids: alcance === 'seleccion' ? seleccion : undefined,
    })
      .then((c) => vigente && setConteo(c))
      .catch((e: Error) => vigente && setErrorConteo(e.message))
      .finally(() => vigente && setContando(false))
    return () => {
      vigente = false
    }
  }, [alcance, filtros, seleccion])

  // Al abrir, el foco entra al cuadro; al cerrar vuelve al botón que lo abrió. Esc cierra
  // aunque el foco se haya quedado fuera (por ejemplo, tras la descarga), salvo mientras exporta.
  const cerrarConEsc = useRef<() => void>(() => {})
  useEffect(() => {
    cerrarConEsc.current = () => !ocupado && alCerrar()
  })
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    caja.current?.querySelector<HTMLElement>('input:checked, input, button')?.focus()
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrarConEsc.current()
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      previo?.focus()
    }
  }, [])
  // Al cambiar de fase el botón con foco puede desaparecer: el foco pasa al botón principal.
  useEffect(() => {
    if (exp.fase === 'inactiva') return
    caja.current?.querySelector<HTMLElement>('.inbal-dialogo__pie button:last-child')?.focus()
  }, [exp.fase])

  const total = conteo?.total ?? 0
  const plan = conteo ? (miniaturas ? conteo.conMiniaturas : conteo.sinMiniaturas) : null
  const textoAlcance = {
    seleccion: 'seleccionadas',
    filtros: 'con los filtros actuales',
    todo: 'que tienes autorizadas',
  }[alcance]

  async function exportar() {
    let inicio: Inicio
    try {
      inicio = await postJson<Inicio>(`${API}/iniciar`, { ...peticion, miniaturas })
    } catch (e) {
      setErrorConteo((e as Error).message)
      return
    }
    const nombre = (user as { nombre?: string; email?: string } | null)?.nombre || user?.email || ''
    const ahora = new Date()
    const notas: [string, string | number][] = [
      ['Colección', 'Colección digital INBAL · fichas de obra'],
      ['Exportado por', nombre],
      ['Fecha', ahora.toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })],
      ['Alcance', inicio.alcance],
      ...(inicio.filtros ? [['Filtros y orden', inicio.filtros] as [string, string]] : []),
      ['Total confirmado', inicio.ids.length],
      ['Miniaturas', miniaturas ? 'Sí, solo de la imagen principal' : 'No'],
      ['Archivos', inicio.plan.archivos],
    ]
    await exp.iniciar({
      plan: inicio.plan,
      base: `obras-inbal-${fechaArchivo(ahora)}`,
      pedirLote: (desde, cantidad, senal) =>
        postJson<Lote>(
          `${API}/lote`,
          { ids: inicio.ids.slice(desde, desde + cantidad), miniaturas },
          senal,
        ),
      armar: (lotes, parte, partes) =>
        armarEnNavegador(
          hojasPanel(lotes, {
            miniaturas,
            notas: [...notas, ['Parte', `${parte} de ${partes}`]],
          }),
        ),
      alCerrar: async (r) => {
        await postJson(`${API}/${inicio.registro}/terminar`, {
          estado: r.estado,
          exportadas: r.exportadas,
          archivos: r.archivos,
          incidencias: r.incidencias.length,
        }).catch(() => {})
        if (r.estado === 'terminada')
          toast.success(
            `Exportación lista: ${fichas(r.exportadas)} en ${r.archivos === 1 ? 'un archivo' : `${r.archivos} archivos`}.`,
          )
      },
    })
  }

  const avance = exp.avance
  return createPortal(
    <div
      className="inbal-dialogo"
      onClick={() => !ocupado && alCerrar()}
      onKeyDown={(e) => {
        // Tab no se sale del cuadro.
        if (e.key !== 'Tab' || !caja.current) return
        const visibles = Array.from(
          caja.current.querySelectorAll<HTMLElement>('input, button'),
        ).filter((el) => !(el as HTMLInputElement).disabled && !el.closest('fieldset:disabled'))
        const primero = visibles[0]
        const ultimo = visibles[visibles.length - 1]
        if (e.shiftKey && document.activeElement === primero) {
          e.preventDefault()
          ultimo?.focus()
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault()
          primero?.focus()
        }
      }}
    >
      <div
        ref={caja}
        className="inbal-dialogo__caja"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exportar-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="inbal-dialogo__cabeza inbal-exportar__cabeza">
          <div>
            <h2 id="exportar-titulo">Exportar a Excel</h2>
            <p>Fichas de obra en un archivo .xlsx para consulta, revisión o volver a cargarlas.</p>
          </div>
          <button
            type="button"
            className="inbal-selector__cerrar inbal-dialogo__cerrar"
            onClick={alCerrar}
            disabled={ocupado}
            aria-label="Cerrar"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
            Cerrar
            <kbd aria-hidden="true">Esc</kbd>
          </button>
        </header>

        <div className="inbal-dialogo__cuerpo">
          <fieldset className="inbal-dialogo__seccion inbal-exportar__opciones" disabled={ocupado}>
            <legend>Qué obras</legend>
            <label>
              <input
                type="radio"
                name="exportar-alcance"
                checked={alcance === 'seleccion'}
                disabled={!seleccion.length}
                onChange={() => setAlcance('seleccion')}
              />
              <span>
                <b>Obras seleccionadas</b>
                <small>
                  {seleccion.length
                    ? `${seleccion.length.toLocaleString('es-MX')} marcadas en la galería.`
                    : 'Marca obras en la galería para usar esta opción.'}
                </small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="exportar-alcance"
                checked={alcance === 'filtros'}
                onChange={() => setAlcance('filtros')}
              />
              <span>
                <b>Resultados de los filtros actuales</b>
                <small>Todas las páginas: {describirFiltros(filtros)}.</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="exportar-alcance"
                checked={alcance === 'todo'}
                onChange={() => setAlcance('todo')}
              />
              <span>
                <b>Todas las obras que tienes autorizadas</b>
                <small>Sin filtros, en el orden elegido.</small>
              </span>
            </label>
            <label className="inbal-exportar__miniaturas">
              <input
                type="checkbox"
                checked={miniaturas}
                onChange={(e) => setMiniaturas(e.target.checked)}
              />
              <span>
                <b>Incluir miniaturas</b>
                <small>
                  Agrega la imagen principal de cada obra, reducida a 150 × 150 píxeles. Aumenta el
                  peso del archivo y el tiempo de generación.
                </small>
              </span>
            </label>
          </fieldset>

          <section className="inbal-dialogo__seccion" aria-live="polite" aria-atomic="true">
            {exp.fase === 'inactiva' &&
              (contando ? (
                <p className="inbal-exportar__total">Contando las fichas…</p>
              ) : errorConteo ? (
                <p className="inbal-exportar__error" role="alert">
                  {errorConteo}
                </p>
              ) : total === 0 ? (
                <p className="inbal-exportar__total">
                  No hay fichas de obra para exportar con este alcance. No se generará ningún
                  archivo.
                </p>
              ) : (
                <>
                  <p className="inbal-exportar__total">
                    Se exportarán <b>{fichas(total)}</b> {textoAlcance}
                    {plan && plan.archivos > 1
                      ? `, en ${plan.archivos} archivos de hasta ${plan.porArchivo.toLocaleString('es-MX')} fichas${plan.zip ? ' (juntos en un .zip)' : ' que se descargarán uno por uno'}.`
                      : '.'}
                  </p>
                  {estimacion(total, miniaturas) && (
                    <p className="inbal-dialogo__nota">{estimacion(total, miniaturas)}</p>
                  )}
                  {plan && plan.archivos > 1 && !plan.zip && (
                    <p className="inbal-dialogo__nota">
                      Tu navegador puede pedir permiso para descargar varios archivos.
                    </p>
                  )}
                </>
              ))}
            {(exp.fase === 'corriendo' || exp.fase === 'error') && avance && (
              <>
                <progress
                  className="inbal-exportar__barra"
                  max={avance.total}
                  value={avance.hechas}
                  aria-label="Avance de la exportación"
                />
                <p className="inbal-exportar__total">
                  {exp.fase === 'corriendo'
                    ? textoAvance(avance, exp.fase)
                    : `Se detuvo en ${avance.hechas.toLocaleString('es-MX')} de ${fichas(avance.total)}.`}
                </p>
              </>
            )}
            {exp.fase === 'error' && (
              <p className="inbal-exportar__error" role="alert">
                {exp.mensaje} Puedes reintentar: sigue donde se quedó.
              </p>
            )}
            {exp.fase === 'lista' && exp.resultado && (
              <>
                <p className="inbal-exportar__total">
                  Listo: {fichas(exp.resultado.exportadas)} en{' '}
                  {exp.resultado.archivos === 1
                    ? 'un archivo'
                    : `${exp.resultado.archivos} archivos`}
                  . Revisa tus descargas.
                </p>
                {exp.resultado.incidencias.length > 0 && (
                  <p className="inbal-exportar__error">
                    {exp.resultado.incidencias.length === 1
                      ? 'Hubo una incidencia'
                      : `Hubo ${exp.resultado.incidencias.length} incidencias`}{' '}
                    (por ejemplo, imágenes que no se pudieron leer). Las fichas se exportaron con
                    todos sus datos; el detalle está en la hoja Incidencias.
                  </p>
                )}
              </>
            )}
            {exp.fase === 'cancelada' && (
              <p className="inbal-exportar__total">Exportación cancelada.</p>
            )}
          </section>
        </div>

        <footer className="inbal-dialogo__pie">
          {exp.fase === 'corriendo' || exp.fase === 'error' ? (
            <>
              <button type="button" className="inbal-btn" onClick={exp.cancelar}>
                {exp.fase === 'corriendo' ? 'Cancelar' : 'Dejarlo así'}
              </button>
              {exp.fase === 'error' && (
                <button
                  type="button"
                  className="inbal-btn inbal-btn--primario"
                  onClick={exp.reintentar}
                >
                  Reintentar
                </button>
              )}
            </>
          ) : exp.fase === 'lista' || exp.fase === 'cancelada' ? (
            <button type="button" className="inbal-btn inbal-btn--primario" onClick={alCerrar}>
              Cerrar
            </button>
          ) : (
            <>
              <button type="button" className="inbal-btn" onClick={alCerrar}>
                Cancelar
              </button>
              <button
                type="button"
                className="inbal-btn inbal-btn--primario"
                disabled={contando || !!errorConteo || total === 0}
                onClick={exportar}
              >
                {total ? `Exportar ${fichas(total)}` : 'Exportar'}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  )
}
