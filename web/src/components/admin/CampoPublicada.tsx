'use client'

// Casilla "Publicada en el sitio": publicar u ocultar lo decide el administrador de
// contenidos (INBAL-292). El servidor lo valida aparte en hooks/permisos-obra.ts; aquí la
// casilla se deshabilita y explica por qué, para no dejar marcar algo que se rechazará
// al guardar (INBAL-315).
import { CheckboxField, useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import type { CheckboxFieldClientProps } from 'payload'

import { gestionaContenidos } from '@/access/roles'
import { motivoSinPublicar } from '@/lib/motivo-publicar'

export function CampoPublicada(props: CheckboxFieldClientProps) {
  const { user } = useAuth()
  // Lo guardado, no lo marcado: si estaba publicada, desmarcarla por error se puede deshacer
  // antes de guardar (el servidor solo valida el paso de oculta a publicada).
  const publicada = Boolean(useDocumentInfo().savedDocumentData?.publicada)
  const revision = useFormFields(([f]) => f.revision?.value as string | null | undefined)
  const derechos = useFormFields(([f]) => f.derechos?.value as string | null | undefined)
  const motivo = motivoSinPublicar(user, { publicada, revision, derechos })
  return (
    <>
      <CheckboxField {...props} readOnly={props.readOnly || Boolean(motivo)} />
      {motivo && gestionaContenidos(user) && (
        <p className="inbal-campo-motivo" role="note">
          {motivo}
        </p>
      )}
    </>
  )
}
