import type { CollectionConfig, FieldAccess } from 'payload'

import { soloContenidos, soloSuperadmin } from '../access/roles'
import { enviarConsulta } from '../endpoints/contacto'

// INBAL-309: consultas del formulario de contacto con curadurías (Investigación). Las crea
// solo el endpoint público /api/consultas/enviar; en el panel se leen y se marca su estado.
// Guardan los datos tal como llegaron (no se editan) y el resultado del envío del correo.

const soloLectura: FieldAccess = () => false

export const Consultas: CollectionConfig = {
  slug: 'consultas',
  labels: { singular: 'Consulta', plural: 'Consultas' },
  admin: {
    useAsTitle: 'nombre',
    group: 'Administración',
    defaultColumns: ['createdAt', 'nombre', 'acervoNombre', 'estado'],
    description:
      'Consultas del formulario de contacto de Investigación. Cada una llega al correo del acervo si está configurado en Acervos.',
    hideAPIURL: true,
    pagination: { defaultLimit: 50, limits: [50, 100] },
    components: {
      views: { list: { Component: '/components/admin/galeria/ListaRegistros#ListaConsultas' } },
    },
  },
  defaultSort: '-createdAt',
  access: {
    read: soloContenidos,
    create: () => false,
    update: soloContenidos,
    delete: soloSuperadmin,
  },
  endpoints: [enviarConsulta],
  fields: [
    {
      name: 'estado',
      label: 'Estado',
      type: 'select',
      required: true,
      defaultValue: 'nueva',
      index: true,
      options: [
        { label: 'Nueva', value: 'nueva' },
        { label: 'Enviada al acervo', value: 'enviada' },
        { label: 'Sin correo del acervo', value: 'sin-envio' },
        { label: 'El correo falló', value: 'fallo' },
        { label: 'Atendida', value: 'atendida' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'notas',
      label: 'Notas internas',
      type: 'textarea',
      admin: { position: 'sidebar', description: 'Solo se ven en el panel.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'nombre',
          label: 'Nombre',
          type: 'text',
          required: true,
          access: { update: soloLectura },
          admin: { width: '50%' },
        },
        {
          name: 'correo',
          label: 'Correo',
          type: 'email',
          required: true,
          access: { update: soloLectura },
          admin: { width: '50%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'acervoNombre',
          label: 'Acervo',
          type: 'text',
          access: { update: soloLectura },
          admin: { width: '50%' },
        },
        {
          name: 'obra',
          label: 'Obra o No. SIGROPAM',
          type: 'text',
          access: { update: soloLectura },
          admin: { width: '50%' },
        },
      ],
    },
    {
      name: 'mensaje',
      label: 'Mensaje',
      type: 'textarea',
      required: true,
      access: { update: soloLectura },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'destino',
          label: 'Enviada a',
          type: 'text',
          access: { update: soloLectura },
          admin: { width: '50%', readOnly: true },
        },
        {
          name: 'errorEnvio',
          label: 'Error del envío',
          type: 'text',
          access: { update: soloLectura },
          admin: { width: '50%', readOnly: true },
        },
      ],
    },
    // Slug del acervo elegido (para filtrar) y huella de la conexión (para limitar envíos).
    {
      name: 'acervo',
      type: 'text',
      index: true,
      access: { update: soloLectura },
      admin: { hidden: true },
    },
    {
      name: 'huella',
      type: 'text',
      index: true,
      access: { read: soloLectura, update: soloLectura },
      admin: { hidden: true },
    },
  ],
}
