import type { Field, GlobalConfig } from 'payload'

import { campoSoloSuperadmin, soloContenidos } from '../access/roles'
import { revalidarGlobal } from '../hooks/revalidar'
import { MENU_INICIAL, PIE_INICIAL, TEXTOS_SITIO } from '../lib/textos-sitio'

type Clave = keyof typeof TEXTOS_SITIO

const texto = (name: Clave, label: string, width?: string): Field => ({
  name,
  label,
  type: 'text',
  defaultValue: TEXTOS_SITIO[name],
  admin: width ? { width } : undefined,
})

const parrafo = (name: Clave, label: string): Field => ({
  name,
  label,
  type: 'textarea',
  defaultValue: TEXTOS_SITIO[name],
})

// Columna de vista previa de cada pestaña; no guarda datos.
const vista = (nombre: string): Field => ({
  name: `vista${nombre}`,
  type: 'ui',
  admin: { components: { Field: `/components/admin/VistaTextos#Vista${nombre}` } },
})

// Par de ceja (texto pequeño de arriba) y título de un bloque del home.
const bloque = (ceja: Clave, titulo: Clave, nombre: string): Field => ({
  type: 'row',
  fields: [
    texto(ceja, `${nombre}: texto superior`, '50%'),
    texto(titulo, `${nombre}: título`, '50%'),
  ],
})

