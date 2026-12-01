'use client'

import {
  useAllFormFields,
  useAuth,
  useDocumentInfo,
  useForm,
  useFormModified,
} from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'

import {
  borrarCopia,
  camposCambiados,
  claveCopia,
  guardarCopia,
  leerCopia,
  type Copia,
} from '@/lib/copia-obra'

const PAUSA_MS = 1500

const formatoHora = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Mexico_City',
})

// Arriba de la ficha: guarda en este navegador lo que se escribe y, al volver a la obra,
// ofrece recuperarlo si no se llegó a guardar.
export function CopiaRecuperacion() {
  const { id, lastUpdateTime } = useDocumentInfo()
  const { user } = useAuth()
  const [fields, dispatchFields] = useAllFormFields()
  const { setModified } = useForm()
  const modificada = useFormModified()
  const [copia, setCopia] = useState<Copia | null>(null)
  const base = useRef<Record<string, unknown> | null>(null)
  const guardadoPrevio = useRef(lastUpdateTime)

  const clave = user ? claveCopia(user.id, id) : null
  // Lo que identifica la obra: su No. SIGROPAM o, si no tiene, su No. de Pago en Especie.
  const sigropam = fields.sigropam?.value || fields.pagoEspecie?.value

  useEffect(() => {
    if (!clave) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCopia(leerCopia(clave))
  }, [clave])

  // Una obra nueva ya guardada deja de ser "nueva": su copia sobra.
  useEffect(() => {
    if (!user || !id || !sigropam) return
    const nueva = claveCopia(user.id)
    const campos = leerCopia(nueva)?.campos
    if (campos && (campos.sigropam || campos.pagoEspecie) === sigropam) borrarCopia(nueva)
  }, [id, sigropam, user])

  // Guardó bien: ya no hay nada que recuperar.
  useEffect(() => {
    if (guardadoPrevio.current === lastUpdateTime) return
    guardadoPrevio.current = lastUpdateTime
    if (clave) borrarCopia(clave)
    setCopia(null)
  }, [clave, lastUpdateTime])

  useEffect(() => {
    const valores = Object.fromEntries(Object.entries(fields).map(([c, f]) => [c, f.value]))
    if (!modificada) {
      base.current = valores
      return
    }
    // Con una copia sin decidir no se escribe encima: sería perderla.
    if (!clave || !base.current || copia) return
    const referencia = base.current
    const pausa = setTimeout(() => {
      const cambios = camposCambiados(valores, referencia)
      if (Object.keys(cambios).length) guardarCopia(clave, cambios)
      else borrarCopia(clave)
    }, PAUSA_MS)
    return () => clearTimeout(pausa)
  }, [clave, copia, fields, modificada])

  if (!copia || !clave) return null

  function recuperar() {
    if (!copia) return
    for (const [path, value] of Object.entries(copia.campos)) {
      if (fields[path]) dispatchFields({ type: 'UPDATE', path, value })
    }
    setModified(true)
    setCopia(null)
  }

  function descartar() {
    if (clave) borrarCopia(clave)
    setCopia(null)
  }

  const guardadaDespues = lastUpdateTime && new Date(lastUpdateTime).getTime() > copia.fecha
  return (
    <div className="inbal-revision inbal-copia" role="status">
      <span>
        Tienes cambios sin guardar ({formatoHora.format(copia.fecha)}).
        {guardadaDespues ? ' La obra se guardó después: revisa antes de guardar.' : ''}
      </span>
      <span className="inbal-copia__acciones">
        <button type="button" className="inbal-btn inbal-btn--primario" onClick={recuperar}>
          Recuperar
        </button>
        <button type="button" className="inbal-btn" onClick={descartar}>
          Descartar
        </button>
      </span>
    </div>
  )
}
