'use client'

// No. SIGROPAM con la casilla "No se cuenta con No. SIGROPAM" (INBAL-330). Marcada, el número
// queda vacío y deshabilitado y la obra se identifica por su No. de Pago en Especie, que se
// vuelve obligatorio. El servidor aplica la misma regla (collections/Obras.ts).
import { TextField, useField } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'

import { ETIQUETA_SIN_SIGROPAM } from '@/lib/clave-obra'

export function CampoSigropam(props: TextFieldClientProps) {
  const { value: sin, setValue: setSin } = useField<boolean>({ path: 'sinSigropam' })
  const { setValue: setSigropam } = useField<string | null>({ path: props.path })
  const bloqueado = Boolean(props.readOnly || props.field.admin?.readOnly)
  return (
    <div
      className="campo-sigropam"
      style={props.field.admin?.width ? { width: props.field.admin.width } : undefined}
    >
      <TextField
        {...props}
        readOnly={bloqueado || Boolean(sin)}
        field={{
          ...props.field,
          required: !sin,
          admin: {
            ...props.field.admin,
            width: undefined,
            placeholder: sin ? 'Sin No. SIGROPAM' : props.field.admin?.placeholder,
            description: sin
              ? 'Esta obra se identifica por su No. de Pago en Especie.'
              : props.field.admin?.description,
          },
        }}
      />
      <label className="campo-sigropam__casilla">
        <input
          type="checkbox"
          name="sinSigropam"
          checked={Boolean(sin)}
          disabled={bloqueado}
          onChange={(e) => {
            setSin(e.target.checked)
            if (e.target.checked) setSigropam(null)
          }}
        />
        <span>{ETIQUETA_SIN_SIGROPAM}</span>
      </label>
    </div>
  )
}

// El campo sinSigropam se dibuja dentro de CampoSigropam; aquí solo queda en el formulario.
export function CasillaOculta() {
  return null
}
