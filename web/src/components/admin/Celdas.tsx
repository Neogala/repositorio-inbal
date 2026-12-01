import Link from 'next/link'
import type { DefaultServerCellComponentProps } from 'payload'

import type { Media } from '@/payload-types'

// Celdas de la lista de obras en el panel.

// INBAL-249: en la papelera la obra se abre en /trash/:id; la ruta normal da 404 y regresaba
// a la galería.
const urlEdicion = (coleccion: string, rowData: DefaultServerCellComponentProps['rowData']) =>
  `/admin/collections/${coleccion}/${rowData.deletedAt ? 'trash/' : ''}${rowData.id}`

// Miniatura de la obra; también abre la obra, igual que el título.
export async function CeldaImagen({ cellData, payload, rowData, collectionSlug }: DefaultServerCellComponentProps) {
  const media: Media | null = !cellData
    ? null
    : typeof cellData === 'object'
      ? (cellData as Media)
      : await payload.findByID({ collection: 'media', id: cellData, depth: 0 }).catch(() => null)
  const src = media?.sizes?.miniatura?.url ?? media?.url
  return (
    <Link href={urlEdicion(collectionSlug, rowData)} aria-label="Abrir obra" tabIndex={-1}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="inbal-celda-imagen" src={src} alt="" width={44} height={44} loading="lazy" />
      ) : (
        <span className="inbal-celda-imagen inbal-celda-imagen--vacia">Sin imagen</span>
      )}
    </Link>
  )
}

// El título siempre abre la obra, aunque no sea la primera columna.
export function CeldaTitulo({ cellData, rowData, collectionSlug }: DefaultServerCellComponentProps) {
  return (
    <Link className="inbal-celda-titulo" href={urlEdicion(collectionSlug, rowData)}>
      {String(cellData ?? 'Sin título')}
    </Link>
  )
}

export function CeldaEstado({ cellData }: DefaultServerCellComponentProps) {
  return cellData ? (
    <span className="inbal-pill inbal-pill--ok">Publicada</span>
  ) : (
    <span className="inbal-pill inbal-pill--off">Oculta</span>
  )
}

const DERECHOS: Record<string, [string, string]> = {
  libre: ['Libre', 'ok'],
  autorizada: ['Autorizada', 'ok'],
  restringida: ['Restringida', 'error'],
  'por-confirmar': ['Por confirmar', 'aviso'],
}

export function CeldaDerechos({ cellData }: DefaultServerCellComponentProps) {
  const [texto, tono] = DERECHOS[String(cellData)] ?? ['Sin dato', 'off']
  return <span className={`inbal-pill inbal-pill--${tono}`}>{texto}</span>
}
