import { APIError, ValidationError, type CollectionConfig, type Field, type Where } from 'payload'

import { soloSuperadmin } from '../access/roles'
import { revalidarAlGuardar } from '../hooks/revalidar'
import { CATALOGOS, type CatalogoSlug } from '../lib/catalogos'
import { endpointsCatalogo } from '../endpoints/catalogo-fichas'
import { contarFichas, renombrarEnObras } from '../lib/catalogos-obras'
import { motivoNoEliminar } from '../lib/catalogos-inactivos'
import { normalizar } from '../lib/normalizar'

// Catálogos que alimentan las fichas y los filtros de Obras (INBAL-284). Cada término tiene
// una clave estable (AUT-00001, TEC-00001…) que viene del INBAL; la obra guarda la relación
// y una copia del nombre, que es lo que leen el sitio, el buscador y los filtros. Corregir
// un nombre aquí actualiza esa copia en todas sus obras.

// Lista propia del panel (components/admin/galeria/ListaRegistros.tsx).
const VISTA: Record<CatalogoSlug, string> = {
  autores: 'ListaAutores',
  tecnicas: 'ListaTecnicas',
  disciplinas: 'ListaDisciplinas',
  periodos: 'ListaPeriodos',
}

function catalogo(slug: CatalogoSlug, extra: Field[] = []): CollectionConfig {
  const { singular, plural, prefijo, campoObra } = CATALOGOS[slug]

  return {
    slug,
    labels: { singular, plural },
    admin: {
      group: 'Catálogos',
      useAsTitle: 'nombre',
      hideAPIURL: true,
      defaultColumns: ['nombre', 'clave', 'activo'],
      listSearchableFields: ['nombre', 'clave', 'busqueda'],
      pagination: { defaultLimit: 50, limits: [50, 100] },
      components: {
        views: { list: { Component: `/components/admin/galeria/ListaRegistros#${VISTA[slug]}` } },
      },
    },
    access: {
      // El panel los lee para elegir términos; el sitio solo ve los nombres en las obras.
      read: ({ req: { user } }) => Boolean(user),
      create: soloSuperadmin,
      update: soloSuperadmin,
      delete: soloSuperadmin,
    },
    defaultSort: slug === 'periodos' ? 'orden' : 'nombre',
    hooks: {
      beforeChange: [
        async ({ data, req, originalDoc }) => {
          data.nombre = String(data.nombre ?? originalDoc?.nombre ?? '').trim()
          data.nombreNormal = normalizar(data.nombre)
          const variantes = (data.variantes ?? originalDoc?.variantes ?? []) as { texto?: string }[]
          data.busqueda = normalizar([data.nombre, ...variantes.map((v) => v.texto ?? '')].join(' '))
          // Duplicados: el mismo nombre sin acentos ni mayúsculas. La carga desde Excel (API
          // local) los deja pasar y los reporta, para sustituirlos aquí después.
          if (req.payloadAPI !== 'local') {
            const { docs } = await req.payload.find({
              collection: slug,
              where: {
                and: [{ nombreNormal: { equals: data.nombreNormal } }, { id: { not_equals: originalDoc?.id ?? 0 } }],
              },
              limit: 1,
              depth: 0,
              req,
            })
            if (docs.length) {
              throw new ValidationError({
                collection: slug,
                errors: [
                  {
                    path: 'nombre',
                    message: `Ya existe "${(docs[0] as { nombre: string }).nombre}". Usa ese término o sustitúyelo en sus fichas.`,
                  },
                ],
                req,
              })
            }
          }
          // INBAL-326: "Sustituir en las fichas vinculadas" es una acción aparte
          // (endpoints/catalogo-fichas.ts); guardar el término nunca mueve fichas.
          data.unificarCon = null
          return data
        },
      ],
      afterChange: [
        async ({ doc, previousDoc, req, operation }) => {
          if (operation !== 'update') return doc
          if (previousDoc?.nombre !== doc.nombre) {
            await renombrarEnObras(req.payload, campoObra, doc.id, doc.nombre)
          }
          return doc
        },
        revalidarAlGuardar,
      ],
      beforeDelete: [
        async ({ id, req }) => {
          const motivo = motivoNoEliminar(await contarFichas(req.payload, campoObra, Number(id)))
          if (motivo) throw new APIError(motivo, 409, undefined, true)
        },
      ],
    },
    endpoints: endpointsCatalogo(slug),
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'nombre', label: 'Nombre', type: 'text', required: true, admin: { width: '70%' } },
          {
            name: 'clave',
            label: 'Clave',
            type: 'text',
            required: true,
            unique: true,
            index: true,
            admin: { width: '30%', placeholder: `${prefijo}-0001`, description: 'Identificador del INBAL; no cambia.' },
          },
        ],
      },
      ...extra,
      {
        name: 'variantes',
        label: 'Variantes del nombre',
        type: 'array',
        labels: { singular: 'Variante', plural: 'Variantes' },
        admin: {
          description: 'Otras formas en que aparece escrito. Sirven para buscar y para reconocerlo al importar.',
          initCollapsed: true,
        },
        fields: [{ name: 'texto', label: 'Variante', type: 'text', required: true }],
      },
      {
        name: 'activo',
        label: 'Activo',
        type: 'checkbox',
        defaultValue: true,
        index: true,
        admin: {
          position: 'sidebar',
          description: 'Inactivo ya no se puede elegir en obras; las que lo tienen lo conservan.',
          components: { Field: '/components/admin/CampoActivoCatalogo#CampoActivoCatalogo' },
        },
      },
      {
        // Solo sirve para elegir el destino de "Sustituir en las fichas vinculadas"; nunca se
        // guarda (beforeChange lo vacía). La columna se conserva para no migrar.
        name: 'unificarCon',
        label: 'Sustituir en las fichas vinculadas',
        type: 'relationship',
        relationTo: slug,
        filterOptions: ({ id }): Where => ({ and: [{ activo: { equals: true } }, { id: { not_equals: id ?? 0 } }] }),
        admin: {
          position: 'sidebar',
          condition: (_, __, { operation }) => operation === 'update',
          description: 'Si este valor es incorrecto o está duplicado, elige el valor activo que lo sustituye.',
          components: { Field: '/components/admin/SustituirTermino#SustituirTermino' },
        },
      },
      { name: 'nombreNormal', type: 'text', index: true, admin: { hidden: true } },
      { name: 'busqueda', label: 'variantes', type: 'text', admin: { hidden: true } },
    ],
  }
}

export const Autores = catalogo('autores', [
  {
    name: 'vida',
    label: 'Datos biográficos',
    type: 'text',
    admin: { placeholder: '1907 – 1954', description: 'Opcional.' },
  },
])

export const Tecnicas = catalogo('tecnicas')

export const Disciplinas = catalogo('disciplinas')

export const Periodos = catalogo('periodos', [
  {
    type: 'row',
    fields: [
      {
        name: 'orden',
        label: 'Orden',
        type: 'number',
        index: true,
        admin: { width: '30%', description: 'Posición en el filtro del sitio.' },
      },
      { name: 'descripcion', label: 'Descripción', type: 'text', admin: { width: '70%' } },
    ],
  },
])

export const COLECCIONES_CATALOGO = [Autores, Tecnicas, Disciplinas, Periodos]
