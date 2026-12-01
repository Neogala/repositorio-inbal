import {
  APIError,
  ValidationError,
  type CollectionConfig,
  type PayloadRequest,
  type TextFieldSingleValidation,
} from 'payload'

import { ASUNTO_RECUPERAR, correoRecuperar } from '../lib/correo-panel'

import {
  campoSoloSuperadmin,
  esSuperadmin,
  ROLES,
  soloSuperadmin,
  superadminOPropio,
  TODOS_LOS_ACERVOS,
  trabajaEnAcervo,
} from '../access/roles'
import { registrarPermisos } from '../hooks/bitacora-permisos'
import { esBot, MENSAJE_BOT } from '../lib/botid'
import { errorDeContrasena } from '../lib/contrasena'
import { slugsDeClave } from '../lib/claves-acervo'

// La cookie de sesión solo viaja por HTTPS cuando el sitio se sirve así; en local y
// en las pruebas contra el build (http://localhost) tiene que poder viajar sin él.
const SITIO = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

// Error 403 con un mensaje que sí llega a quien hace la petición. En el build de
// producción el nombre de la clase se minifica y queda vacío; sin nombre, Payload
// responde "An unknown error occurred." en vez del mensaje.
function errorPublico(mensaje: string): APIError {
  const error = new APIError(mensaje, 403, null, true)
  error.name = 'APIError'
  return error
}

// Si ya hizo algo, su nombre es parte del historial y la bitácora de las obras.
async function tieneRegistros(id: number | string, req: PayloadRequest) {
  const { payload } = req
  const quien = { equals: id }
  const [bitacora, obras, versiones] = await Promise.all([
    payload.count({
      collection: 'bitacora',
      where: { or: [{ usuario: quien }, { decidio: quien }] },
      req,
    }),
    payload.count({ collection: 'obras', where: { editadoPor: quien }, req }),
    payload.findVersions({
      collection: 'obras',
      where: { 'version.editadoPor': quien },
      limit: 1,
      depth: 0,
      req,
    }),
  ])
  return bitacora.totalDocs + obras.totalDocs + versiones.totalDocs > 0
}

