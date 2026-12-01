'use client'

// "Sustituir en las fichas vinculadas" (INBAL-326): acción aparte de desactivar. Se elige un
// valor activo del mismo catálogo, se muestran origen, destino y fichas afectadas, y solo al
// confirmar el servidor pasa esas fichas al destino. El origen no se desactiva.
import {
  ConfirmationModal,
  RelationshipField,
  toast,
  useDocumentInfo,
  useField,
  useForm,
  useModal,
} from '@payloadcms/ui'
import type { RelationshipFieldClientProps } from 'payload'
import { useState } from 'react'

import { resumenSustitucion, sustitucionLista } from '@/lib/catalogos-inactivos'

const idDe = (v: unknown) =>
  v && typeof v === 'object'
    ? ((v as { id?: unknown; value?: unknown }).id ?? (v as { value?: unknown }).value)
    : v

export function SustituirTermino(props: RelationshipFieldClientProps) {
  const { path } = props
  const { value, setValue } = useField({ path })
  const { setModified } = useForm()
  const { id, collectionSlug, savedDocumentData } = useDocumentInfo()
  const { openModal } = useModal()
  const [resumen, setResumen] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const destino = idDe(value)
  const modal = `sustituir-${collectionSlug}-${id}`
  const origen = String(savedDocumentData?.nombre ?? '')

  const preparar = async () => {
    setOcupado(true)
    try {
      const [f, d] = await Promise.all([
        fetch(`/api/${collectionSlug}/${id}/fichas`, { credentials: 'include' }),
        fetch(`/api/${collectionSlug}/${destino}?depth=0`, { credentials: 'include' }),
      ])
      if (!f.ok || !d.ok) throw new Error('consulta')
      const { total } = (await f.json()) as { total: number; papelera: number }
      const { nombre } = (await d.json()) as { nombre: string }
      if (!total) {
        toast.info('Este valor no tiene fichas vinculadas; no hay nada que sustituir.')
        return
      }
      setResumen(resumenSustitucion(origen, nombre, total))
      openModal(modal)
    } catch {
      toast.error('No se pudieron revisar las fichas vinculadas. Intenta de nuevo.')
    } finally {
      setOcupado(false)
    }
  }

  const aplicar = async () => {
    const r = await fetch(`/api/${collectionSlug}/${id}/sustituir`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destino }),
    })
    const j = (await r.json().catch(() => ({}))) as {
      error?: string
      total?: number
      destino?: string
    }
    if (!r.ok) {
      toast.error(j.error ?? 'No se pudo sustituir. Intenta de nuevo.')
      return
    }
    toast.success(sustitucionLista(j.total ?? 0, String(j.destino ?? '')))
    setValue(null)
    setModified(false)
  }

  return (
    <div className="inbal-sustituir">
      <RelationshipField {...props} />
      <button
        type="button"
        className="inbal-btn"
        disabled={destino == null || ocupado || props.readOnly}
        onClick={() => void preparar()}
      >
        Sustituir en las fichas vinculadas
      </button>
      <ConfirmationModal
        modalSlug={modal}
        heading="¿Sustituir en las fichas vinculadas?"
        body={resumen}
        confirmLabel="Sustituir"
        confirmingLabel="Sustituyendo…"
        cancelLabel="Cancelar"
        onConfirm={aplicar}
      />
    </div>
  )
}
