import { randomUUID } from 'node:crypto'
import { conErroresSubida } from '../lib/responder-errores-subida'
import {
  APIError,
  createOperation,
  updateByIDOperation,
  addDataAndFileToRequest,
  parseParams,
  type Endpoint,
  type PayloadRequest,
  type CollectionBeforeValidateHook,
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
} from 'payload'
import { getSafeFileName } from 'payload/internal'
import { getSanitizedUploadFilename } from 'payload/shared'
import {
  almacenImagen,
  borrarDefinitivos,
  carpetaDefinitiva,
  claveTemporal,
  firmarTemporal,
} from '../lib/almacen-imagen'
import { claveDeArchivo } from '../lib/clave-obra'
import { sinDerechosDeImagen } from '../lib/derechos'
import { finalizarImagen, ErrorContenidoImagen } from '../lib/finalizar-imagen'
import {
  errorArchivoImagen,
  VENTANA_FINALIZAR_MINUTOS,
  LIMPIEZA_PENDIENTE_MINUTOS,
  RECUPERACION_SUBIDA_MINUTOS,
  VENTANA_REGISTRAR_HORAS,
} from '../lib/limites-imagen'

type Manifiesto = Awaited<ReturnType<typeof finalizarImagen>>
type Subida = {
  id: string
  usuario: number
  nombre: string
  tipo: string
  tamano: number
  estado: string
  manifiesto: Manifiesto
  media_id: number | null
}
const preparados = new WeakMap<PayloadRequest, Record<string, unknown>>()
export const metadatosPreparados: CollectionBeforeValidateHook = ({ data, req }) =>
  preparados.has(req) ? { ...data, ...preparados.get(req) } : data

export function autorizarSubida(req: Pick<PayloadRequest, 'user'>) {
  if (!req.user) throw new APIError('Entra de nuevo al panel para subir imágenes.', 401)
  if (!['admin', 'contenidos', 'responsable', 'editor'].includes(req.user.rol ?? ''))
    throw new APIError('No tienes permiso para subir imágenes.', 403)
}
const consulta = (req: PayloadRequest, sql: string, valores: unknown[] = []) =>
  req.payload.db.pool.query(sql, valores)
const uuid = (valor: unknown): string => {
  if (
    typeof valor !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(valor)
  )
    throw new APIError('No reconocimos esa subida. Elige la imagen de nuevo.', 400)
  return valor
}
async function suSubida(req: PayloadRequest, id: string): Promise<Subida> {
  autorizarSubida(req)
  const { rows } = await consulta(req, 'SELECT * FROM subidas_imagen WHERE id=$1 AND usuario=$2', [
    id,
    req.user!.id,
  ])
  if (!rows[0])
    throw new APIError(
      'No encontramos tu subida; puede que haya caducado. Elige la imagen de nuevo.',
      404,
    )
  return rows[0]
}

// Al iniciar una subida o mediante el endpoint de administrador. Sin cron ni cambios
// a Storage. Los objetos recreados con una firma vigente se recogen tras su caducidad.
export async function limpiarSubidas(req: PayloadRequest, soloProcesando = false) {
  const { rows } = await consulta(
    req,
    `UPDATE subidas_imagen SET estado='limpiando', actualizado=now()
    WHERE id IN (SELECT id FROM subidas_imagen WHERE
      ${
        soloProcesando
          ? `estado='procesando' AND actualizado < now()-interval '${RECUPERACION_SUBIDA_MINUTOS} minutes'`
          : `(estado IN ('fallida','procesando','registrando','limpiando','registrada','borrada') AND actualizado < now()-interval '${RECUPERACION_SUBIDA_MINUTOS} minutes')
           OR (estado='pendiente' AND creado < now()-interval '${LIMPIEZA_PENDIENTE_MINUTOS} minutes')
           OR (estado='lista' AND actualizado < now()-interval '${VENTANA_REGISTRAR_HORAS} hours')`
      }
      ORDER BY actualizado LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`,
  )
  for (const subida of rows as Subida[]) {
    try {
      // También protege un registro confirmado antes de una caída de la función.
      const existe = await req.payload.find({
        collection: 'media',
        where: {
          and: [{ _objectKey: { equals: subida.id } }, { prefix: { equals: 'inbal-finales' } }],
        },
        depth: 0,
        limit: 1,
        overrideAccess: true,
      })
      await almacenImagen.borrar(claveTemporal(subida.id, subida.nombre))
      if (!existe.docs.length) await borrarDefinitivos(subida.id)
      await consulta(
        req,
        "UPDATE subidas_imagen SET estado='cerrada', actualizado=now(), media_id=$2, manifiesto=NULL WHERE id=$1",
        [subida.id, existe.docs[0]?.id ?? null],
      )
    } catch (error) {
      // La fila queda en limpiando para reintentar; ya no ocupa el permiso global.
      // Un fallo de Storage no debe impedir que otra persona inicie una subida.
      req.payload.logger.error(
        { err: error, subida: subida.id },
        'No se pudo limpiar la subida de imagen.',
      )
    }
  }
}

