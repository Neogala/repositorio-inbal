'use client'

// Exportar a Excel la búsqueda avanzada (INBAL-328): todos los resultados con los filtros y
// el orden de la tabla (o las obras seleccionadas), con la miniatura de cada obra en la
// columna «Imagen». Antes de generar se confirma el total y se avisa del tiempo y el peso.
import { useEffect, useRef, useState } from 'react'

import { armarEnNavegador, pedirJson } from '@/components/exportar/archivos'
import { textoAvance, useExportacion } from '@/components/exportar/useExportacion'
import { hojasInvestigacion } from '@/lib/exportar/investigacion'
import { TAMANOS_SITIO, fechaArchivo, planExportacion, type Lote } from '@/lib/exportar/partes'
import {
  escribirInvestigacion,
  type EstadoInvestigacion,
  type RegistroInvestigacion,
} from '@/lib/filtros-investigacion'

import styles from './investigacion.module.css'

const obras = (n: number) => `${n.toLocaleString('es-MX')} ${n === 1 ? 'obra' : 'obras'}`

export function ExportarInvestigacion({
  estado,
  total,
  seleccionadas,
  decir,
}: {
  estado: EstadoInvestigacion
  total: number
  seleccionadas: RegistroInvestigacion[]
  decir: (m: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [miniaturas, setMiniaturas] = useState(true)
  const exp = useExportacion()
  const panel = useRef<HTMLDivElement>(null)
  const porSeleccion = seleccionadas.length > 0
  const cuantas = porSeleccion ? seleccionadas.length : total
  const plan = planExportacion(
    cuantas,
    miniaturas ? TAMANOS_SITIO.conMiniaturas : TAMANOS_SITIO.sinMiniaturas,
  )
  const ocupado = exp.fase === 'corriendo'

  useEffect(() => {
    if (abierto) panel.current?.querySelector<HTMLElement>('input, button')?.focus()
  }, [abierto])

  function abrir() {
    if (!cuantas) return decir('No hay registros que exportar')
    exp.reiniciar()
    setAbierto(true)
  }

  async function exportar() {
    const qs = escribirInvestigacion({ ...estado, pagina: 1, letra: null })
    const sel = seleccionadas.map((r) => r.clave)
    const ahora = new Date()
    const busqueda = `${window.location.origin}/investigacion?${qs}`
    await exp.iniciar({
      plan,
      base: `inbal-busqueda-${fechaArchivo(ahora)}`,
      pedirLote: (desde, cantidad, senal) => {
        const p = new URLSearchParams(porSeleccion ? {} : qs)
        if (porSeleccion) p.set('sel', sel.slice(desde, desde + cantidad).join(','))
        else p.set('lote', String(desde / plan.porLote))
        if (miniaturas) p.set('miniaturas', '1')
        return pedirJson<Lote>(`/investigacion/exportar?${p}`, { signal: senal })
      },
      armar: (lotes, parte, partes) =>
        armarEnNavegador(
          hojasInvestigacion(lotes, {
            miniaturas,
            notas: [
              ['Fecha', ahora.toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })],
              [
                porSeleccion ? 'Obras seleccionadas' : 'Búsqueda',
                porSeleccion ? sel.length : busqueda,
              ],
              ['Total', cuantas],
              ['Parte', `${parte} de ${partes}`],
            ],
          }),
        ),
      alCerrar: (r) => {
        if (r.estado === 'terminada')
          decir(
            `${obras(r.exportadas)} exportadas a Excel${r.archivos > 1 ? ` en ${r.archivos} archivos` : ''}`,
          )
      },
    })
  }

  return (
    <>
      <button
        type="button"
        className={`${styles.btn} ${styles.ghost}`}
        onClick={abrir}
        aria-expanded={abierto}
        aria-controls="exportar-excel"
        aria-disabled={cuantas === 0}
      >
        {porSeleccion ? `Exportar Excel (${seleccionadas.length})` : 'Exportar Excel'}
      </button>
      {abierto && (
        <div
          id="exportar-excel"
          ref={panel}
          className={styles.exportar}
          role="region"
          aria-label="Exportar a Excel"
          onKeyDown={(e) => e.key === 'Escape' && !ocupado && setAbierto(false)}
        >
          <div aria-live="polite" aria-atomic="true">
            {exp.fase === 'inactiva' && (
              <p>
                Se exportarán <b>{obras(cuantas)}</b>{' '}
                {porSeleccion
                  ? 'seleccionadas'
                  : 'de la búsqueda, con sus filtros y en el orden de la tabla'}
                {plan.archivos > 1
                  ? `, en ${plan.archivos} archivos de hasta ${plan.porArchivo.toLocaleString('es-MX')} obras${plan.zip ? ' juntos en un .zip' : ' que se descargarán uno por uno'}.`
                  : '.'}
              </p>
            )}
            {(exp.fase === 'corriendo' || exp.fase === 'error') && exp.avance && (
              <>
                <progress
                  className={styles.barra}
                  max={exp.avance.total}
                  value={exp.avance.hechas}
                  aria-label="Avance de la exportación"
                />
                {exp.fase === 'corriendo' && <p>{textoAvance(exp.avance, exp.fase)}</p>}
              </>
            )}
            {exp.fase === 'error' && (
              <p className={styles.error} role="alert">
                {exp.mensaje} Puedes reintentar: sigue donde se quedó.
              </p>
            )}
            {exp.fase === 'lista' && exp.resultado && (
              <p>
                Listo: {obras(exp.resultado.exportadas)} en{' '}
                {exp.resultado.archivos === 1 ? 'un archivo' : `${exp.resultado.archivos} archivos`}
                .
                {exp.resultado.incidencias.length > 0 &&
                  ` ${exp.resultado.incidencias.length} con imagen no disponible (detalle en la hoja Incidencias).`}
              </p>
            )}
            {exp.fase === 'cancelada' && <p>Exportación cancelada.</p>}
          </div>

          {exp.fase === 'inactiva' && (
            <label className={styles.exportarOpcion}>
              <input
                type="checkbox"
                checked={miniaturas}
                onChange={(e) => setMiniaturas(e.target.checked)}
              />
              <span>
                Incluir miniaturas
                <small>
                  La imagen principal de cada obra, reducida. Las miniaturas pueden aumentar el
                  tiempo de generación y el peso del archivo
                  {miniaturas
                    ? ` (unos ${Math.max(1, Math.round((cuantas * 8) / 1024)).toLocaleString('es-MX')} MB).`
                    : '.'}
                </small>
              </span>
            </label>
          )}

          <div className={styles.exportarBotones}>
            {exp.fase === 'inactiva' && (
              <button
                type="button"
                className={`${styles.btn} ${styles.primary}`}
                onClick={exportar}
              >
                Descargar {obras(cuantas)}
              </button>
            )}
            {exp.fase === 'error' && (
              <button
                type="button"
                className={`${styles.btn} ${styles.primary}`}
                onClick={exp.reintentar}
              >
                Reintentar
              </button>
            )}
            {ocupado || exp.fase === 'error' ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.ghost}`}
                onClick={exp.cancelar}
              >
                Cancelar
              </button>
            ) : (
              <button
                type="button"
                className={`${styles.btn} ${styles.ghost}`}
                onClick={() => setAbierto(false)}
              >
                {exp.fase === 'inactiva' ? 'Cancelar' : 'Cerrar'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
