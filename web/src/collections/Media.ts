import { vaciarAlAbrir, vaciarAlMandar } from '../hooks/papelera'
import type { CollectionConfig } from 'payload'

import {
  endpointsSubidaImagen,
  endpointsGuardarMedia,
  metadatosPreparados,
  revisarImagenReemplazada,
  revisarImagenBorrada,
} from '../endpoints/subida-imagen'
import { LIMITE_IMAGEN_MB, MAX_PIXELES_IMAGEN, TAMANOS_IMAGEN } from '../lib/limites-imagen'

import { soloContenidos } from '../access/roles'
import { campoPermisosUso } from '../lib/permisos-uso'
import { alcanceMedia } from '../hooks/alcance-media'
import { limitarConsultasPublicas } from '../hooks/limitar-consultas-publicas'
import {
  archivoPrivadoSinCache,
  privadaAlSubir,
  revocarCopiasAlVolversePrivada,
} from '../hooks/privacidad-media'
import { revalidarAlBorrar, revalidarAlGuardar } from '../hooks/revalidar'
import { vistaPreviaAlSubir } from '../hooks/vista-previa'
import { usosMedia } from '../endpoints/usos-media'

export const Media: CollectionConfig = {
  slug: 'media',
  trash: true,
  labels: { singular: 'Imagen', plural: 'Imágenes' },
  admin: {
    group: 'Colección',
    description: `Imágenes de las obras y del sitio. Hasta ${LIMITE_IMAGEN_MB} MB por archivo y ${MAX_PIXELES_IMAGEN / 1_000_000} megapíxeles. Una sola página. Formatos: JPG, PNG, WebP o TIFF; no se acepta SVG.`,
    defaultColumns: ['filename', 'alt', 'updatedAt'],
    pagination: { defaultLimit: 25 },
    hideAPIURL: true,
    components: {
      views: { list: { Component: '/components/admin/galeria/Papelera#ImagenesConPapelera' } },
    },
  },
  access: {
    // El público no ve las imágenes privadas (de obras ocultas o sin derechos validados);
    // la regla también aplica al archivo en /api/media/file.
    read: ({ req: { user } }) => (user ? true : { privada: { not_equals: true } }),
    // Borrar es del administrador de contenidos: puede dejar obras o páginas sin imagen.
    delete: soloContenidos,
  },
  // Un cambio de texto alternativo o de archivo se ve en todo el sitio.
  hooks: {
    beforeOperation: [vaciarAlAbrir('media'), limitarConsultasPublicas()],
    beforeValidate: [metadatosPreparados],
    beforeChange: [alcanceMedia, privadaAlSubir, vistaPreviaAlSubir, metadatosPreparados],
    afterChange: [
      revalidarAlGuardar,
      revocarCopiasAlVolversePrivada,
      revisarImagenReemplazada,
      vaciarAlMandar('media'),
    ],
    afterDelete: [revalidarAlBorrar, revisarImagenBorrada],
  },
  endpoints: [
    usosMedia,
    ...(process.env.S3_BUCKET ? [...endpointsSubidaImagen, ...endpointsGuardarMedia] : []),
  ],
  fields: [
    // Solo para el sitio: se genera al subir la imagen.
    { name: 'vistaPrevia', type: 'text', admin: { hidden: true } },
    {
      // Solo interfaz (no es columna): dónde aparece la imagen.
      name: 'usos',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/UsosArchivo#UsosArchivo' },
      },
    },
    {
      name: 'alt',
      label: 'Texto alternativo',
      type: 'text',
      admin: { description: 'Describe la imagen para lectores de pantalla y buscadores.' },
      required: true,
    },
    campoPermisosUso(),
    {
      name: 'privada',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      // Lo calcula el hook de Obras (hooks/privacidad-media.ts); nadie lo edita a mano.
      admin: { hidden: true },
      access: { create: () => false, update: () => false },
    },
  ],
  upload: {
    // Los bytes de una subida directa se procesan antes de registrar el documento.
    // Evitar que el editor de recorte vuelva a procesarlos dentro de la transacción.
    // En disco se conserva el editor nativo.
    crop: !process.env.S3_BUCKET,
    focalPoint: !process.env.S3_BUCKET,
    // Miniaturas para la grilla, tamaño mediano para la ficha y uno grande para el zoom
    // (así el zoom no le pide al servidor redimensionar el original completo).
    imageSizes: [...TAMANOS_IMAGEN],
    // Lista cerrada: image/* incluiría SVG, que puede llevar código.
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/tiff'],
    // Miniatura en las listas del panel.
    adminThumbnail: 'miniatura',
    // El archivo de una imagen privada sale con Cache-Control: private, no-store.
    handlers: [archivoPrivadoSinCache],
  },
}
