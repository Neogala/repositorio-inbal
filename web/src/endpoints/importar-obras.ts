// Carga de obras por Excel desde el panel (INBAL-294).
//
// El navegador lee el archivo y manda sus filas en lotes: así el límite de 4.5 MB por petición
// de Vercel no limita el tamaño del archivo y ninguna función procesa decenas de miles de filas
// de una vez. Cada lote se valida y se guarda en importaciones_filas con lo que haría (nueva,
// actualizar con sus cambios, sin cambios, omitida o error). Nada toca las obras hasta que la
// persona confirma; entonces se aplican lotes cortos, cada obra en su propia transacción, con
// los permisos de quien carga. Si la carga se corta, se retoma donde quedó.
import { randomUUID } from 'node:crypto'
import {
  APIError,
  ValidationError,
  createLocalReq,
  type Endpoint,
  type PayloadRequest,
} from 'payload'

import { cargaObras, editaAcervo, esSuperadmin, trabajaEnAcervo } from '../access/roles'
import { revalidarSitio } from '../hooks/revalidar'
import { SLUGS_CATALOGO } from '../lib/catalogos'
import { esPagoEspecie } from '../lib/clave-obra'
import { mensajePagoOcupado } from '../lib/pago-especie'
import {
  clasificar,
  columnaDeClave,
  compararObra,
  indiceCatalogo,
  nombreDeClave,
  prepararFila,
  type Cambio,
  type Catalogos,
  type DatosObra,
  type Problema,
} from '../lib/importar/carga-obras'
import {
  encabezadoDe,
  filaComoObjeto,
  LOTE_APLICAR,
  LOTE_VALIDAR,
  mapearEncabezados,
  MAX_FILAS_CARGA,
  ubicarProblemas,
  type Mapeo,
} from '../lib/importar/plantilla-obras'
import { conErroresSubida as conErrores } from '../lib/responder-errores-subida'

// Una fila 'procesando' más vieja que esto quedó de una función que se cortó (maxDuration 300 s).
const RECUPERAR_MINUTOS = 6
const MAX_CELDA = 5000
const DIAS_REPORTE = 30

type Importacion = {
  id: string
  usuario: number
  usuario_nombre: string | null
  archivo: string
  hash: string | null
  total: number
  columnas: { indices: Mapeo['indices']; ignoradas: string[]; hoja?: string | null } | null
  estado: 'validando' | 'lista' | 'aplicando' | 'terminada' | 'cancelada'
  resultado: Record<string, number> | null
  creado: string
  actualizado: string
  terminado: string | null
}

const consulta = <T = Record<string, unknown>>(
  req: PayloadRequest,
  sql: string,
  valores: unknown[] = [],
) => req.payload.db.pool.query(sql, valores).then((r) => r.rows as T[])

export function autorizarCarga(req: Pick<PayloadRequest, 'user'>) {
  if (!req.user)
    throw new APIError('Entra de nuevo al panel para cargar obras.', 401, undefined, true)
  if (!cargaObras(req.user))
    throw new APIError('No tienes permiso para cargar obras.', 403, undefined, true)
}

const error = (mensaje: string, status = 400) => new APIError(mensaje, status, undefined, true)

