import type { CollectionConfig } from 'payload'

import { soloSuperadmin } from '../access/roles'

// Registro permanente de lo que pasa con las obras: quién, cuándo, qué y qué se decidió. A
// diferencia del historial, no tiene tope por obra. También registra los cambios de permisos
// de las cuentas. Solo la escribe el servidor (hooks/bitacora-obras.ts y
// hooks/bitacora-permisos.ts); guarda los nombres como texto para que sigan aquí aunque el
// usuario o la obra se borren después.
export const Bitacora: CollectionConfig = {
  slug: 'bitacora',
  labels: { singular: 'Registro', plural: 'Bitácora' },
  admin: {
    useAsTitle: 'obraTitulo',
    group: 'Administración',
    defaultColumns: [
      'createdAt',
      'usuarioNombre',
      'accion',
      'obraTitulo',
      'cuenta',
      'estado',
      'resumen',
      'decidioNombre',
    ],
    description:
      'Quién hizo cada cambio en las obras, qué se decidió y quién cambió los permisos de cada cuenta. No se puede editar.',
    hideAPIURL: true,
    pagination: { defaultLimit: 50, limits: [50, 100] },
    components: {
      views: { list: { Component: '/components/admin/galeria/ListaRegistros#ListaBitacora' } },
    },
  },
  defaultSort: '-createdAt',
  access: {
    read: soloSuperadmin,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'accion',
      label: 'Acción',
      type: 'select',
      required: true,
      index: true,
      options: [
        { value: 'creo', label: 'Creó' },
        { value: 'edito', label: 'Editó' },
        { value: 'publico', label: 'Publicó' },
        { value: 'oculto', label: 'Ocultó' },
        { value: 'borro', label: 'Borró' },
        { value: 'papelera', label: 'Envió a la papelera' },
        { value: 'restauro', label: 'Restauró' },
        { value: 'envio', label: 'Envió a revisión' },
        { value: 'permisos', label: 'Cambió permisos' },
        { value: 'importo', label: 'Cargó Excel' },
        { value: 'exportar', label: 'Exportó a Excel' },
      ],
    },
    {
      name: 'estado',
      label: 'Estado',
      type: 'select',
      index: true,
      options: [
        { value: 'pendiente', label: 'Pendiente' },
        { value: 'aprobada', label: 'Aprobada' },
        { value: 'rechazada', label: 'Devuelta con observaciones' },
        { value: 'retirada', label: 'Retirada por el editor' },
      ],
    },
    { name: 'obra', label: 'Obra', type: 'relationship', relationTo: 'obras', index: true },
    { name: 'obraTitulo', label: 'Obra', type: 'text' },
    // En obras sin No. SIGROPAM guarda su No. de Pago en Especie (INBAL-330).
    { name: 'sigropam', label: 'No. SIGROPAM o de Pago en Especie', type: 'text' },
    // En los cambios de permisos: la cuenta a la que se le cambiaron.
    { name: 'cuenta', label: 'Cuenta', type: 'text' },
    { name: 'usuario', label: 'Usuario', type: 'relationship', relationTo: 'users' },
    { name: 'usuarioNombre', label: 'Usuario', type: 'text' },
    { name: 'resumen', label: 'Qué cambió', type: 'textarea' },
    { name: 'cambios', label: 'Detalle', type: 'json' },
    { name: 'motivo', label: 'Observaciones', type: 'text' },
    { name: 'decidio', label: 'Decidió', type: 'relationship', relationTo: 'users' },
    { name: 'decidioNombre', label: 'Decidió', type: 'text' },
    { name: 'decidioEn', label: 'Fecha de la decisión', type: 'date' },
  ],
}
