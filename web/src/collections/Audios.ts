import { vaciarAlAbrir, vaciarAlMandar } from '../hooks/papelera'
import type { CollectionConfig } from 'payload'

import { soloContenidos } from '../access/roles'
import { limitarConsultasPublicas } from '../hooks/limitar-consultas-publicas'
import { campoPermisosUso } from '../lib/permisos-uso'

// Música y audioguías de las curadurías.
export const Audios: CollectionConfig = {
  slug: 'audios',
  trash: true,
  labels: { singular: 'Audio', plural: 'Audios' },
  admin: {
    group: 'Contenido',
    useAsTitle: 'titulo',
    hideAPIURL: true,
    defaultColumns: ['titulo', 'filename', 'updatedAt'],
    components: {
      views: { list: { Component: '/components/admin/galeria/Papelera#AudiosConPapelera' } },
    },
  },
  access: {
    read: () => true,
    create: soloContenidos,
    update: soloContenidos,
    delete: soloContenidos,
  },
  hooks: {
    beforeOperation: [vaciarAlAbrir('audios'), limitarConsultasPublicas()],
    afterChange: [vaciarAlMandar('audios')],
  },
  upload: { mimeTypes: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav'] },
  fields: [
    { name: 'titulo', label: 'Título', type: 'text', required: true },
    {
      name: 'transcripcion',
      label: 'Transcripción',
      type: 'textarea',
      admin: {
        description:
          'Lo que se dice en el audio. Se muestra en el recorrido para quien no puede o no quiere escucharlo.',
      },
    },
    campoPermisosUso(),
  ],
}
