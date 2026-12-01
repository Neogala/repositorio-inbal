import { subidasImagen } from './lib/esquema-subidas-imagen'
import { importaciones, importacionesFilas } from './lib/esquema-importaciones'
import { index } from '@payloadcms/db-postgres/drizzle/pg-core'
import { es } from '@payloadcms/translations/languages/es'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { resendAdapter } from '@payloadcms/email-resend'
import { s3Storage } from '@payloadcms/storage-s3'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { destinoEnlace } from './lib/ambiente'
import { configuracionCorreo } from './lib/correo-panel'
import { mezclarTextos, textosEnOracion } from './lib/textos-panel'
import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Obras } from './collections/Obras'
import { Acervos } from './collections/Acervos'
import { Bitacora } from './collections/Bitacora'
import { Consultas } from './collections/Consultas'
import { Paginas } from './collections/Paginas'
import { Audios } from './collections/Audios'
import { Documentos } from './collections/Documentos'
import { Curadurias } from './collections/Curadurias'
import { COLECCIONES_CATALOGO } from './collections/Catalogos'
import { Inicio } from './globals/Inicio'
import { Sitio } from './globals/Sitio'
import { conAvisoSlack, globalConAvisoSlack } from './hooks/avisar-slack'
import { conteos, sugerencias } from './endpoints/obras-panel'
import { revalidar } from './endpoints/revalidar'
import { endpointsExportarObras } from './endpoints/exportar-obras'
import { endpointsImportarObras } from './endpoints/importar-obras'
import { postgresConFluid } from './lib/postgres'
import { respuestaDeError } from './lib/mensajes-error'

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Falta la variable de entorno ${name} (ver .env.example)`)
  return value
}

// Origen del sitio: el panel solo acepta la cookie de sesión desde aquí (CSRF).
const SITIO = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

// En la nube (Vercel) no hay disco permanente: imágenes y audios van a Supabase
// Storage, que habla el protocolo de S3. Sin S3_BUCKET se guardan en disco, como en
// local. Los archivos siguen pasando por /api/<colección>/file, así que las reglas
// de acceso (imágenes privadas) se aplican igual. alwaysInsertFields deja la columna
// del adaptador en el esquema aunque esté apagado: local, CI y nube comparten las
// mismas migraciones.
const enNube = Boolean(process.env.S3_BUCKET)

// INBAL-90: correo del panel (recuperar contraseña) por Resend, con la clave y el remitente
// del formulario de contacto. Sin ellos Payload solo lo escribe en la consola.
const correo = configuracionCorreo(process.env)
const almacenamiento = s3Storage({
  enabled: enNube,
  alwaysInsertFields: true,
  collections: { media: true, audios: true, documentos: true },
  bucket: process.env.S3_BUCKET ?? '',
  config: enNube
    ? {
        endpoint: requiredEnv('S3_ENDPOINT'),
        region: requiredEnv('S3_REGION'),
        forcePathStyle: true,
        credentials: {
          accessKeyId: requiredEnv('S3_ACCESS_KEY_ID'),
          secretAccessKey: requiredEnv('S3_SECRET_ACCESS_KEY'),
        },
      }
    : {},
})

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    dependencies: {
      subidaImagenDirecta: {
        type: 'component',
        path: '/components/admin/SubidaImagenDirecta#SubidaImagenDirecta',
      },
    },
    dateFormat: "d 'de' MMM yyyy, HH:mm",
    // Sin Gravatar: le mandaría un hash del correo de cada persona del panel.
    avatar: 'default',
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    // Mismo aspecto que el sitio: tema claro, logo e inicio propios (estilos en app/(payload)/custom.scss).
    theme: 'light',
    meta: {
      titleSuffix: ' · Colección digital INBAL',
      icons: [{ rel: 'icon', type: 'image/png', url: '/img/admin/favicon.png' }],
    },
    components: {
      // Los avisos de error del panel salen en español aunque no vengan de Payload
      // (archivo demasiado grande para Vercel, sin conexión).
      providers: [
        '/components/admin/MensajesPanel#MensajesPanel',
        // Ojo para ver la contraseña en el inicio de sesión y en la cuenta.
        '/components/admin/VerContrasena#VerContrasena',
        ...(enNube ? ['/components/admin/SubidaImagenDirecta#SubidaImagenDirecta'] : []),
      ],
      Nav: '/components/admin/Menu#Menu',
      graphics: {
        Logo: '/components/admin/Logo#Logo',
        Icon: '/components/admin/Icono#Icono',
      },
      // INBAL-320: franja con el ambiente (pruebas o público) y el sitio que alimenta.
      header: ['/components/admin/AvisoAmbiente#AvisoAmbiente'],
      beforeDashboard: ['/components/admin/Bienvenida#Bienvenida'],
      // Carga de obras por Excel (INBAL-294); se entra desde Obras.
      views: {
        importarObras: {
          Component: '/components/admin/importar/VistaImportar#VistaImportar',
          path: '/importar-obras',
        },
      },
      beforeLogin: [
        '/components/admin/AvisoAmbiente#AvisoAmbienteLogin',
        '/components/admin/LimpiarCopias#LimpiarCopias',
      ],
    },
  },
  i18n: {
    supportedLanguages: { es },
    fallbackLanguage: 'es',
    // La portada del panel se llama "Inicio", como en el menú (Payload dice "Panel de Control").
    // Todos los textos de Payload con mayúscula solo al inicio (lib/textos-panel.ts);
    // encima, los propios.
    translations: {
      es: mezclarTextos(textosEnOracion(es.translations as never), {
        general: {
          // "Buscar por Nombre, Clave o variantes": la conjunción va en minúscula.
          or: 'o',
          dashboard: 'Inicio',
          backToDashboard: 'Volver al inicio',
          editDashboard: 'Editar el inicio',
          // En "Tu cuenta": "Configuración de Payload" no le dice nada a un editor.
          payloadSettings: 'Preferencias',
          // Columnas de sí/no en las listas (Activo en catálogos): "verdadero" sonaba a código.
          true: 'Sí',
          false: 'No',
          // Lista vacía: el texto genérico de Payload ("O bien ninguno existe…") sonaba a traducción.
          noResultsFound: 'Sin resultados',
          noResultsDescription: 'Todavía no hay registros aquí o ninguno coincide con la búsqueda.',
          // INBAL-249: la pestaña de la papelera decía "Basura", igual que vaciarla.
          trash: 'Papelera',
          emptyTrashLabel: 'Vaciar la papelera de {{label}}',
          aboutToPermanentlyDeleteTrash:
            'Está a punto de eliminar permanentemente <0>{{count}}</0> <1>{{label}}</1> de la papelera. ¿Desea continuar?',
          // Decía "1 Obras": la etiqueta siempre llega en plural.
          permanentlyDeletedCountSuccessfully:
            'Se eliminaron permanentemente de {{label}}: {{count}}.',
        },
        // "Selecciona un archivo o Pegar URL / o arrastra y suelta aquí tu archivo"
        upload: {
          dragAndDrop: 'arrastra y suelta aquí tu archivo',
        },
        // Una cuenta bloqueada por intentos fallidos responde igual que una contraseña
        // equivocada (mismo 401 y mismo texto): así el inicio de sesión no confirma
        // qué correos existen. Un administrador la desbloquea desde Usuarios.
        error: {
          userLocked: 'El correo o la contraseña son incorrectos.',
          // Los demás avisos de Payload, en palabras de quien usa el panel.
          unknown: 'Algo falló y no se pudo completar. Inténtalo de nuevo en unos minutos.',
          unspecific: 'Algo falló y no se pudo completar. Inténtalo de nuevo.',
          // También es el título de la página "sin permiso" para quien sí tiene sesión
          // (p. ej. un editor que abre directo el alta de Acervos, INBAL-323).
          unauthorized: 'No tienes acceso a esto. Si tu sesión terminó, entra de nuevo al panel.',
          unauthorizedAdmin: 'Tu usuario no tiene acceso al panel. Pídeselo a un administrador.',
          notAllowedToPerformAction: 'No tienes permiso para hacer esto.',
          notAllowedToAccessPage:
            'Tu rol no permite ver esta página ni hacer esta acción. Si la necesitas, pídesela a un superadministrador.',
          notFound: 'No encontramos lo que buscas. Puede que se haya borrado.',
          documentNotFound:
            'No encontramos este registro. Puede que se haya borrado o que no tengas acceso a él.',
          loadingDocument: 'No se pudo abrir este registro. Recarga la página.',
          correctInvalidFields: 'Revisa los campos marcados en rojo.',
          followingFieldsInvalid_one: 'Revisa este campo:',
          followingFieldsInvalid_other: 'Revisa estos campos:',
          problemUploadingFile: 'No se pudo subir el archivo. Inténtalo de nuevo.',
          noFilesUploaded: 'Elige un archivo para subir.',
          deletingFile: 'No se pudo borrar el archivo. Inténtalo de nuevo.',
          invalidFileType: 'Ese tipo de archivo no se acepta aquí.',
          invalidFileTypeValue: 'Ese tipo de archivo no se acepta aquí: {{value}}',
          missingRequiredData: 'Falta información para completar esto.',
          tokenInvalidOrExpired: 'El enlace ya caducó o no es válido. Pide uno nuevo.',
          verificationTokenInvalid: 'El enlace ya caducó o no es válido. Pide uno nuevo.',
          valueMustBeUnique: 'Ya existe otro registro con este valor.',
          userEmailAlreadyRegistered: 'Ya hay un usuario con ese correo.',
          logoutFailed: 'No se pudo cerrar la sesión. Inténtalo de nuevo.',
          autosaving: 'No se pudo guardar automáticamente. Guarda a mano antes de salir.',
          unableToCopy: 'No se pudo copiar.',
          noUser: 'No hay una sesión abierta.',
        },
        // INBAL-320: el botón de vista previa dice a qué sitio lleva (el del mismo ambiente).
        version: {
          preview: `Vista previa en ${destinoEnlace()}`,
        },
      }),
    },
  },
  // Cada cambio hecho por una persona se avisa en Slack (hooks/avisar-slack.ts).
  // Bitácora sin aviso: cada cambio de obra ya avisa por su cuenta.
  collections: [
    ...[Obras, Media, Documentos, Acervos, Curadurias, Audios, Users].map(conAvisoSlack),
    Bitacora,
    Consultas,
    Paginas,
    ...COLECCIONES_CATALOGO,
  ],
  globals: [Inicio, Sitio].map(globalConAvisoSlack),
  endpoints: [
    revalidar,
    sugerencias,
    conteos,
    ...endpointsImportarObras,
    ...endpointsExportarObras,
  ],
  // Ningún error del API sale en inglés: Payload arma algunos sin traducir (tipo de
  // archivo, "Something went wrong.") y en producción minifica su nombre.
  hooks: {
    afterError: [
      ({ result, error, collection }) => ({
        // Mismo formato { errors } que arma Payload, con los mensajes ya traducidos.
        response: respuestaDeError(error, result as never, collection?.slug) as never,
      }),
    ],
  },
  // Tope de profundidad de relaciones para toda la API: frena consultas que piden
  // depth=10 para inflar la respuesta. La página más profunda (curadurías: recorrido
  // -> obra -> imagen) usa 2.
  maxDepth: 2,
  // El sitio y el panel solo usan REST y la Local API.
  graphQL: { disable: true },
  editor: lexicalEditor(),
  secret: requiredEnv('PAYLOAD_SECRET'),
  csrf: [SITIO],
  cors: [SITIO],
  // Tope por archivo: alcanza para originales en alta resolución y frena abusos.
  upload: { limits: { fileSize: 100 * 1024 * 1024 } },
  email: correo
    ? resendAdapter({
        apiKey: correo.apiKey,
        defaultFromAddress: correo.remitente.direccion,
        defaultFromName: correo.remitente.nombre,
      })
    : undefined,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresConFluid({
    // En Vercel cada función abre su propio pool y el pooler de Supabase admite 200
    // clientes en total: un home con decenas de imágenes lo llenaba. Pocas conexiones
    // por función y que las ociosas se cierren pronto. Pero no menos de 3: al guardar,
    // Payload retiene una en la transacción y pide otras; con 2 el guardado se quedaba
    // esperando hasta que Vercel cortaba la función a los 300 s.
    pool: {
      connectionString: requiredEnv('DATABASE_URL'),
      connectionTimeoutMillis: 10_000,
      ...(process.env.VERCEL ? { max: 5, idleTimeoutMillis: 5_000 } : {}),
    },
    // Las migraciones se aplican explícitamente con npm run migrate, antes del
    // despliegue. El build verifica el historial; las peticiones nunca migran.
    // Con PAYLOAD_DB_PUSH=false el esquema solo cambia por migraciones también fuera de
    // producción (CI, pruebas contra un build). Si una base ya migrada recibe el push de
    // desarrollo, payload migrate se detiene a preguntar y el proceso se cuelga.
    push: process.env.PAYLOAD_DB_PUSH !== 'false',
    // Búsqueda por texto parcial (ILIKE '%palabra%'): sin trigramas, Postgres recorre
    // toda la tabla en cada búsqueda. Se declaran aquí para que el push de desarrollo
    // y las migraciones los conozcan.
    extensions: ['pg_trgm'],
    afterSchemaInit: [
      ({ schema }) => ({
        ...schema,
        tables: {
          ...schema.tables,
          subidas_imagen: subidasImagen,
          importaciones,
          importaciones_filas: importacionesFilas,
        },
      }),
      ({ schema, extendTable }) => {
        extendTable({
          table: schema.tables.obras,
          extraConfig: (t) => ({
            // Columna con .op() y no una expresión sql``: con expresión, el push de
            // desarrollo no la reconoce y recrea los índices en cada arranque.
            busquedaTrgm: index('obras_busqueda_trgm_idx').using(
              'gin',
              t.busqueda.op('gin_trgm_ops'),
            ),
            autorTrgm: index('obras_autor_trgm_idx').using('gin', t.autor.op('gin_trgm_ops')),
            tecnicaTrgm: index('obras_tecnica_trgm_idx').using('gin', t.tecnica.op('gin_trgm_ops')),
          }),
        })
        return schema
      },
    ],
  }),
  sharp,
  plugins: [almacenamiento],
})