// Textos, menú y pie: lo que antes vivía en el código. El diseño y el orden de los
// bloques no se editan aquí.
export const Sitio: GlobalConfig = {
  slug: 'sitio',
  label: 'Textos del sitio',
  admin: {
    group: 'Contenido',
    hideAPIURL: true,
    description: 'Si dejas un campo vacío, el sitio usa el texto original.',
  },
  access: { read: () => true, update: soloContenidos },
  hooks: { afterChange: [revalidarGlobal] },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Portada',
          fields: [
            vista('Portada'),
            texto('portadaCeja', 'Texto sobre el título'),
            {
              type: 'row',
              fields: [
                texto('portadaLinea1', 'Título: primera parte', '33%'),
                texto('portadaLinea2', 'Título: en cursiva', '33%'),
                texto('portadaLinea3', 'Título: segunda línea', '34%'),
              ],
            },
            texto('portadaFraseTitulo', 'Cierre de la portada: título'),
            parrafo('portadaFraseTexto', 'Cierre de la portada: texto'),
          ],
        },
        {
          label: 'Bloques del inicio',
          fields: [
            vista('Bloques'),
            bloque('accesosCeja', 'accesosTitulo', 'Accesos'),
            texto('curaduriaCeja', 'Curaduría: texto superior'),
            bloque('destacadasCeja', 'destacadasTitulo', 'Destacadas'),
            texto('destacadasEnlace', 'Destacadas: enlace a la galería'),
            bloque('acervosCeja', 'acervosTitulo', 'Acervos'),
            bloque('recursosCeja', 'recursosTitulo', 'Recursos'),
          ],
        },
        {
          label: 'Entradas de sección',
          fields: [
            vista('Entradas'),
            texto('entradaObrasTitulo', 'Obras: título'),
            {
              ...parrafo('entradaObrasTexto', 'Obras: texto'),
              admin: { description: 'Después de este texto se agrega el enlace al índice de artistas.' },
            } as Field,
            texto('entradaAcervosTitulo', 'Acervos: título'),
            parrafo('entradaAcervosTexto', 'Acervos: texto'),
            texto('entradaCuraduriasTitulo', 'Curadurías: título'),
            parrafo('entradaCuraduriasTexto', 'Curadurías: texto'),
          ],
        },
        {
          // INBAL-282: lo que se lee en Investigación. El buscador y las herramientas no se
          // editan aquí; las cifras salen de las obras publicadas.
          label: 'Investigación',
          fields: [
            vista('Investigacion'),
            texto('investigacionTitulo', 'Encabezado: título'),
            parrafo('investigacionTexto', 'Encabezado: texto'),
            {
              name: 'investigacionImagen',
              label: 'Encabezado: imagen de fondo',
              type: 'upload',
              relationTo: 'media',
              admin: { description: 'Opcional. Sin imagen se usa el fondo verde del sitio.' },
            },
            texto('investigacionEstadoTitulo', 'Estado del repositorio: título'),
            parrafo('investigacionEstadoTexto', 'Estado del repositorio: texto'),
            parrafo('investigacionEstadoNota', 'Estado del repositorio: nota al pie'),
            texto('investigacionLicenciasTitulo', 'Licencias: título'),
            parrafo('investigacionLicenciasTexto', 'Licencias: texto'),
            {
              type: 'row',
              fields: [
                texto('investigacionLibreTitulo', 'Dominio público: título', '50%'),
                texto('investigacionReservadosTitulo', 'Derechos reservados: título', '50%'),
              ],
            },
            parrafo('investigacionLibreTexto', 'Dominio público: texto'),
            parrafo('investigacionReservadosTexto', 'Derechos reservados: texto'),
            parrafo('investigacionLicenciasNota', 'Licencias: nota al pie'),
            texto('investigacionRecursosTitulo', 'Documentos y enlaces: título'),
            parrafo('investigacionRecursosTexto', 'Documentos y enlaces: texto'),
            {
              name: 'investigacionEnlaces',
              label: 'Documentos y enlaces',
              type: 'array',
              labels: { singular: 'Enlace', plural: 'Enlaces' },
              admin: {
                description:
                  'Guías, normas o documentos de consulta. Sin enlaces, la sección no aparece en el sitio.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'etiqueta', label: 'Texto', type: 'text', required: true, admin: { width: '50%' } },
                    {
                      name: 'enlace',
                      label: 'Enlace',
                      type: 'text',
                      required: true,
                      admin: { width: '50%', placeholder: 'https://' },
                      validate: (v: string | null | undefined) =>
                        !v || /^(https?:\/\/|\/)/.test(v.trim()) || 'Empieza con https:// o con / para una página del sitio.',
                    },
                  ],
                },
                { name: 'descripcion', label: 'Descripción breve', type: 'text' },
              ],
            },
            texto('investigacionContactoTitulo', 'Contacto: título'),
            parrafo('investigacionContactoTexto', 'Contacto: texto'),
            parrafo('investigacionContactoPrivacidad', 'Contacto: aviso de privacidad'),
          ],
        },
        {
          label: 'Menú y pie',
          fields: [
            vista('MenuPie'),
            {
              name: 'menu',
              label: 'Menú principal',
              type: 'array',
              labels: { singular: 'Enlace', plural: 'Enlaces' },
              defaultValue: MENU_INICIAL,
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'etiqueta', label: 'Texto', type: 'text', required: true, admin: { width: '50%' } },
                    { name: 'enlace', label: 'Enlace', type: 'text', required: true, admin: { width: '50%', placeholder: '/obras' } },
                  ],
                },
              ],
            },
            parrafo('pieFrase', 'Pie: frase'),
            texto('pieLegal', 'Pie: leyenda institucional'),
            {
              name: 'pieColumnas',
              label: 'Pie: columnas de enlaces',
              type: 'array',
              labels: { singular: 'Columna', plural: 'Columnas' },
              defaultValue: PIE_INICIAL,
              fields: [
                { name: 'titulo', label: 'Título', type: 'text', required: true },
                {
                  name: 'enlaces',
                  label: 'Enlaces',
                  type: 'array',
                  labels: { singular: 'Enlace', plural: 'Enlaces' },
                  fields: [
                    {
                      type: 'row',
                      fields: [
                        { name: 'etiqueta', label: 'Texto', type: 'text', required: true, admin: { width: '50%' } },
                        {
                          name: 'enlace',
                          label: 'Enlace',
                          type: 'text',
                          admin: { width: '50%', description: 'Vacío: se muestra como "Próximamente".' },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          // INBAL-300: la localización es interna (bodega, sala o préstamo); se publica solo si
          // el INBAL lo decide. Lo cambia solo el superadministrador.
          label: 'Ficha de obra',
          fields: [
            {
              name: 'fichaLocalizacion',
              label: 'Mostrar la localización en la ficha',
              type: 'checkbox',
              defaultValue: false,
              access: { update: campoSoloSuperadmin },
              admin: {
                description:
                  'Apagado: la localización (bodega, sala o préstamo) sigue siendo un dato interno. Encendido: la ficha pública de cada obra publicada la muestra cuando la tiene.',
              },
            },
          ],
        },
      ],
    },
  ],
}
