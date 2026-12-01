'use client'

// Revisión en vivo de la Página de inicio: dice qué falta y en qué pestaña, sin impedir guardar.
import { useFormFields } from '@payloadcms/ui'
import { useEffect, useMemo, useState } from 'react'
import { reduceFieldsToValues } from 'payload/shared'

import { revisarInicio, type DatosInicio, type NoVisibles } from '@/lib/revisar-inicio'

const idDe = (v: unknown) => String(v && typeof v === 'object' ? (v as { id: unknown }).id : v)

async function contarOcultas(
  imagenes: string,
  obras: string,
  accesos: string,
  signal: AbortSignal,
): Promise<NoVisibles> {
  const contar = async (ruta: string) => {
    const r = await fetch(ruta, { credentials: 'include', signal })
    return r.ok ? ((await r.json()).totalDocs as number) : 0
  }
  const privadasDe = (ids: string) =>
    ids ? contar(`/api/media?where[id][in]=${ids}&where[privada][equals]=true&limit=1&depth=0`) : 0
  const [privadas, ocultas, accesosPrivados] = await Promise.all([
    privadasDe(imagenes),
    obras ? contar(`/api/obras?where[id][in]=${obras}&where[publicada][not_equals]=true&limit=1&depth=0`) : 0,
    privadasDe(accesos),
  ])
  return { imagenes: privadas, obras: ocultas, accesos: accesosPrivados }
}

export function RevisionInicio() {
  const campos = useFormFields(([f]) => f)
  const datos = useMemo(() => reduceFieldsToValues(campos, true) as DatosInicio, [campos])
  const [ocultas, setOcultas] = useState<NoVisibles>({ imagenes: 0, obras: 0 })

  const imagenes = (datos.portadaObras ?? []).map(idDe).join(',')
  const obras = (datos.destacadas ?? [])
    .map((d) => (d as { obra?: unknown }).obra)
    .filter(Boolean)
    .map(idDe)
    .join(',')
  const accesos = (datos.accesos ?? [])
    .map((a) => a.imagen)
    .filter(Boolean)
    .map(idDe)
    .join(',')

  useEffect(() => {
    const control = new AbortController()
    contarOcultas(imagenes, obras, accesos, control.signal).then(setOcultas).catch(() => {})
    return () => control.abort()
  }, [imagenes, obras, accesos])

  const avisos = revisarInicio(datos, ocultas)

  if (!avisos.length) {
    return <p className="inbal-revision inbal-revision--ok">La página está completa.</p>
  }
  return (
    <details className="inbal-revision" role="status">
      <summary>
        <b>{avisos.length}</b> {avisos.length === 1 ? 'aviso' : 'avisos'} antes de publicar
      </summary>
      <ul>
        {avisos.map((a) => (
          <li key={a.pestana + a.texto}>
            <span>{a.pestana}</span>
            {a.texto}
          </li>
        ))}
      </ul>
    </details>
  )
}
