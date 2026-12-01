import { publicarImagenesContenido } from '../hooks/publicar-imagenes-contenido'
import type { CollectionConfig } from 'payload'

import { soloContenidos } from '../access/roles'
import { claveDelAcervo } from '../hooks/clave-acervo'
import { limitarConsultasPublicas } from '../hooks/limitar-consultas-publicas'
import { rutaContenido } from '../lib/ambiente'
import { revalidarAlBorrar, revalidarAlGuardar } from '../hooks/revalidar'

// Colores de acento de las tarjetas de acervo (los del prototipo).
export const COLORES_ACERVO = [
  { value: '155,34,71', label: 'Guinda' },
  { value: '39,64,96', label: 'Añil' },
  { value: '30,91,79', label: 'Verde' },
  { value: '165,127,44', label: 'Ocre' },
  { value: '176,83,47', label: 'Terracota' },
  { value: '217,192,122', label: 'Arena' },
  { value: '138,131,119', label: 'Piedra' },
  { value: '38,32,31', label: 'Tinta' },
  { value: '30,92,59', label: 'Verde bosque' },
  { value: '141,194,183', label: 'Agua' },
  { value: '219,211,182', label: 'Arena clara' },
]

export const Acervos: CollectionConfig = {
  slug: 'acervos',
  labels: { singular: 'Acervo', plural: 'Acervos' },
  admin: {
    group: 'Contenido',
    useAsTitle: 'nombre',
    hideAPIURL: true,
    defaultColumns: ['nombre', 'zona', 'orden'],
    // Ruta relativa: abre el sitio del mismo ambiente que el panel (INBAL-320).
    preview: (doc) => rutaContenido('acervos', doc?.slug),
    components: {
      views: { list: { Component: '/components/admin/galeria/GaleriaContenido#GaleriaAcervos' } },
    },
  },
  access: {
    read: ({ req: { user } }) => (user ? true : { publicada: { equals: true } }),
    create: soloContenidos,
    update: soloContenidos,
    delete: soloContenidos,
  },
  defaultSort: 'orden',
  hooks: {
    beforeOperation: [limitarConsultasPublicas()],
    beforeChange: [claveDelAcervo],
    afterChange: [publicarImagenesContenido, revalidarAlGuardar],
    afterDelete: [revalidarAlBorrar],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Museo',
          fields: [
            { name: 'nombre', label: 'Nombre', type: 'text', required: true },
            {
              type: 'row',
              fields: [
                {
                  name: 'siglas',
                  label: 'Siglas',
                  type: 'text',
                  required: true,
                  admin: { width: '30%' },
                },
                {
                  name: 'zona',
                  label: 'Zona',
                  type: 'text',
                  admin: { width: '70%', placeholder: 'Centro Histórico, CDMX' },
                },
              ],
            },
            { name: 'semblanza', label: 'Semblanza', type: 'textarea', required: true },
            { name: 'direccion', label: 'Dirección', type: 'text' },
            {
              type: 'row',
              fields: [
                {
                  name: 'horario',
                  label: 'Horario',
                  type: 'text',
                  admin: { width: '50%', placeholder: 'Mar–Dom · 10:00–18:00' },
                },
                {
                  name: 'sitioWeb',
                  label: 'Sitio web',
                  type: 'text',
                  admin: { width: '50%', placeholder: 'https://' },
                },
              ],
            },
            {
              // INBAL-309: a dónde llegan las consultas de Investigación. No es público.
              name: 'correoContacto',
              label: 'Correo para consultas de investigación',
              type: 'text',
              access: { read: ({ req: { user } }) => Boolean(user) },
              validate: (v: unknown) =>
                !v ||
                String(v)
                  .split(',')
                  .every((c) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c.trim())) ||
                'Escribe uno o varios correos separados por comas, como curaduria@inba.gob.mx.',
              admin: {
                placeholder: 'curaduria@inba.gob.mx',
                description:
                  'Aquí llegan las consultas del formulario de Investigación para este acervo. Varios correos, separados por comas. No se muestra en el sitio.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'totalObras',
                  label: 'Obras del acervo',
                  type: 'number',
                  admin: { width: '33%' },
                },
                {
                  name: 'digitalizadas',
                  label: 'Digitalizadas',
                  type: 'number',
                  admin: { width: '33%' },
                },
                { name: 'fundacion', label: 'Fundación', type: 'number', admin: { width: '34%' } },
              ],
            },
            {
              name: 'imagen',
              label: 'Fotografía del recinto',
              type: 'upload',
              relationTo: 'media',
            },
          ],
        },
        {
          // INBAL-311: los tres bloques de la página del acervo, cada uno con su destino.
          label: 'Bloques curatoriales',
          fields: [
            {
              name: 'avisoBloques',
              type: 'ui',
              admin: {
                components: { Field: '/components/admin/AvisoBloquesAcervo#AvisoBloquesAcervo' },
              },
            },
            {
              name: 'curaduria',
              type: 'group',
              label: 'Curaduría del museo',
              admin: {
                description:
                  'Banda con el recorrido curatorial del museo. El botón abre la curaduría elegida; si no está publicada, dice "Recorrido en preparación".',
              },
              fields: [
                {
                  name: 'visible',
                  label: 'Mostrar en el sitio',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'recorrido',
                  label: 'Curaduría que abre el botón',
                  type: 'relationship',
                  relationTo: 'curadurias',
                  admin: { description: 'Escribe para buscar por título.' },
                },
                { name: 'titulo', label: 'Título', type: 'text' },
                { name: 'intro', label: 'Texto breve', type: 'textarea' },
                {
                  type: 'row',
                  fields: [
                    { name: 'autoria', label: 'Autoría', type: 'text', admin: { width: '60%' } },
                    {
                      name: 'numObras',
                      label: 'Número de obras',
                      type: 'number',
                      admin: { width: '40%' },
                    },
                  ],
                },
                { name: 'imagen', label: 'Imagen', type: 'upload', relationTo: 'media' },
                // Imágenes de los otros dos bloques antes de INBAL-311: quedan como respaldo
                // mientras no se elija una imagen o una obra propia en cada bloque.
                {
                  name: 'extras',
                  type: 'upload',
                  relationTo: 'media',
                  hasMany: true,
                  maxRows: 2,
                  admin: { hidden: true },
                },
              ],
            },
            {
              name: 'obraMes',
              type: 'group',
              label: 'Obra comentada del mes',
              admin: {
                description:
                  'Una obra con su comentario curatorial. En el sitio se ve la obra con su imagen y el comentario completo, con liga a su ficha.',
              },
              fields: [
                {
                  name: 'visible',
                  label: 'Mostrar en el sitio',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'titulo',
                  label: 'Título del bloque',
                  type: 'text',
                  defaultValue: 'Obra comentada del mes',
                },
                {
                  name: 'obra',
                  label: 'Obra',
                  type: 'relationship',
                  relationTo: 'obras',
                  // El sitio consulta la obra aparte, como pública: aquí basta el id.
                  maxDepth: 0,
                  admin: { description: 'Escribe el título o el No. SIGROPAM para buscarla.' },
                },
                { name: 'comentario', label: 'Comentario curatorial', type: 'textarea' },
                {
                  name: 'imagen',
                  label: 'Imagen del bloque',
                  type: 'upload',
                  relationTo: 'media',
                  admin: {
                    description: 'Opcional. Si la dejas vacía se usa la imagen de la obra.',
                  },
                },
              ],
            },
            {
              name: 'fundacional',
              type: 'group',
              label: 'Colección fundacional',
              admin: {
                description:
                  'Introducción y una selección de obras, en el orden en que las acomodes. En el sitio se ve solo esta selección, no toda la colección.',
              },
              fields: [
                {
                  name: 'visible',
                  label: 'Mostrar en el sitio',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'titulo',
                  label: 'Título del bloque',
                  type: 'text',
                  defaultValue: 'Colección fundacional',
                },
                { name: 'intro', label: 'Introducción', type: 'textarea' },
                {
                  name: 'obras',
                  label: 'Obras',
                  type: 'relationship',
                  relationTo: 'obras',
                  hasMany: true,
                  maxDepth: 0,
                  admin: {
                    isSortable: true,
                    description:
                      'Escribe el título o el No. SIGROPAM para agregar. Arrastra para cambiar el orden.',
                  },
                },
                {
                  name: 'imagen',
                  label: 'Imagen del bloque',
                  type: 'upload',
                  relationTo: 'media',
                  admin: {
                    description: 'Opcional. Si la dejas vacía se usa la imagen de la primera obra.',
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    // ---------- Lateral ----------
    {
      name: 'slug',
      label: 'Dirección web',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { position: 'sidebar', description: 'Parte de la URL: /acervos/<slug>.' },
    },
    {
      name: 'claveObras',
      label: 'Clave del acervo',
      type: 'text',
      unique: true,
      hooks: {
        beforeValidate: [({ value }) => (value as string | null)?.trim().toUpperCase() || null],
      },
      validate: (valor: string | null | undefined) =>
        !valor || /^[A-Z0-9]+$/.test(valor) || 'Usa solo letras y números, por ejemplo MUNAL.',
      admin: {
        position: 'sidebar',
        description:
          'Clave corta, por ejemplo MUNAL. Une al acervo con sus obras y con las personas que trabajan en él. Si la dejas vacía al crearlo se forma con las siglas. No se puede cambiar si ya la usan obras o usuarios.',
      },
    },
    {
      name: 'color',
      label: 'Color de acento',
      type: 'select',
      options: COLORES_ACERVO,
      defaultValue: '30,91,79',
      admin: { position: 'sidebar' },
    },
    {
      name: 'publicada',
      label: 'Publicado en el sitio',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        position: 'sidebar',
        description: 'Desmárcalo para ocultar el acervo sin borrarlo.',
      },
    },
    {
      name: 'orden',
      label: 'Orden',
      type: 'number',
      defaultValue: 100,
      admin: { position: 'sidebar' },
    },
  ],
}
