import { serializarJsonLd } from '@/lib/datos-estructurados'

// INBAL-345: datos estructurados para buscadores. El JSON va escapado (serializarJsonLd):
// un texto del panel con '</script>' no puede cerrar la etiqueta.
export function JsonLd({ datos }: { datos: unknown }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializarJsonLd(datos) }} />
  )
}