// Una fila cerrada no se vuelve a recorrer periódicamente. Se reactiva solamente
// cuando su definitivo deja de pertenecer a Media, incluso mediante la API local.
async function revisarDefinitivo(
  req: PayloadRequest,
  doc: { prefix?: string | null; _objectKey?: string | null },
) {
  if (doc.prefix !== 'inbal-finales' || !doc._objectKey) return
  await consulta(req, "UPDATE subidas_imagen SET estado='borrada',actualizado=now() WHERE id=$1", [
    doc._objectKey,
  ])
}
export const revisarImagenReemplazada: CollectionAfterChangeHook = async ({
  req,
  doc,
  previousDoc,
}) => {
  if (
    previousDoc &&
    (previousDoc._objectKey !== doc._objectKey || previousDoc.prefix !== doc.prefix)
  )
    await revisarDefinitivo(req, previousDoc)
  return doc
}
export const revisarImagenBorrada: CollectionAfterDeleteHook = async ({ req, doc }) => {
  await revisarDefinitivo(req, doc)
  return doc
}

export const endpointsSubidaImagen: Endpoint[] = [
  {
    path: '/subida/iniciar',
    method: 'post',
    handler: conErroresSubida(async (req) => {
      autorizarSubida(req)
      if (!process.env.S3_BUCKET)
        throw new APIError(
          'La subida directa no está activa en este ambiente. Sube la imagen desde el formulario normal.',
          400,
        )
      const datos = await req.json!()
      const error = errorArchivoImagen({ name: datos.nombre, type: datos.tipo, size: datos.tamano })
      if (error) throw new APIError(error, 400)
      await limpiarSubidas(req)
      const nombre = await getSafeFileName({
        collectionSlug: 'media',
        desiredFilename: getSanitizedUploadFilename(datos.nombre),
        req,
      })
      const id = randomUUID()
      await consulta(
        req,
        'INSERT INTO subidas_imagen (id,usuario,nombre,tipo,tamano) VALUES ($1,$2,$3,$4,$5)',
        [id, req.user!.id, nombre, datos.tipo, datos.tamano],
      )
      const url = await firmarTemporal(id, nombre, datos.tipo, datos.tamano)
      return Response.json({ id, nombre, url, headers: { 'Content-Type': datos.tipo } })
    }),
  },
  {
    path: '/subida/finalizar',
    method: 'post',
    handler: conErroresSubida(async (req) => {
      autorizarSubida(req)
      const id = uuid((await req.json!()).id)
      const subida = await suSubida(req, id)
      if (subida.estado === 'lista') return Response.json({ id, nombre: subida.nombre })
      // El índice parcial impone un único procesamiento entre todas las instancias.
      const reclamar = () =>
        consulta(
          req,
          `UPDATE subidas_imagen SET estado='procesando',actualizado=now() WHERE id=$1 AND estado='pendiente' AND creado > now()-interval '${VENTANA_FINALIZAR_MINUTOS} minutes' RETURNING id`,
          [id],
        )
      let filas
      try {
        filas = await reclamar()
      } catch (error) {
        if ((error as { code?: string }).code !== '23505') throw error
        // Recuperar una caída también desde finalizar, sin exigir otro iniciar.
        // maxDuration es 300 s; seis minutos evita quitarle el permiso a una función viva.
        await limpiarSubidas(req, true)
        try {
          filas = await reclamar()
        } catch (reintento) {
          if ((reintento as { code?: string }).code === '23505')
            throw new APIError(
              'Hay otra imagen procesándose. Espera unos segundos y reintenta.',
              429,
            )
          throw reintento
        }
      }
      if (!filas.rowCount)
        throw new APIError(
          'La subida caducó o ya se está procesando. Vuelve a elegir el archivo.',
          409,
        )
      // pool.query ya devolvió el cliente; no hay transacción ni conexión retenida aquí.
      try {
        const manifiesto = await finalizarImagen({
          almacen: almacenImagen,
          temporal: claveTemporal(id, subida.nombre),
          destino: carpetaDefinitiva(id),
          nombre: subida.nombre,
          tipo: subida.tipo,
          tamano: subida.tamano,
          alFallarLimpieza: (error) =>
            req.payload.logger.error(
              { err: error, subida: id },
              'No se pudo borrar un archivo de la subida.',
            ),
        })
        await consulta(
          req,
          "UPDATE subidas_imagen SET manifiesto=$2,estado='lista',actualizado=now() WHERE id=$1",
          [id, JSON.stringify(manifiesto)],
        )
        return Response.json({ id, nombre: subida.nombre })
      } catch (error) {
        req.payload.logger.error({ err: error, subida: id }, 'Falló la finalización de imagen.')
        await consulta(
          req,
          "UPDATE subidas_imagen SET estado='fallida',actualizado=now() WHERE id=$1",
          [id],
        )
        throw new APIError(
          error instanceof ErrorContenidoImagen
            ? error.message
            : 'No se pudo acceder al almacenamiento temporalmente. Intenta subir la imagen de nuevo en unos minutos.',
          error instanceof ErrorContenidoImagen ? 400 : 503,
        )
      }
    }),
  },
  {
    path: '/subida/cancelar',
    method: 'post',
    handler: conErroresSubida(async (req) => {
      autorizarSubida(req)
      const id = uuid((await req.json!()).id)
      const subida = await suSubida(req, id)
      const cambio = await consulta(
        req,
        "UPDATE subidas_imagen SET estado='limpiando',actualizado=now() WHERE id=$1 AND estado IN ('pendiente','lista','fallida') RETURNING id",
        [id],
      )
      if (cambio.rowCount) {
        const registrada = await req.payload.find({
          collection: 'media',
          where: { and: [{ _objectKey: { equals: id } }, { prefix: { equals: 'inbal-finales' } }] },
          depth: 0,
          limit: 1,
        })
        if (registrada.docs[0]) {
          await consulta(
            req,
            "UPDATE subidas_imagen SET estado='registrada',media_id=$2,manifiesto=NULL,actualizado=now() WHERE id=$1",
            [id, registrada.docs[0].id],
          )
          return Response.json({ ok: true })
        }
        await almacenImagen.borrar(claveTemporal(id, subida.nombre))
        await borrarDefinitivos(id)
        // No borrar la fila: una firma vigente todavía puede recrear el temporal.
        await consulta(
          req,
          "UPDATE subidas_imagen SET estado='fallida',actualizado=now() WHERE id=$1",
          [id],
        )
      }
      return Response.json({ ok: true })
    }),
  },
  {
    path: '/subida/limpiar',
    method: 'post',
    handler: conErroresSubida(async (req) => {
      autorizarSubida(req)
      if (req.user!.rol !== 'admin')
        throw new APIError('Solo el superadministrador puede hacer esto.', 403)
      await limpiarSubidas(req)
      return Response.json({ ok: true })
    }),
  },
]

