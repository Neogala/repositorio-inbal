import { RichText } from '@payloadcms/richtext-lexical/react'
import type { ComponentProps } from 'react'

// Texto con formato de una página (lo que se escribe en el editor del panel).
export function TextoPagina({ contenido }: { contenido: unknown }) {
  return <RichText data={contenido as ComponentProps<typeof RichText>['data']} />
}
