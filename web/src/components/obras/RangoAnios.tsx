'use client'

import { useId, useState, type FocusEvent, type FormEvent } from 'react'

import { leerRangoAnios } from '@/lib/filtros-obras'

// Rango de años con dos campos numéricos (INBAL-341). Antes eran dos listas de más de mil
// años cada una (y la mitad de los nodos de /obras, INBAL-349). Se aplica con Enter, con el
// botón o al salir del grupo; un rango al revés se intercambia y se dice.
export function RangoAnios({
  desde,
  hasta,
  onAplicar,
  etiquetaDesde,
  etiquetaHasta,
  className,
  claseMensaje,
}: {
  desde: number | null
  hasta: number | null
  onAplicar: (desde: number | null, hasta: number | null) => void
  etiquetaDesde: string
  etiquetaHasta: string
  className?: string
  claseMensaje?: string
}) {
  const id = useId()
  const [textoDesde, setTextoDesde] = useState(desde == null ? '' : String(desde))
  const [textoHasta, setTextoHasta] = useState(hasta == null ? '' : String(hasta))
  const [mensaje, setMensaje] = useState<{ error: boolean; texto: string } | null>(null)
  // Si el rango cambia desde fuera (chip, Limpiar, atrás), los campos lo siguen.
  const [previo, setPrevio] = useState({ desde, hasta })
  if (previo.desde !== desde || previo.hasta !== hasta) {
    setPrevio({ desde, hasta })
    setTextoDesde(desde == null ? '' : String(desde))
    setTextoHasta(hasta == null ? '' : String(hasta))
  }

  function aplicar() {
    const r = leerRangoAnios(textoDesde, textoHasta)
    if ('error' in r) {
      setMensaje({ error: true, texto: r.error })
      return
    }
    if (r.intercambiado) {
      setTextoDesde(String(r.desde))
      setTextoHasta(String(r.hasta))
      setMensaje({
        error: false,
        texto: `El año final era menor que el inicial; se buscó de ${r.desde} a ${r.hasta}.`,
      })
    } else {
      setMensaje(null)
    }
    if (r.desde !== desde || r.hasta !== hasta) onAplicar(r.desde, r.hasta)
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    aplicar()
  }

  // Pasar de Desde a Hasta no aplica todavía; salir del grupo, sí.
  function salir(e: FocusEvent<HTMLFormElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) aplicar()
  }

  const idMensaje = `${id}-mensaje`
  return (
    <form className={className} onSubmit={enviar} onBlur={salir} noValidate>
      <label className="visually-hidden" htmlFor={`${id}-desde`}>
        {etiquetaDesde}
      </label>
      <input
        id={`${id}-desde`}
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        placeholder="Desde"
        value={textoDesde}
        aria-invalid={mensaje?.error || undefined}
        aria-describedby={mensaje ? idMensaje : undefined}
        onChange={(e) => {
          setTextoDesde(e.target.value)
          setMensaje(null)
        }}
      />
      <span aria-hidden="true">–</span>
      <label className="visually-hidden" htmlFor={`${id}-hasta`}>
        {etiquetaHasta}
      </label>
      <input
        id={`${id}-hasta`}
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        placeholder="Hasta"
        value={textoHasta}
        aria-invalid={mensaje?.error || undefined}
        aria-describedby={mensaje ? idMensaje : undefined}
        onChange={(e) => {
          setTextoHasta(e.target.value)
          setMensaje(null)
        }}
      />
      <button type="submit">Aplicar</button>
      <p id={idMensaje} className={claseMensaje} role="status" aria-live="polite">
        {mensaje?.texto}
      </p>
    </form>
  )
}
