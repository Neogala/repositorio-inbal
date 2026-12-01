'use client'

// "Derechos de imagen" (INBAL-315). Confirmar derechos (libre o uso autorizado) es un permiso
// aparte: quien no lo tiene no ve esas opciones. El administrador de contenidos sin ese
// permiso lo ve en solo lectura, porque no edita fichas. El servidor lo valida aparte en
// hooks/permisos-obra.ts.
import { SelectField, useAuth, useField } from '@payloadcms/ui'
import type { SelectFieldClientProps } from 'payload'

import { esSuperadmin, trabajaEnAcervo, validaDerechos } from '@/access/roles'

const CONFIRMADOS = new Set(['libre', 'autorizada'])
const valorDe = (o: unknown) => (typeof o === 'string' ? o : (o as { value: string }).value)

export function CampoDerechos(props: SelectFieldClientProps) {
  const { user } = useAuth()
  const { value } = useField<string>({ path: props.path })
  if (validaDerechos(user)) return <SelectField {...props} />

  const editaFicha = esSuperadmin(user) || trabajaEnAcervo(user)
  // Sin el permiso solo se puede dejar por confirmar o marcar restringida; el valor actual se
  // conserva para que se vea aunque ya esté confirmado.
  const opciones = props.field.options.filter(
    (o) => !CONFIRMADOS.has(valorDe(o)) || valorDe(o) === value,
  )
  return (
    <>
      <SelectField
        {...props}
        field={{ ...props.field, options: opciones }}
        readOnly={props.readOnly || !editaFicha}
      />
      <p className="inbal-campo-motivo" role="note">
        {editaFicha
          ? 'Confirmar los derechos (libre o uso autorizado) lo hace el responsable del acervo con permiso para validar derechos.'
          : 'Solo lectura: los derechos los valida el responsable del acervo con permiso para validarlos.'}
      </p>
    </>
  )
}
