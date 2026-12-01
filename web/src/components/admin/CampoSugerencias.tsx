'use client'

// Campo de texto con sugerencias de los valores que ya existen (autor, técnica),
// para no escribir el mismo dato de dos formas distintas.
import { FieldDescription, FieldError, FieldLabel, useField } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'
import { useEffect, useId, useState } from 'react'

// Pide al servidor los 20 valores más usados que contienen lo escrito (antes bajaba
// todas las obras para armar la lista).
async function valoresExistentes(campo: string, q: string, signal: AbortSignal): Promise<string[]> {
  const r = await fetch(`/api/obras-panel/sugerencias?campo=${campo}&q=${encodeURIComponent(q)}`, {
    credentials: 'include',
    signal,
  })
  return r.ok ? r.json() : []
}

export function CampoSugerencias({ field, path }: TextFieldClientProps) {
  const { value, setValue, showError } = useField<string>({ path })
  const [opciones, setOpciones] = useState<string[]>([])
  const lista = useId()

  const texto = value ?? ''
  useEffect(() => {
    const control = new AbortController()
    const t = setTimeout(() => {
      valoresExistentes(field.name, texto, control.signal)
        .then(setOpciones)
        .catch(() => {})
    }, 200)
    return () => {
      clearTimeout(t)
      control.abort()
    }
  }, [field.name, texto])

  return (
    <div className={`field-type text${showError ? ' error' : ''}`}>
      <FieldLabel label={field.label} required={field.required} path={path} />
      <div className="field-type__wrap">
        <FieldError path={path} showError={showError} />
        <input
          id={`field-${path.replace(/\./g, '__')}`}
          name={path}
          type="text"
          list={lista}
          value={value ?? ''}
          placeholder={
            typeof field.admin?.placeholder === 'string' ? field.admin.placeholder : undefined
          }
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
        />
        <datalist id={lista}>
          {opciones.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      </div>
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  )
}
