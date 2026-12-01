'use client'

// Aviso en "Bloques curatoriales" del acervo (INBAL-311): si una curaduría u obra elegida
// no está publicada, el sitio no la muestra (el bloque se oculta o el botón dice
// "Recorrido en preparación"). Aquí se avisa para que el editor lo sepa antes de guardar.
import { useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

type Valores = Record<string, { value?: unknown } | undefined>
type Pendiente = { tipo: string; titulo: string }

const ids = (v: unknown): number[] =>
  (Array.isArray(v) ? v : v == null ? [] : [v])
    .map((x) => (typeof x === 'object' && x ? (x as { id?: unknown }).id : x))
    .filter((x): x is number => typeof x === 'number')

async function ocultos(coleccion: 'obras' | 'curadurias', lista: number[]) {
  if (!lista.length) return []
  const qs = new URLSearchParams({ depth: '0', limit: String(lista.length) })
  lista.forEach((id, i) => qs.append(`where[id][in][${i}]`, String(id)))
  qs.append('select[titulo]', 'true')
  qs.append('select[publicada]', 'true')
  const r = await fetch(`/api/${coleccion}?${qs}`, { credentials: 'include' })
  if (!r.ok) return []
  const { docs } = (await r.json()) as { docs: { titulo: string; publicada?: boolean }[] }
  return docs.filter((d) => !d.publicada).map((d) => d.titulo)
}

export function AvisoBloquesAcervo() {
  const campos = useFormFields(([f]) => f) as Valores
  const recorrido = ids(campos['curaduria.recorrido']?.value)
  const obraMes = ids(campos['obraMes.obra']?.value)
  const fundacional = ids(campos['fundacional.obras']?.value)
  const clave = JSON.stringify([recorrido, obraMes, fundacional])
  const [pendientes, setPendientes] = useState<Pendiente[]>([])

  useEffect(() => {
    let vigente = true
    const [r, o, f] = JSON.parse(clave) as number[][]
    Promise.all([ocultos('curadurias', r), ocultos('obras', o), ocultos('obras', f)])
      .then(([cur, mes, fun]) => {
        if (!vigente) return
        setPendientes([
          ...cur.map((titulo) => ({ tipo: 'La curaduría', titulo })),
          ...mes.map((titulo) => ({ tipo: 'La obra comentada', titulo })),
          ...fun.map((titulo) => ({ tipo: 'En Colección fundacional, la obra', titulo })),
        ])
      })
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [clave])

  if (!pendientes.length) return null
  return (
    <div className="inbal-aviso-bloques" role="status">
      <b>Hay contenido elegido que no está publicado</b>
      <ul>
        {pendientes.map((p) => (
          <li key={p.tipo + p.titulo}>
            {p.tipo} «{p.titulo}» está oculta: no se verá en el sitio hasta publicarla.
          </li>
        ))}
      </ul>
    </div>
  )
}