// INBAL-325: una clave de un acervo de la colección Acervos (con su clave escrita o, si es
// uno de los 18 definitivos, la de su dirección web) o "todos" a propósito. La que ya
// tenía la persona se conserva aunque su acervo ya no esté, para poder editarla.
export const acervoDeUsuario: TextFieldSingleValidation = async (valor, { req, previousValue }) => {
  if (!valor || valor === TODOS_LOS_ACERVOS) return true
  if (req.payloadAPI === 'local' || valor === previousValue) return true
  const slugs = slugsDeClave(valor)
  const { totalDocs } = await req.payload.count({
    collection: 'acervos',
    where: {
      or: [
        { claveObras: { equals: valor } },
        ...(slugs.length
          ? [{ and: [{ slug: { in: slugs } }, { claveObras: { exists: false } }] }]
          : []),
      ],
    },
    overrideAccess: true,
    req,
  })
  return totalDocs > 0 || 'Ese acervo no existe en la colección Acervos.'
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  admin: {
    useAsTitle: 'nombre',
    defaultColumns: ['nombre', 'email', 'rol', 'updatedAt'],
    group: 'Administración',
    hideAPIURL: true,
    description: 'Personas con acceso al panel.',
    // Solo el superadministrador ve la sección de usuarios.
    hidden: ({ user }) => !esSuperadmin(user),
    components: {
      views: { list: { Component: '/components/admin/galeria/ListaUsuarios#ListaUsuarios' } },
    },
  },
  // Escrito a mano aunque varios valores coincidan con los de Payload: así no
  // cambian solos al actualizarlo y quedan a la vista para una revisión de seguridad.
  auth: {
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    tokenExpiration: 2 * 60 * 60,
    cookies: { secure: SITIO.startsWith('https://'), sameSite: 'Lax' },
    // INBAL-90: el correo para elegir otra contraseña, en español y con la liga del ambiente.
    forgotPassword: {
      expiration: 60 * 60 * 1000,
      generateEmailSubject: () => ASUNTO_RECUPERAR,
      generateEmailHTML: (args) =>
        correoRecuperar(
          SITIO,
          args?.token ?? '',
          (args?.user as { nombre?: string } | undefined)?.nombre,
        ),
    },
  },
  access: {
    read: superadminOPropio,
    update: superadminOPropio,
    create: soloSuperadmin,
    delete: soloSuperadmin,
    // Por omisión Payload deja desbloquear a cualquiera con sesión, editores incluidos.
    unlock: soloSuperadmin,
  },
  hooks: {
    beforeOperation: [
      // Vercel BotID: frena a los bots que prueban contraseñas desde muchas IP, que el
      // límite por IP del firewall y el bloqueo por cuenta no alcanzan (lib/botid.ts).
      async ({ operation, req }) => {
        if (
          (operation === 'login' || operation === 'forgotPassword') &&
          req.payloadAPI !== 'local' &&
          (await esBot())
        ) {
          throw errorPublico(MENSAJE_BOT)
        }
      },
      ({ operation, req }) => {
        // En producción nadie crea usuarios por la API sin sesión. Con la base vacía,
        // /api/users/first-register (la pantalla "crear primer usuario" del panel)
        // dejaría a cualquiera hacerse administrador; ahí el primero se crea con
        // npm run crear:admin, que usa la Local API y no pasa por aquí.
        if (
          operation === 'create' &&
          !req.user &&
          req.payloadAPI !== 'local' &&
          process.env.NODE_ENV === 'production'
        ) {
          throw errorPublico(
            'El primer administrador se crea desde el servidor con npm run crear:admin.',
          )
        }
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        // Borrarlo dejaría esos registros sin autor. Sin sesión pasa: limpieza de scripts.
        if (req.user && (await tieneRegistros(id, req))) {
          throw errorPublico(
            'Esta persona tiene cambios registrados en las obras. Desactiva su cuenta en lugar de eliminarla.',
          )
        }
      },
    ],
    // Corre al crear, al editar y al restablecer la contraseña.
    beforeValidate: [
      ({ data, req }) => {
        const mensaje = errorDeContrasena(data?.password)
        if (mensaje) {
          throw new ValidationError({
            collection: 'users',
            errors: [{ path: 'password', message: mensaje }],
            req,
          })
        }
        return data
      },
    ],
    beforeChange: [
      async ({ data, operation, originalDoc, req }) => {
        // El primer usuario del panel siempre es administrador.
        if (operation === 'create') {
          const { totalDocs } = await req.payload.count({
            collection: 'users',
            overrideAccess: true,
          })
          if (totalDocs === 0) {
            data.rol = 'admin'
            data.activo = true
          }
        }
        const esUnoMismo = Boolean(req.user) && String(req.user?.id) === String(originalDoc?.id)
        // Nadie cambia su propio rol: un administrador que se baja a editor podría
        // dejar el panel sin quien administre usuarios.
        if (operation === 'update' && esUnoMismo && data.rol && data.rol !== originalDoc?.rol) {
          throw new ValidationError({
            collection: 'users',
            errors: [{ path: 'rol', message: 'No puedes cambiar tu propio rol.' }],
            req,
          })
        }
        // El acervo solo aplica a editores y responsables; los demás ven todo por su rol.
        const rol = data.rol ?? originalDoc?.rol
        if (!trabajaEnAcervo({ id: 0, rol })) data.acervo = null
        if (operation === 'update' && data.activo === false && originalDoc?.activo !== false) {
          // Nadie se desactiva a sí mismo: dejaría el panel sin quien lo reactive.
          if (esUnoMismo) {
            throw new ValidationError({
              collection: 'users',
              errors: [{ path: 'activo', message: 'No puedes desactivar tu propia cuenta.' }],
              req,
            })
          }
          // Cierra sus sesiones abiertas: la cookie que ya tenga deja de servir.
          data.sessions = []
        }
        return data
      },
    ],
    // Cada alta y cada cambio de rol, acervo, validación de derechos o acceso queda en la bitácora.
    afterChange: [registrarPermisos],
    beforeLogin: [
      ({ user }) => {
        if (user?.activo === false) {
          throw errorPublico(
            'Esta cuenta está desactivada. Pide a un administrador que la reactive.',
          )
        }
        return user
      },
    ],
  },
  fields: [
    // El correo y la contraseña los agrega Payload.
    {
      name: 'nombre',
      label: 'Nombre',
      type: 'text',
      admin: { description: 'Como se muestra en el panel, por ejemplo: Vania Ramírez.' },
    },
    {
      name: 'rol',
      label: 'Rol',
      type: 'select',
      required: true,
      defaultValue: 'editor',
      saveToJWT: true,
      options: ROLES.map((r) => ({ value: r.valor, label: r.titulo })),
      access: { update: campoSoloSuperadmin, create: campoSoloSuperadmin },
      admin: {
        position: 'sidebar',
        description: ROLES.map((r) => `${r.titulo}: ${r.detalle}`).join(' '),
      },
    },
    {
      // Clave de acervo, la misma de Obras.museo. Un solo acervo por persona (decisión del
      // INBAL, 3 nov). Vacío = no ve ninguna obra; "*" = todos, solo si se elige a propósito.
      // Las opciones salen de la colección Acervos (src/lib/claves-acervo.ts, INBAL-325).
      name: 'acervo',
      label: 'Acervo',
      type: 'text',
      index: true,
      access: { update: campoSoloSuperadmin, create: campoSoloSuperadmin },
      validate: acervoDeUsuario,
      admin: { hidden: true },
    },
    {
      // Permiso aparte del rol: confirmar que una imagen se puede mostrar.
      name: 'validaDerechos',
      label: 'Valida derechos de imagen',
      type: 'checkbox',
      defaultValue: false,
      access: { update: campoSoloSuperadmin, create: campoSoloSuperadmin },
      admin: { hidden: true },
    },
    {
      // INBAL-327: permiso aparte del rol para exportar fichas a Excel; el superadministrador
      // siempre puede. Al crearse la casilla, la migración la activa para superadministradores
      // y administradores de contenidos (los que exportaban todo) y la deja apagada para
      // editores y responsables. Las cuentas nuevas empiezan sin ella.
      name: 'exportaExcel',
      label: 'Puede exportar a Excel',
      type: 'checkbox',
      defaultValue: false,
      access: { update: campoSoloSuperadmin, create: campoSoloSuperadmin },
      admin: { hidden: true },
    },
    {
      // Desactivar en lugar de borrar: el historial de las obras guarda quién las
      // editó, y borrar al usuario dejaría ese registro sin nombre.
      name: 'activo',
      label: 'Cuenta activa',
      type: 'checkbox',
      defaultValue: true,
      access: { update: campoSoloSuperadmin, create: campoSoloSuperadmin },
      admin: {
        position: 'sidebar',
        description:
          'Si la desactivas, la persona ya no puede entrar y se cierran sus sesiones. Su historial se conserva.',
      },
    },
  ],
}
