import { APIError, type CollectionConfig } from 'payload'

import { soloContenidos } from '../access/roles'
import { limitarConsultasPublicas } from '../hooks/limitar-consultas-publicas'
import { revalidarAlBorrar, revalidarAlGuardar } from '../hooks/revalidar'
import { LIMITE_DOCUMENTO_MB, MENSAJE_PDF_GRANDE } from '../lib/limites'
import { campoPermisosUso } from '../lib/permisos-uso'

// Documentos PDF ligados a obras (INBAL-259): fichas, catálogos razonados, artículos. Se
// consultan en la ficha pública de cada obra. El tope de tamaño está en lib/limites.ts.
export { LIMITE_DOCUMENTO_MB }

export const Documentos: CollectionConfig = {
  slug: 'documentos',
  labels: { singular: 'Documento', plural: 'Documentos' },
  admin: {
    group: 'Colección',
    useAsTitle: 'titulo',
    hideAPIURL: true,
    defaultColumns: ['titulo', 'filename', 'updatedAt'],
    description: `Archivos PDF de hasta ${LIMITE_DOCUMENTO_MB} MB que se consultan en la ficha de sus obras.`,
    components: {
      views: { list: { Component: '/components/admin/galeria/ListaRegistros#ListaDocumentos' } },
    },
  },
  access: {
    // El público solo ve los documentos de obras publicadas; la regla también aplica al
    // archivo en /api/documentos/file.
    read: ({ req: { user } }) => (user ? true : { 'obras.publicada': { equals: true } }),
    create: ({ req: { user } }) => Boolean(user),
    update: ({ req: { user } }) => Boolean(user),
    delete: soloContenidos,
  },
  hooks: {
    beforeOperation: [limitarConsultasPublicas()],
    beforeChange: [
      ({ data, req }) => {
        // Payload ya calculó el tamaño del archivo nuevo en data.filesize.
        const tamano = req.file ? Number(data.filesize ?? req.file.size ?? 0) : 0
        // Error público con el nombre fijado a mano: en el build de producción el nombre de la
        // clase se minifica y, sin él, Payload responde "An unknown error occurred." (igual
        // que errorPublico en Users.ts).
        if (tamano > LIMITE_DOCUMENTO_MB * 1024 * 1024) {
          const error = new APIError(MENSAJE_PDF_GRANDE, 400, null, true)
          error.name = 'APIError'
          throw error
        }
        return data
      },
    ],
    afterChange: [revalidarAlGuardar],
    afterDelete: [revalidarAlBorrar],
  },
  upload: {
    // Solo PDF: nada que el navegador ejecute.
    mimeTypes: ['application/pdf'],
  },
  fields: [
    { name: 'titulo', label: 'Título', type: 'text', required: true },
    {
      name: 'descripcion',
      label: 'Descripción breve',
      type: 'textarea',
      admin: { description: 'Opcional. Se muestra junto al documento en la ficha.' },
    },
    {
      name: 'obras',
      label: 'Obras',
      type: 'relationship',
      relationTo: 'obras',
      hasMany: true,
      required: true,
      maxDepth: 0,
      admin: {
        description:
          'Escribe el título o el No. SIGROPAM. El documento se ve en la ficha de cada obra publicada.',
      },
    },
    campoPermisosUso(),
  ],
}
