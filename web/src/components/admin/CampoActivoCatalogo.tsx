'use client'

// Casilla "Activo" de un valor de catálogo (INBAL-326). Antes de desactivar un valor que ya
// estaba activo, muestra cuántas fichas de obra lo usan (número real, del servidor) y pide
// confirmación. Cancelar deja la casilla como estaba; confirmar solo la desmarca, y al
// guardar el valor deja de ofrecerse para nuevas asignaciones. Ninguna ficha cambia.
import {
  CheckboxInput,
  ConfirmationModal,
  FieldDescription,
  toast,
  useDocumentInfo,
  useField,
  useModal,
} from '@payloadcms/ui'
import type { CheckboxFieldClientProps } from 'payload'
import { useState } from 'react'

import { avisoDesactivar } from '@/lib/catalogos-inactivos'

export function CampoActivoCatalogo({ field, path, readOnly }: CheckboxFieldClientProps) {
  const { value, setValue } = useField<boolean>({ path })
  const { id, collectionSlug, savedDocumentData } = useDocumentInfo()
  const { openModal } = useModal()
  const [aviso, setAviso] = useState('')
  const [contando, setContando] = useState(false)
  const modal = `desactivar-${collectionSlug}-${id ?? 'nuevo'}`
  const activo = value !== false
  const guardadoActivo = savedDocumentData?.activo !== false

  const alternar = async () => {
    if (!activo || id == null || !guardadoActivo) return setValue(!activo)
    setContando(true)
    try {
      const r = await fetch(`/api/${collectionSlug}/${id}/fichas`, { credentials: 'include' })
      if (!r.ok) throw new Error(String(r.status))
      const { total } = (await r.json()) as { total: number }
      setAviso(avisoDesactivar(total))
      openModal(modal)
    } catch {
      toast.error('No se pudo contar las fichas vinculadas. Intenta de nuevo.')
    } finally {
      setContando(false)
    }
  }

  return (
    <div className="field-type checkbox inbal-activo-catalogo">
      <CheckboxInput
        id={`field-${path.replace(/\./g, '__')}`}
        name={path}
        checked={activo}
        label={field.label}
        readOnly={readOnly || contando}
        onToggle={() => void alternar()}
      />
      <FieldDescription path={path} description={field.admin?.description} />
      {!activo && guardadoActivo && id != null && (
        <p className="inbal-campo-motivo" role="note">
          Guarda para desactivarlo. Las fichas que lo usan no cambian.
        </p>
      )}
      <ConfirmationModal
        modalSlug={modal}
        heading="¿Desactivar este valor?"
        body={aviso}
        confirmLabel="Desactivar"
        cancelLabel="Cancelar"
        onConfirm={() => setValue(false)}
      />
    </div>
  )
}
