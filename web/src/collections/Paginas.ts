import type { CollectionConfig } from 'payload'

import { soloContenidos } from '../access/roles'
import { limitarConsultasPublicas } from '../hooks/limitar-consultas-publicas'
import { revalidarAlBorrar, revalidarAlGuardar } from '../hooks/revalidar'
import { DIRECCIONES_RESERVADAS } from '../lib/paginas-pie'

// INBAL-37: páginas de texto del sitio (aviso de privacidad, aviso legal, accesibilidad, acerca
// del proyecto). Cada una vive en /<dirección> con el diseño del sitio y se edita aquí; mientras
// no esté publicada, el público no la ve y su liga del pie dice "Próximamente".
export { DIRECCIONES_RESERVADAS }

export const Paginas: CollectionConfig = {
  slug: 'paginas',
  labels: { singular: 'Página', plural: 'Páginas' },
  admin: {
    useAsTitle: 'titulo',
    group: 'Contenido',
    defaultColumns: ['titulo', 'slug', 'publicada', 'updatedAt'],
    description:
      'Páginas de texto del sitio: aviso de privacidad, aviso legal, accesibilidad. Se ven en /<dirección> y en el pie.',
    hideAPIURL: true,
    components: {
      views: { list: { Component: '/components/admin/galeria/ListaRegistros#ListaPaginas' } },
    },
  },
  defaultSort: 'titulo',
  access: {
    read: ({ req: { user } }) => (user ? true : { publicada: { equals: true } }),
    create: soloContenidos,
    update: soloContenidos,
    delete: soloContenidos,
  },
  hooks: {
    beforeOperation: [limitarConsultasPublicas()],
    afterChange: [revalidarAlGuardar],
    afterDelete: [revalidarAlBorrar],
  },
  fields: [
    { name: 'titulo', label: 'Título', type: 'text', required: true },
    {
      name: 'resumen',
      label: 'Resumen',
      type: 'textarea',
      admin: { description: 'Una o dos líneas bajo el título; también la usan los buscadores.' },
    },
    { name: 'contenido', label: 'Contenido', type: 'richText' },
    {
      name: 'slug',
      label: 'Dirección web',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      validate: (v: unknown) => {
        const d = String(v ?? '')
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d))
          return 'Usa minúsculas, números y guiones, por ejemplo aviso-de-privacidad.'
        if (DIRECCIONES_RESERVADAS.includes(d))
          return `/${d} ya es una sección del sitio; elige otra dirección.`
        return true
      },
      admin: { position: 'sidebar', description: 'La página se ve en /<dirección>.' },
    },
    {
      name: 'publicada',
      label: 'Publicada en el sitio',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar' },
    },
  ],
}
