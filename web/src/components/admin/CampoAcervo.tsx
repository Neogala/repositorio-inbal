'use client'

// Lista de acervos para una obra: los de siempre más los que se den de alta en la
// colección Acervos con su clave, sin tocar código.
import { SelectInput, useAuth, useField } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'
import { useEffect, useState } from 'react'

import { TODOS_LOS_ACERVOS, acervoDe, trabajaEnAcervo } from '@/access/roles'

type Opcion = { value: string; label: string }
type Props = TextFieldClientProps & { opciones: Opcion[] }

async function acervosConClave(signal: AbortSignal): Promise<Opcion[]> {
  const r = await fetch(
    '/api/acervos?where[claveObras][exists]=true&limit=200&depth=0&sort=orden',
    {
      credentials: 'include',
      signal,
    },
  )
  if (!r.ok) return []
  const { docs } = (await r.json()) as { docs: { nombre: string; claveObras: string }[] }
  return docs.map((d) => ({ value: d.claveObras, label: d.nombre }))
}

export function CampoAcervo({ field, path, opciones }: Props) {
  const { value, setValue, showError } = useField<string>({ path })
  const [todos, setLista] = useState(opciones)
  const { user } = useAuth()
  // Quien trabaja en un acervo solo puede elegir el suyo (INBAL-316); el servidor lo valida
  // aparte. Con "todos los acervos" asignados ve la lista completa.
  const suyo = trabajaEnAcervo(user) ? acervoDe(user) : null
  const soloSuyo = suyo && suyo !== TODOS_LOS_ACERVOS ? suyo : null
  const lista = soloSuyo ? todos.filter((o) => o.value === soloSuyo) : todos

  // Con un solo acervo posible, una obra nueva nace con él.
  useEffect(() => {
    if (soloSuyo && !value) setValue(soloSuyo)
  }, [soloSuyo, value, setValue])

  useEffect(() => {
    const control = new AbortController()
    acervosConClave(control.signal)
      .then((nuevos) => {
        const conocidas = new Set(opciones.map((o) => o.value))
        setLista([...opciones, ...nuevos.filter((o) => !conocidas.has(o.value))])
      })
      .catch(() => {})
    return () => control.abort()
  }, [opciones])

  return (
    <div style={{ width: field.admin?.width }}>
      <SelectInput
        path={path}
        name={path}
        label={field.label}
        required={field.required}
        placeholder={
          typeof field.admin?.placeholder === 'string' ? field.admin.placeholder : undefined
        }
        options={lista}
        value={value ?? ''}
        showError={showError}
        onChange={(o) => setValue(Array.isArray(o) ? o[0]?.value : o?.value)}
      />
    </div>
  )
}