// Lo que el formulario de Media puede guardar por esta ruta: el texto alternativo y los
// permisos de uso (INBAL-256). Nunca url, filename ni datos del archivo, que activarían la
// importación remota de Payload. Los permisos siguen sujetos a su acceso por campo: un
// usuario que no valida derechos no los cambia aunque los mande.
function datosEditables(d: Record<string, unknown> | undefined) {
  const papelera = d?.deletedAt
  return {
    alt: d?.alt,
    ...(d?.permisos && typeof d.permisos === 'object' ? { permisos: d.permisos } : {}),
    // INBAL-249: el panel manda a la papelera (deletedAt con fecha) y restaura (null) por esta
    // misma ruta; sin esto el panel decía "listo" y la imagen no se movía. Payload exige el
    // permiso de borrar para mandar a la papelera.
    ...(papelera === null || typeof papelera === 'string' ? { deletedAt: papelera } : {}),
  }
}

// Intercepta únicamente el formulario de Media. Audios y el disco local conservan
// las rutas de Payload. La escritura final usa su transacción normal y sus hooks,
// pero recibe metadatos ya procesados: ningún archivo viaja dentro de la transacción.
async function guardarMedia(req: PayloadRequest, actualizar: boolean) {
  autorizarSubida(req)
  const form = req.headers.get('content-type')?.includes('multipart/form-data')
    ? await req.formData!()
    : null
  const archivo = form?.get('file')
  let referencia: { clientUploadContext?: { inbalSubida?: string } } | undefined
  if (typeof archivo === 'string') {
    try {
      referencia = JSON.parse(archivo)
    } catch {
      throw new APIError('No reconocimos esa subida. Elige la imagen de nuevo.', 400)
    }
  }
  if (!referencia?.clientUploadContext?.inbalSubida) {
    // Sin archivo: edición de texto alternativo. Con archivo binario en nube se
    // exige el flujo seguro; no se permite burlar el límite por otra ruta.
    if (archivo) {
      // Si el archivo ni siquiera es una imagen aceptada (un SVG, por ejemplo), se dice eso.
      const motivo = archivo instanceof File ? errorArchivoImagen(archivo) : null
      throw new APIError(motivo ?? 'Vuelve a elegir la imagen para iniciar una subida segura.', 400)
    }
    if (form) req.data = JSON.parse(String(form.get('_payload') ?? '{}'))
    else await addDataAndFileToRequest(req)
    // No permitir que una URL/nombre enviado como JSON active la importación remota
    // de Payload y salte la finalización segura.
    req.data = datosEditables(req.data)
    delete req.query.uploadEdits
    const collection = req.payload.collections.media
    const params = parseParams(req.query)
    const doc = actualizar
      ? await updateByIDOperation({
          collection,
          req,
          data: req.data!,
          id: String(req.routeParams!.id),
          ...params,
        })
      : await createOperation({ collection, req, data: req.data!, ...params })
    return Response.json({ doc, message: 'Guardado.' }, { status: actualizar ? 200 : 201 })
  }
  const id = uuid(referencia.clientUploadContext.inbalSubida)
  const subida = await suSubida(req, id)
  const guardada = await req.payload.find({
    collection: 'media',
    where: { and: [{ _objectKey: { equals: id } }, { prefix: { equals: 'inbal-finales' } }] },
    depth: 0,
    limit: 1,
    req,
    overrideAccess: false,
  })
  if (guardada.docs[0]) {
    if (actualizar && String(guardada.docs[0].id) !== String(req.routeParams!.id))
      throw new APIError('Ese archivo ya se guardó en otra imagen. Elige la imagen de nuevo.', 409)
    await consulta(
      req,
      "UPDATE subidas_imagen SET estado='registrada',media_id=$2,manifiesto=NULL,actualizado=now() WHERE id=$1",
      [id, guardada.docs[0].id],
    )
    return Response.json({ doc: guardada.docs[0], message: 'La imagen ya estaba guardada.' })
  }
  if (subida.estado === 'registrada' && subida.media_id && !actualizar) {
    const doc = await req.payload.findByID({
      collection: 'media',
      id: subida.media_id,
      req,
      overrideAccess: false,
    })
    return Response.json({ doc, message: 'La imagen ya estaba guardada.' }, { status: 200 })
  }
  const reclamo = await consulta(
    req,
    `UPDATE subidas_imagen SET estado='registrando',actualizado=now() WHERE id=$1 AND estado='lista' AND actualizado>now()-interval '${VENTANA_REGISTRAR_HORAS} hours' RETURNING id`,
    [id],
  )
  if (!reclamo.rowCount)
    throw new APIError(
      'La subida caducó o ya se está guardando. Espera un momento y revisa si quedó; si no, elige la imagen de nuevo.',
      409,
    )
  let guardado = false
  try {
    const { sha256: _hash, ...metadatos } = subida.manifiesto
    // MAM_10494.jpg o, sin No. SIGROPAM, MAM_PE-00125.jpg / PE-00125.jpg (INBAL-330).
    const clave = claveDeArchivo(subida.nombre)
    const ocultas =
      actualizar && clave
        ? await req.payload.find({
            collection: 'obras',
            depth: 0,
            limit: 1,
            req,
            where: {
              and: [
                { clavePublica: { equals: clave } },
                {
                  or: [{ publicada: { not_equals: true } }, sinDerechosDeImagen],
                },
              ],
            },
          })
        : null
    preparados.set(req, {
      ...metadatos,
      prefix: 'inbal-finales',
      _objectKey: id,
      ...(!actualizar || ocultas?.docs.length ? { privada: true } : {}),
    })
    const enviados = JSON.parse(String(form!.get('_payload') ?? '{}'))
    req.data = datosEditables(enviados)
    req.file = undefined
    // Los tamaños de este original ya están calculados. No descargar la imagen
    // anterior por los valores de foco que el formulario incluye automáticamente.
    delete req.query.uploadEdits
    const original = req.payload.collections.media
    const collection = {
      ...original,
      config: {
        ...original.config,
        upload: { ...original.config.upload, filesRequiredOnCreate: false },
      },
    }
    const params = parseParams(req.query)
    const doc = actualizar
      ? await updateByIDOperation({
          collection,
          req,
          data: req.data!,
          id: String(req.routeParams!.id),
          ...params,
        })
      : await createOperation({ collection, req, data: req.data!, ...params })
    guardado = true
    await consulta(
      req,
      "UPDATE subidas_imagen SET estado='registrada',media_id=$2,manifiesto=NULL,actualizado=now() WHERE id=$1",
      [id, doc.id],
    )
    return Response.json({ doc, message: 'Imagen guardada.' }, { status: actualizar ? 200 : 201 })
  } catch (error) {
    if (!guardado)
      await consulta(
        req,
        "UPDATE subidas_imagen SET estado='lista',actualizado=now() WHERE id=$1",
        [id],
      )
    throw error
  } finally {
    preparados.delete(req)
  }
}

export const endpointsGuardarMedia: Endpoint[] = [
  { path: '/', method: 'post', handler: conErroresSubida((req) => guardarMedia(req, false)) },
  { path: '/:id', method: 'patch', handler: conErroresSubida((req) => guardarMedia(req, true)) },
]