const idRuta = (req: PayloadRequest) => {
  const id = String(req.routeParams?.id ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
    throw error('Referencia de carga inválida.')
  return id
}

// Quien la empezó la sigue; el superadministrador puede consultar las de todos.
async function laImportacion(req: PayloadRequest, soloLeer = false): Promise<Importacion> {
  autorizarCarga(req)
  const [imp] = await consulta<Importacion>(req, 'SELECT * FROM importaciones WHERE id=$1', [
    idRuta(req),
  ])
  if (!imp || (imp.usuario !== req.user!.id && !(soloLeer && esSuperadmin(req.user))))
    throw error('No se encontró la carga.', 404)
  return imp
}

const cuerpo = async (req: PayloadRequest) => {
  try {
    return ((await req.json?.()) ?? {}) as Record<string, unknown>
  } catch {
    throw error('La petición no trae datos válidos.')
  }
}

// Catálogos completos en memoria (nombre y variantes); unos miles de términos. Una consulta
// tras otra: el pool de cada función es chico y se comparte con el resto de la petición.
async function leerCatalogos(req: PayloadRequest): Promise<Catalogos> {
  const catalogos = {} as Catalogos
  for (const slug of SLUGS_CATALOGO) {
    const filas = await consulta<{
      id: number
      nombre: string
      activo: boolean | null
      variante: string | null
    }>(
      req,
      `SELECT t.id, t.nombre, t.activo, v.texto AS variante FROM "${slug}" t
       LEFT JOIN "${slug}_variantes" v ON v._parent_id = t.id ORDER BY t.id`,
    )
    catalogos[slug] = indiceCatalogo(filas)
  }
  return catalogos
}

// La llave de cada fila es la clave pública de la obra (INBAL-330): su No. SIGROPAM o, en una
// obra de Pago en Especie sin él, su No. de Pago en Especie. Así se reconoce al volver a cargar.

// Claves que ya existen fuera de lo que este usuario ve (otro acervo). Solo se dice que
// existen, sin leer su ficha: la llave es única y la carga no puede crearlas ni tocarlas.
async function ajenasPorClave(req: PayloadRequest, claves: string[]) {
  if (!claves.length) return new Set<string>()
  const { docs } = await req.payload.find({
    collection: 'obras',
    where: { clavePublica: { in: claves } },
    select: { clavePublica: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  return new Set(docs.map((d) => String(d.clavePublica)))
}

// Claves de obras en la papelera (INBAL-249): la llave sigue ocupada; hay que
// restaurarlas o borrarlas para siempre antes de volver a cargarlas.
async function enPapeleraPorClave(req: PayloadRequest, claves: string[]) {
  if (!claves.length) return new Set<string>()
  const { docs } = await req.payload.find({
    collection: 'obras',
    where: { and: [{ clavePublica: { in: claves } }, { deletedAt: { exists: true } }] },
    select: { clavePublica: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    trash: true,
    req,
  })
  return new Set(docs.map((d) => String(d.clavePublica)))
}

type DuenioPago = { clave: string; sigropam: string | null; titulo: string | null }

// INBAL-330: No. de Pago en Especie que ya tiene otra obra (de cualquier acervo, también en la
// papelera), con la clave de esa obra. Es único: la carga no puede repetirlo.
async function pagosEspecieOcupados(req: PayloadRequest, valores: string[]) {
  if (!valores.length) return new Map<string, DuenioPago>()
  const { docs } = await req.payload.find({
    collection: 'obras',
    where: { pagoEspecie: { in: valores } },
    select: { sigropam: true, pagoEspecie: true, clavePublica: true, titulo: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    trash: true,
    req,
  })
  return new Map(
    docs.map((d) => [
      String(d.pagoEspecie),
      {
        clave: String(d.clavePublica ?? d.sigropam ?? ''),
        sigropam: d.sigropam ?? null,
        titulo: d.titulo ?? null,
      },
    ]),
  )
}

// Cómo corregir una fila cuyo No. de Pago en Especie ya es de otra obra.
function ayudaPagoOcupado(fila: { sigropam: boolean }, duenio: DuenioPago) {
  if (!fila.sigropam && duenio.sigropam)
    return `Esa obra tiene No. SIGROPAM ${duenio.sigropam}: escríbelo en esta fila para actualizarla, o corrige el No. de Pago en Especie.`
  if (fila.sigropam && !duenio.sigropam)
    return 'Esa obra no tiene No. SIGROPAM y se identifica por este número. Para asignarle su No. SIGROPAM, hazlo en su ficha; si no es la misma obra, corrige el número.'
  return 'Revisa el número: cada No. de Pago en Especie corresponde a una sola obra.'
}

const errorPagoEspecie = (mensaje: string, valor: string, ayuda: string): Problema => ({
  columna: encabezadoDe('pagoEspecie'),
  campo: 'pagoEspecie',
  mensaje,
  valor,
  ayuda,
})

async function obrasPorClave(req: PayloadRequest, claves: string[]) {
  if (!claves.length) return new Map<string, Record<string, unknown>>()
  const { docs } = await req.payload.find({
    collection: 'obras',
    where: { clavePublica: { in: claves } },
    depth: 0,
    pagination: false,
    overrideAccess: false,
    req,
  })
  return new Map(
    docs.map((d) => [String(d.clavePublica), d as unknown as Record<string, unknown>]),
  )
}

async function conteos(req: PayloadRequest, id: string) {
  const filas = await consulta<{
    accion: string
    resultado: string | null
    avisos: number
    n: number
  }>(
    req,
    `SELECT accion, resultado, count(*) FILTER (WHERE jsonb_array_length(coalesce(avisos,'[]'::jsonb)) > 0)::int AS avisos,
       count(*)::int AS n FROM importaciones_filas WHERE importacion=$1 GROUP BY 1, 2`,
    [id],
  )
  const porAccion: Record<string, number> = {
    nueva: 0,
    actualizar: 0,
    'sin-cambios': 0,
    omitida: 0,
    error: 0,
  }
  const porResultado: Record<string, number> = {}
  let avisos = 0
  let pendientes = 0
  for (const f of filas) {
    porAccion[f.accion] = (porAccion[f.accion] ?? 0) + f.n
    avisos += f.avisos
    if (['nueva', 'actualizar'].includes(f.accion)) {
      if (f.resultado == null || f.resultado === 'procesando') pendientes += f.n
      else porResultado[f.resultado] = (porResultado[f.resultado] ?? 0) + f.n
    }
  }
  return { porAccion, porResultado, avisos, pendientes }
}

const publica = (imp: Importacion) => ({
  id: imp.id,
  archivo: imp.archivo,
  usuario: imp.usuario_nombre,
  total: imp.total,
  estado: imp.estado,
  ignoradas: imp.columnas?.ignoradas ?? [],
  hoja: imp.columnas?.hoja ?? null,
  resultado: imp.resultado,
  creado: imp.creado,
  terminado: imp.terminado,
})

// Cargas abandonadas antes de confirmar y reportes viejos. Consultas cortas, al iniciar otra.
async function limpiar(req: PayloadRequest) {
  await consulta(
    req,
    `UPDATE importaciones SET estado='cancelada', actualizado=now()
     WHERE estado IN ('validando','lista') AND actualizado < now() - interval '24 hours'`,
  )
  await consulta(
    req,
    `DELETE FROM importaciones_filas WHERE importacion IN (SELECT id FROM importaciones
     WHERE estado='cancelada' OR (estado='terminada' AND terminado < now() - interval '${DIAS_REPORTE} days'))`,
  )
}

function mensajeDeError(e: unknown, req: PayloadRequest, contexto: Record<string, unknown>) {
  if (e instanceof ValidationError) {
    const errores = (e.data?.errors ?? []) as { message?: string }[]
    return (
      errores
        .map((x) => x.message)
        .filter(Boolean)
        .join(' ') || e.message
    )
  }
  if (e instanceof APIError && e.isPublic) return e.message
  if (
    (e as { code?: string }).code === '23505' ||
    /unique|duplicate/i.test(String((e as Error).message))
  )
    return /pago_especie|clave_publica/.test(
      String((e as { constraint?: string }).constraint ?? (e as Error).message),
    )
      ? 'El No. de Pago en Especie ya está registrado en otra obra.'
      : 'Ya existe una obra con ese No. SIGROPAM.'
  req.payload.logger.error(
    { err: e, ...contexto },
    'Error al aplicar una fila de la carga de obras.',
  )
  return 'No se pudo guardar esta obra. Intenta de nuevo más tarde.'
}

// Aplica una fila confirmada. Vuelve a leer la obra: si cambió después de la vista previa no la
// pisa. Las escrituras van con el usuario y sus permisos; cada una en su propia transacción.
async function aplicarFila(
  req: PayloadRequest,
  f: {
    fila: number
    sigropam: string
    accion: string
    escribir: { datos: DatosObra; base?: DatosObra }
    intentos: number
  },
): Promise<{ resultado: string; mensaje?: string; obra?: number }> {
  const leerReq = await createLocalReq(
    { user: req.user!, context: { importacion: true } },
    req.payload,
  )
  // En importaciones_filas, la columna sigropam guarda la clave de la fila (INBAL-330).
  const actual = (await obrasPorClave(leerReq, [f.sigropam])).get(f.sigropam) ?? null
  const { datos, base = {} } = f.escribir
  const nuevoReq = async (data: DatosObra) => {
    const r = await createLocalReq({ user: req.user!, context: { importacion: true } }, req.payload)
    // Lo enviado: la revisión de obras separa solo estos campos en la propuesta del editor.
    r.data = data
    return r
  }
  try {
    if (f.accion === 'nueva') {
      if (actual) {
        const {
          sigropam: _s,
          sinSigropam: _ss,
          publicada: _p,
          origen: _o,
          derechos: _d,
          original: _or,
          ...ficha
        } = datos
        void [_s, _ss, _p, _o, _d, _or]
        // Una caída después de crearla y antes de anotarlo: ya está como se pidió.
        if (f.intentos > 1 && !compararObra(ficha, actual).cambios.length)
          return { resultado: 'creada', obra: actual.id as number }
        return {
          resultado: 'fallida',
          mensaje:
            'Alguien creó esta obra después de la vista previa. Vuelve a cargar el archivo para ver sus cambios.',
          obra: actual.id as number,
        }
      }
      const obra = await req.payload.create({
        collection: 'obras',
        data: datos as never,
        depth: 0,
        overrideAccess: false,
        req: await nuevoReq(datos),
      })
      return { resultado: 'creada', obra: obra.id }
    }

    if (!actual) return { resultado: 'fallida', mensaje: 'La obra ya no existe.' }
    const cambiados = Object.keys(base).filter(
      (c) =>
        compararObra({ [c]: base[c] }, actual).cambios.length > 0 &&
        compararObra({ [c]: datos[c] }, actual).cambios.length > 0,
    )
    if (cambiados.length) {
      return {
        resultado: 'fallida',
        mensaje:
          'La obra cambió después de la vista previa. Vuelve a cargar el archivo para ver sus cambios.',
        obra: actual.id as number,
      }
    }
    const { escribir } = compararObra(datos, actual)
    if (!Object.keys(escribir).length)
      return {
        resultado: f.intentos > 1 ? 'actualizada' : 'sin-cambios',
        obra: actual.id as number,
      }
    const obra = await req.payload.update({
      collection: 'obras',
      id: actual.id as number,
      data: escribir as never,
      depth: 0,
      overrideAccess: false,
      req: await nuevoReq(escribir),
    })
    return {
      resultado:
        // En una obra publicada lo de su acervo queda como propuesta (beforeChange de Obras).
        trabajaEnAcervo(req.user) &&
        actual.publicada &&
        (obra as { revision?: string | null }).revision === 'enviada'
          ? 'por-aprobar'
          : 'actualizada',
      obra: obra.id,
    }
  } catch (e) {
    return {
      resultado: 'fallida',
      mensaje: mensajeDeError(e, req, { fila: f.fila, sigropam: f.sigropam }),
    }
  }
}

async function terminar(req: PayloadRequest, imp: Importacion) {
  const { porResultado, porAccion, pendientes } = await conteos(req, imp.id)
  if (pendientes) return null
  const resultado = {
    // Todas las filas del archivo que se revisaron.
    procesadas: imp.total,
    creadas: porResultado.creada ?? 0,
    actualizadas: (porResultado.actualizada ?? 0) + (porResultado['por-aprobar'] ?? 0),
    porAprobar: porResultado['por-aprobar'] ?? 0,
    sinCambios: porAccion['sin-cambios'] + (porResultado['sin-cambios'] ?? 0),
    // Con errores en los datos: no se guardaron.
    rechazadas: porAccion.error,
    // Bajas del acervo y las que quedaron sin aplicar al detener la carga.
    omitidas: porAccion.omitida + (porResultado.omitida ?? 0),
    fallidas: porResultado.fallida ?? 0,
  }
  // Solo una petición la termina, aunque haya dos pestañas.
  const [hecha] = await consulta<Importacion>(
    req,
    `UPDATE importaciones SET estado='terminada', terminado=now(), actualizado=now(), resultado=$2
     WHERE id=$1 AND estado='aplicando' RETURNING *`,
    [imp.id, JSON.stringify(resultado)],
  )
  if (!hecha) return null
  const u = req.user as { id: number; nombre?: string | null; email?: string }
  await req.payload.create({
    collection: 'bitacora',
    data: {
      accion: 'importo',
      obraTitulo: `Carga de Excel: ${imp.archivo}`,
      usuario: u.id,
      usuarioNombre: u.nombre || u.email || null,
      resumen:
        `${resultado.procesadas} filas procesadas: creadas ${resultado.creadas}, actualizadas ${resultado.actualizadas}` +
        (resultado.porAprobar ? ` (${resultado.porAprobar} por aprobar)` : '') +
        `, sin cambios ${resultado.sinCambios}, rechazadas por errores ${resultado.rechazadas}, omitidas ${resultado.omitidas}, fallidas ${resultado.fallidas}.`,
      cambios: {
        importacion: imp.id,
        archivo: imp.archivo,
        hoja: imp.columnas?.hoja ?? null,
        hash: imp.hash,
        filas: imp.total,
        inicio: imp.creado,
        ...resultado,
      },
    },
  })
  await revalidarSitio()
  return hecha
}

export const endpointsImportarObras: Endpoint[] = [
  {
    // Historial: las propias; el superadministrador ve todas.
    path: '/importar-obras',
    method: 'get',
    handler: conErrores(async (req) => {
      autorizarCarga(req)
      const filas = await consulta<Importacion>(
        req,
        `SELECT * FROM importaciones WHERE estado <> 'cancelada' AND ($1::boolean OR usuario=$2)
         ORDER BY creado DESC LIMIT 20`,
        [esSuperadmin(req.user), req.user!.id],
      )
      return Response.json({
        docs: filas.map((i) => ({ ...publica(i), propia: i.usuario === req.user!.id })),
      })
    }),
  },
  {
    path: '/importar-obras/plantilla',
    method: 'get',
    handler: conErrores(async (req) => {
      autorizarCarga(req)
      const { generarPlantilla } = await import('../lib/importar/plantilla-excel')
      const archivo = await generarPlantilla(req)
      return new Response(archivo, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="plantilla-obras-inbal.xlsx"',
          'Cache-Control': 'private, no-store',
        },
      })
    }),
  },
  {
    // Revisa la estructura (encabezados) y abre la carga.
    path: '/importar-obras/iniciar',
    method: 'post',
    handler: conErrores(async (req) => {
      autorizarCarga(req)
      const d = await cuerpo(req)
      const archivo = String(d.archivo ?? '').slice(0, 200)
      const hoja = String(d.hoja ?? '').slice(0, 100) || null
      const enHoja = hoja ? ` en la hoja "${hoja}"` : ''
      const total = Number(d.total)
      if (!/\.xlsx$/i.test(archivo)) throw error('El archivo debe ser de Excel (.xlsx).')
      if (!Array.isArray(d.encabezados)) throw error('No se encontró la fila de encabezados.')
      if (!Number.isInteger(total) || total < 1) throw error('El archivo no trae filas de obras.')
      if (total > MAX_FILAS_CARGA)
        throw error(
          `El archivo trae ${total.toLocaleString('es-MX')} filas; el máximo por carga es ${MAX_FILAS_CARGA.toLocaleString('es-MX')}. Divídelo en varios archivos.`,
        )
      const mapeo = mapearEncabezados(d.encabezados.slice(0, 100))
      if (mapeo.faltan.length)
        throw error(
          `Faltan columnas obligatorias${enHoja}: ${mapeo.faltan.join(', ')}. Agrega esas columnas con el encabezado tal como viene en la plantilla (Descargar plantilla) y vuelve a cargar el archivo.`,
        )
      if (mapeo.repetidas.length)
        throw error(
          `Columnas repetidas${enHoja}: ${mapeo.repetidas.join(', ')}. Deja una sola columna de cada dato y vuelve a cargar el archivo.`,
        )
      await limpiar(req)
      const hash = /^[0-9a-f]{64}$/.test(String(d.hash ?? '')) ? String(d.hash) : null
      const [previa] = hash
        ? await consulta<{ terminado: string }>(
            req,
            `SELECT terminado FROM importaciones WHERE hash=$1 AND estado='terminada' ORDER BY terminado DESC LIMIT 1`,
            [hash],
          )
        : []
      const u = req.user as { id: number; nombre?: string | null; email?: string }
      const id = randomUUID()
      await consulta(
        req,
        `INSERT INTO importaciones (id, usuario, usuario_nombre, archivo, hash, total, columnas)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          id,
          u.id,
          u.nombre || u.email || null,
          archivo,
          hash,
          total,
          JSON.stringify({ indices: mapeo.indices, ignoradas: mapeo.ignoradas, hoja }),
        ],
      )
      return Response.json({ id, ignoradas: mapeo.ignoradas, yaCargado: previa?.terminado ?? null })
    }),
  },
  {
    // Valida un lote sin tocar obras. Reenviar el mismo lote no duplica nada.
    path: '/importar-obras/:id/filas',
    method: 'post',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req)
      if (imp.estado !== 'validando') throw error('Esta carga ya no recibe filas.', 409)
      const { filas } = await cuerpo(req)
      if (!Array.isArray(filas) || !filas.length || filas.length > LOTE_VALIDAR)
        throw error(`Cada lote lleva de 1 a ${LOTE_VALIDAR} filas.`)
      const lote = filas.map((f) => {
        const { fila, celdas } = (f ?? {}) as { fila?: unknown; celdas?: unknown }
        if (
          !Number.isInteger(fila) ||
          (fila as number) < 1 ||
          !Array.isArray(celdas) ||
          celdas.length > 100
        )
          throw error('Lote con filas mal formadas.')
        return {
          fila: fila as number,
          datos: filaComoObjeto(
            celdas.map((c) => (typeof c === 'number' ? c : String(c ?? '').slice(0, MAX_CELDA))),
            imp.columnas?.indices ?? {},
          ),
        }
      })

      const catalogos = await leerCatalogos(req)
      const puede = (museo: string) => editaAcervo(req.user, museo)
      const preparadas = lote.map((l) => ({
        fila: l.fila,
        p: prepararFila(l.datos, catalogos, puede),
      }))
      const validas = preparadas.filter((x) => x.p.tipo === 'valida').map((x) => x.p.clave)
      const existentes = await obrasPorClave(req, validas)
      const ajenas = await ajenasPorClave(
        req,
        validas.filter((v) => !existentes.has(v)),
      )
      const papelera = await enPapeleraPorClave(
        req,
        validas.filter((v) => !existentes.has(v)),
      )
      // Repetidos contra lotes anteriores de este archivo (la columna sigropam guarda la clave).
      const previas = new Map(
        (
          await consulta<{ sigropam: string; fila: number }>(
            req,
            `SELECT sigropam, min(fila)::int AS fila FROM importaciones_filas
             WHERE importacion=$1 AND sigropam = ANY($2) AND accion <> 'error' AND fila <> ALL($3) GROUP BY 1`,
            [imp.id, validas, lote.map((l) => l.fila)],
          )
        ).map((r) => [r.sigropam, r.fila]),
      )

      // No. de Pago en Especie: ocupados por otra obra o repetidos en el archivo (INBAL-330).
      const pagos = preparadas.flatMap(({ fila, p }) =>
        p.tipo === 'valida' && p.datos.pagoEspecie
          ? [{ fila, clave: p.clave, valor: String(p.datos.pagoEspecie) }]
          : [],
      )
      const ocupados = await pagosEspecieOcupados(
        req,
        pagos.map((x) => x.valor),
      )
      const pagosPrevios = new Map(
        (
          await consulta<{ valor: string; sigropam: string; fila: number }>(
            req,
            `SELECT DISTINCT ON (escribir->'datos'->>'pagoEspecie') escribir->'datos'->>'pagoEspecie' AS valor, sigropam, fila
             FROM importaciones_filas
             WHERE importacion=$1 AND escribir->'datos'->>'pagoEspecie' = ANY($2) AND accion <> 'error' AND fila <> ALL($3)
             ORDER BY escribir->'datos'->>'pagoEspecie', fila`,
            [imp.id, pagos.map((x) => x.valor), lote.map((l) => l.fila)],
          )
        ).map((r) => [r.valor, { fila: r.fila, sigropam: r.sigropam }]),
      )

      const registros = preparadas.map(({ fila, p }) => {
        const base = { fila, sigropam: p.clave || null, titulo: p.titulo || null }
        if (p.tipo === 'error') return { ...base, accion: 'error', errores: p.errores }
        if (p.tipo === 'omitida') return { ...base, accion: 'omitida', mensaje: p.motivo }
        const celdaClave = columnaDeClave(p.clave)
        const nombre = nombreDeClave(p.clave)
        const primera = previas.get(p.clave)
        if (primera != null && primera < fila) {
          return {
            ...base,
            accion: 'error',
            errores: [
              {
                ...celdaClave,
                mensaje: `Repetido en el archivo; ya viene en la fila ${primera}.`,
                valor: p.clave,
                ayuda: `Deja una sola fila por obra: junta los datos en la fila ${primera} y borra esta.`,
              },
            ] as Problema[],
          }
        }
        previas.set(p.clave, fila)
        if (papelera.has(p.clave)) {
          return {
            ...base,
            accion: 'error',
            errores: [
              {
                ...celdaClave,
                mensaje: `La obra con este ${nombre} está en la papelera.`,
                valor: p.clave,
                ayuda:
                  'Restáurala desde Obras > Papelera y vuelve a cargar el archivo, o quita esta fila.',
              },
            ] as Problema[],
          }
        }
        if (ajenas.has(p.clave)) {
          return {
            ...base,
            accion: 'error',
            errores: [
              {
                ...celdaClave,
                mensaje: `Ya existe una obra con este ${nombre} en un acervo que no está asignado a tu usuario.`,
                valor: p.clave,
                ayuda:
                  'Revisa el número; si es correcto, quita la fila: esa obra la edita su acervo.',
              },
            ] as Problema[],
          }
        }
        const pago = p.datos.pagoEspecie ? String(p.datos.pagoEspecie) : null
        if (pago) {
          const duenio = ocupados.get(pago)
          if (duenio != null && duenio.clave !== p.clave) {
            return {
              ...base,
              accion: 'error',
              errores: [
                errorPagoEspecie(
                  mensajePagoOcupado(pago, duenio),
                  pago,
                  ayudaPagoOcupado({ sigropam: !esPagoEspecie(p.clave) }, duenio),
                ),
              ],
            }
          }
          const previo = pagosPrevios.get(pago)
          if (previo && previo.fila < fila && previo.sigropam !== p.clave) {
            return {
              ...base,
              accion: 'error',
              errores: [
                errorPagoEspecie(
                  `Repetido en el archivo; ya viene en la fila ${previo.fila}${esPagoEspecie(previo.sigropam) ? '' : ` (No. SIGROPAM ${previo.sigropam})`}.`,
                  pago,
                  'Cada No. de Pago en Especie corresponde a una sola obra: corrige una de las dos filas.',
                ),
              ],
            }
          }
          if (!previo || previo.fila > fila) pagosPrevios.set(pago, { fila, sigropam: p.clave })
        }
        const actual = existentes.get(p.clave) ?? null
        const c = clasificar(p, actual, puede)
        const avisos = p.avisos.length ? p.avisos : null
        if (c.accion === 'error') return { ...base, accion: 'error', errores: c.errores, avisos }
        if (c.accion === 'sin-cambios')
          return { ...base, accion: 'sin-cambios', obra: actual!.id, avisos }
        const baseObra =
          c.accion === 'actualizar'
            ? Object.fromEntries(Object.keys(c.escribir).map((k) => [k, actual![k] ?? null]))
            : undefined
        return {
          ...base,
          accion: c.accion,
          obra: actual?.id ?? null,
          escribir: { datos: c.escribir, base: baseObra },
          cambios: c.cambios,
          avisos,
        }
      })

      // Cada error y aviso con su celda (columna y fila de la hoja) para encontrarlo en el archivo.
      const indices = imp.columnas?.indices ?? {}
      const ubicados = registros.map((r) => ({
        ...r,
        errores: ubicarProblemas((r as { errores?: Problema[] }).errores, r.fila, indices),
        avisos: ubicarProblemas((r as { avisos?: Problema[] | null }).avisos, r.fila, indices),
        cambios: ubicarProblemas((r as { cambios?: Cambio[] }).cambios, r.fila, indices),
      }))

      await consulta(
        req,
        `INSERT INTO importaciones_filas (importacion, fila, sigropam, titulo, accion, obra, escribir, cambios, errores, avisos, mensaje)
         SELECT $1, fila, sigropam, titulo, accion, obra, escribir, cambios, errores, avisos, mensaje
         FROM jsonb_to_recordset($2::jsonb) AS x(fila int, sigropam text, titulo text, accion text, obra int,
           escribir jsonb, cambios jsonb, errores jsonb, avisos jsonb, mensaje text)
         ON CONFLICT (importacion, fila) DO NOTHING`,
        [imp.id, JSON.stringify(ubicados)],
      )
      await consulta(req, 'UPDATE importaciones SET actualizado=now() WHERE id=$1', [imp.id])
      return Response.json({ recibidas: registros.length })
    }),
  },
  {
    // Todas las filas llegaron: queda la vista previa.
    path: '/importar-obras/:id/validado',
    method: 'post',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req)
      if (imp.estado !== 'validando') return Response.json({ estado: imp.estado })
      const [{ n }] = await consulta<{ n: number }>(
        req,
        'SELECT count(*)::int AS n FROM importaciones_filas WHERE importacion=$1',
        [imp.id],
      )
      if (n !== imp.total)
        throw error(`Se validaron ${n} de ${imp.total} filas. Vuelve a elegir el archivo.`, 409)
      await consulta(
        req,
        `UPDATE importaciones SET estado='lista', actualizado=now() WHERE id=$1`,
        [imp.id],
      )
      return Response.json({ estado: 'lista' })
    }),
  },
  {
    path: '/importar-obras/:id',
    method: 'get',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req, true)
      return Response.json({ importacion: publica(imp), ...(await conteos(req, imp.id)) })
    }),
  },
  {
    // Filas para la vista previa y el reporte, por páginas (fila > desde).
    path: '/importar-obras/:id/filas',
    method: 'get',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req, true)
      const p = req.searchParams
      const accion = p.get('accion')
      const desde = Math.max(0, Number(p.get('desde')) || 0)
      const limite = Math.min(1000, Math.max(1, Number(p.get('limite')) || 50))
      const filtro =
        accion === 'avisos'
          ? `AND jsonb_array_length(coalesce(avisos,'[]'::jsonb)) > 0`
          : accion === 'fallida'
            ? `AND resultado = 'fallida'`
            : accion && ['nueva', 'actualizar', 'sin-cambios', 'omitida', 'error'].includes(accion)
              ? `AND accion = '${accion}'`
              : ''
      const docs = await consulta(
        req,
        `SELECT fila, sigropam, titulo, accion, obra, cambios, errores, avisos, resultado, mensaje
         FROM importaciones_filas WHERE importacion=$1 AND fila > $2 ${filtro} ORDER BY fila LIMIT $3`,
        [imp.id, desde, limite],
      )
      return Response.json({
        docs,
        siguiente: docs.length === limite ? (docs.at(-1) as { fila: number }).fila : null,
      })
    }),
  },
  {
    path: '/importar-obras/:id/confirmar',
    method: 'post',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req)
      if (imp.estado === 'aplicando') return Response.json({ estado: imp.estado })
      if (imp.estado !== 'lista') throw error('Esta carga no está lista para confirmarse.', 409)
      await consulta(
        req,
        `UPDATE importaciones SET estado='aplicando', actualizado=now() WHERE id=$1 AND estado='lista'`,
        [imp.id],
      )
      return Response.json({ estado: 'aplicando' })
    }),
  },
  {
    // Aplica el siguiente lote. El navegador lo llama hasta que no queden pendientes.
    path: '/importar-obras/:id/aplicar',
    method: 'post',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req)
      if (imp.estado === 'terminada')
        return Response.json({ estado: imp.estado, pendientes: 0, resultado: imp.resultado })
      if (imp.estado !== 'aplicando') throw error('Primero confirma la carga.', 409)
      const filas = await consulta<{
        fila: number
        sigropam: string
        accion: string
        escribir: { datos: DatosObra; base?: DatosObra }
        intentos: number
      }>(
        req,
        `UPDATE importaciones_filas f SET resultado='procesando', intentos=f.intentos+1, actualizado=now()
         FROM (SELECT importacion, fila FROM importaciones_filas
           WHERE importacion=$1 AND accion IN ('nueva','actualizar')
             AND (resultado IS NULL OR (resultado='procesando' AND actualizado < now() - interval '${RECUPERAR_MINUTOS} minutes'))
           ORDER BY fila LIMIT $2 FOR UPDATE SKIP LOCKED) s
         WHERE f.importacion = s.importacion AND f.fila = s.fila
         RETURNING f.fila, f.sigropam, f.accion, f.escribir, f.intentos`,
        [imp.id, LOTE_APLICAR],
      )
      for (const f of filas.sort((a, b) => a.fila - b.fila)) {
        const r = await aplicarFila(req, f)
        await consulta(
          req,
          `UPDATE importaciones_filas SET resultado=$3, mensaje=$4, obra=coalesce($5, obra), actualizado=now()
           WHERE importacion=$1 AND fila=$2`,
          [imp.id, f.fila, r.resultado, r.mensaje ?? null, r.obra ?? null],
        )
      }
      await consulta(req, 'UPDATE importaciones SET actualizado=now() WHERE id=$1', [imp.id])
      const hecha = await terminar(req, imp)
      const { pendientes, porResultado } = await conteos(req, imp.id)
      return Response.json({
        estado: hecha ? 'terminada' : 'aplicando',
        pendientes,
        porResultado,
        resultado: hecha?.resultado ?? null,
      })
    }),
  },
  {
    // Antes de confirmar: descarta todo, nada cambió. Durante la carga: detiene lo que falta.
    path: '/importar-obras/:id/cancelar',
    method: 'post',
    handler: conErrores(async (req) => {
      const imp = await laImportacion(req)
      if (imp.estado === 'validando' || imp.estado === 'lista') {
        await consulta(
          req,
          `UPDATE importaciones SET estado='cancelada', actualizado=now() WHERE id=$1`,
          [imp.id],
        )
        await consulta(req, 'DELETE FROM importaciones_filas WHERE importacion=$1', [imp.id])
        return Response.json({ estado: 'cancelada' })
      }
      if (imp.estado !== 'aplicando') throw error('Esta carga ya terminó.', 409)
      await consulta(
        req,
        `UPDATE importaciones_filas SET resultado='omitida', mensaje='Carga detenida antes de llegar a esta fila.', actualizado=now()
         WHERE importacion=$1 AND accion IN ('nueva','actualizar') AND resultado IS NULL`,
        [imp.id],
      )
      const hecha = await terminar(req, imp)
      return Response.json({
        estado: hecha ? 'terminada' : 'aplicando',
        resultado: hecha?.resultado ?? null,
      })
    }),
  },
]
