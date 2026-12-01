'use client'

// Visor del formulario de obra: la imagen grande y una vista previa en vivo de
// cómo se verá la obra en el sitio (se actualiza mientras se escribe).
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { muestraImagen } from '@/lib/derechos'
import { nombreDeMuseo } from '@/lib/museos'

type ImagenValor = number | string | { url?: string; sizes?: { ficha?: { url?: string } } } | null | undefined

export function VistaImagen() {
  const { id: idObra } = useDocumentInfo()
  const campos = useFormFields(([f]) => ({
    imagen: f.imagen?.value as ImagenValor,
    titulo: f.titulo?.value as string | undefined,
    autor: f.autor?.value as string | undefined,
    fecha: f.fechaTexto?.value as string | undefined,
    tecnica: f.tecnica?.value as string | undefined,
    museo: f.museo?.value as string | undefined,
    publicada: f.publicada?.value as boolean | undefined,
    derechos: f.derechos?.value as string | undefined,
  }))

  const directa =
    campos.imagen && typeof campos.imagen === 'object'
      ? (campos.imagen.sizes?.ficha?.url ?? campos.imagen.url ?? null)
      : null
  const id = typeof campos.imagen === 'number' || typeof campos.imagen === 'string' ? campos.imagen : null
  const [remota, setRemota] = useState<{ id: number | string; src: string | null } | null>(null)

  useEffect(() => {
    if (id == null) return
    let vigente = true
    fetch(`/api/media/${id}?depth=0`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => vigente && setRemota({ id, src: m?.sizes?.ficha?.url ?? m?.url ?? null }))
      .catch(() => vigente && setRemota({ id, src: null }))
    return () => {
      vigente = false
    }
  }, [id])

  const src = directa ?? (remota && remota.id === id ? remota.src : null)
  const sinDerechos = !muestraImagen(campos.derechos as string | null | undefined)
  const sinImagen = !src || sinDerechos

  return (
    <div className="inbal-visor">
      <p className="inbal-visor__ceja">Vista previa en el sitio</p>
      <div className="inbal-visor__marco">
        {sinImagen ? (
          <span className="inbal-visor__vacio">
            {src && sinDerechos ? 'Sin derechos validados: se publica sin imagen' : 'Sin imagen'}
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src!} alt="Vista previa de la imagen de la obra" />
        )}
      </div>
      <div className="inbal-visor__ficha">
        <span className={`inbal-visor__estado ${campos.publicada ? 'es-publicada' : ''}`}>
          {campos.publicada ? 'Publicada' : 'Oculta'}
        </span>
        <b>{campos.titulo || 'Sin título'}</b>
        <i>{campos.autor || 'Autor'}</i>
        <small>{[campos.fecha, campos.tecnica].filter(Boolean).join(' · ')}</small>
        {campos.museo && <small className="inbal-visor__museo">{nombreDeMuseo(campos.museo)}</small>}
      </div>
      {idObra && (
        <a className="inbal-visor__historial" href={`/admin/collections/obras/${idObra}/versions`}>
          Ver historial de cambios →
        </a>
      )}
    </div>
  )
}
