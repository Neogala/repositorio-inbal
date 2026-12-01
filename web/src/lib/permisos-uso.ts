import type { Field } from 'payload'

import { validaDerechos } from '../access/roles'

// Permisos de uso de cada archivo (INBAL-256): quién lo autorizó, cómo puede usarse y con
// qué restricciones. Lo editan quienes validan derechos (superadministrador o la casilla
// "Valida derechos" del usuario); el resto del panel lo consulta. El público no lo ve:
// es información interna del acervo.
export const USOS_PERMITIDOS = [
  { value: 'por-confirmar', label: 'Por confirmar' },
  { value: 'dominio-publico', label: 'Dominio público' },
  { value: 'autorizado', label: 'Uso autorizado por el INBAL' },
  { value: 'consulta', label: 'Solo consulta en línea' },
  { value: 'restringido', label: 'Restringido: no publicar' },
] as const

const soloPanel = ({ req: { user } }: { req: { user?: unknown } }) => Boolean(user)
const quienValida = ({ req: { user } }: { req: { user?: unknown } }) => validaDerechos(user)

export function campoPermisosUso(): Field {
  return {
    name: 'permisos',
    label: 'Permisos de uso',
    type: 'group',
    access: { read: soloPanel, create: quienValida, update: quienValida },
    admin: {
      description:
        'Quién autorizó este archivo y cómo puede usarse. Solo lo cambian quienes validan derechos.',
    },
    fields: [
      {
        name: 'uso',
        label: 'Uso permitido',
        type: 'select',
        defaultValue: 'por-confirmar',
        options: [...USOS_PERMITIDOS],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'autorizadoPor',
            label: 'Autorizado por',
            type: 'text',
            admin: { width: '50%', placeholder: 'Persona o área que lo autorizó' },
          },
          {
            name: 'fechaAutorizacion',
            label: 'Fecha de autorización',
            type: 'date',
            admin: {
              width: '25%',
              date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMM yyyy' },
            },
          },
          {
            name: 'vigencia',
            label: 'Vigente hasta',
            type: 'date',
            admin: {
              width: '25%',
              date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMM yyyy' },
              description: 'Vacío si no vence.',
            },
          },
        ],
      },
      {
        name: 'restricciones',
        label: 'Restricciones y condiciones',
        type: 'textarea',
        admin: {
          placeholder: 'Por ejemplo: dar crédito al fotógrafo; no usar en medios impresos.',
        },
      },
    ],
  }
}
