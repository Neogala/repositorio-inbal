'use client'

import { DefaultListView } from '@payloadcms/ui'
import type { ListViewClientProps } from 'payload'

import { GaleriaImagenes } from './GaleriaImagenes'
import { GaleriaObras } from './GaleriaObras'
import { ListaAudios } from './ListaRegistros'

// INBAL-249: papelera de Obras, Imágenes y Audios. Las listas propias del panel se muestran
// como siempre; cuando Payload abre la papelera (/admin/collections/<slug>/trash) se usa su
// vista de lista, que ya trae Restaurar y Borrar para siempre.

const conPapelera = (Lista: () => React.ReactNode) =>
  function ListaConPapelera(props: ListViewClientProps) {
    if (props.viewType === 'trash') return <DefaultListView {...props} />
    return <Lista />
  }

export const ObrasConPapelera = conPapelera(GaleriaObras)
export const ImagenesConPapelera = conPapelera(GaleriaImagenes)
export const AudiosConPapelera = conPapelera(ListaAudios)
