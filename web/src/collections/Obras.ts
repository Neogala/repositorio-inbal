import { ocultarAlMandarAPapelera, vaciarAlAbrir, vaciarAlMandar } from '../hooks/papelera'
import type {
  CollectionConfig,
  Field,
  PayloadRequest,
  RelationshipFieldSingleValidation,
  TextFieldSingleValidation,
  Where,
} from 'payload'
import { ValidationError } from 'payload'
import { relationship as validarRelacion } from 'payload/shared'

import {
  crearEnSuAcervo,
  esSuperadmin,
  obrasModificables,
  obrasVisibles,
  soloSuperadmin,
  trabajaEnAcervo,
  versionesVisibles,
} from '../access/roles'
import { historialObra, MAX_VERSIONES } from '../endpoints/historial-obra'
import {
  aplicarPropuesta,
  DECISION_REVISION,
  revisionObra,
  separarPropuesta,
  type Propuesta,
} from '../endpoints/revision-obra'
import { registrarBorrado, registrarEnBitacora } from '../hooks/bitacora-obras'
import { limitarConsultasPublicas } from '../hooks/limitar-consultas-publicas'
import { permisosDeObra } from '../hooks/permisos-obra'
import { privacidadDespuesDeBorrar, privacidadDespuesDeGuardar } from '../hooks/privacidad-media'
import { revalidarAlBorrar, revalidarAlGuardar } from '../hooks/revalidar'
import { rutaVistaPreviaObra } from '../lib/ambiente'
import { CATALOGOS, SLUGS_CATALOGO, type CatalogoSlug } from '../lib/catalogos'
import { avisoInactivo, terminoAsignable, terminosPropuestos } from '../lib/catalogos-inactivos'
import { textoBusqueda } from '../lib/busqueda-obras'
import { MUSEOS } from '../lib/museos'
import { claveDeObra, ETIQUETA_SIN_SIGROPAM } from '../lib/clave-obra'
import {
  MENSAJE_PE_OBLIGATORIO,
  mensajePagoOcupado,
  normalizarPagoEspecie,
  validarPagoEspecie,
} from '../lib/pago-especie'
import { urlInsercion } from '../lib/video'

// Catálogos de la Fase 1 tomados del prototipo (colecciones.html).
// Se ajustan cuando se acuerde el catálogo corto con el INBAL (ver docs/analisis-datos.md).
export const PERIODOS = [
  'Arte Colonial',
  'Siglo XIX',
  'Arte Moderno',
  'Arte Contemporáneo',
  'Sin fecha',
] as const

export const TIPOS = [
  'Pintura',
  'Fotografía',
  'Grabado',
  'Escultura',
  'Dibujo',
  'Artes decorativas',
] as const

export { MUSEOS }

// Una clave de MUSEOS o la de un acervo dado de alta en el panel. Los importadores
// (API local) ya normalizan la clave: no se consulta la base por cada fila.
// INBAL-319: una obra que ya tenía un acervo que salió de la lista lo conserva al
// guardarse (no se le puede asignar a otra, pero tampoco queda sin poder editarse).
export const acervoValido: TextFieldSingleValidation = async (
  valor,
  { req, required, id, previousValue },
) => {
  if (!valor) return required ? 'Elige el acervo.' : true
  if (req.payloadAPI === 'local' || MUSEOS.some((m) => m.value === valor)) return true
  if (previousValue === valor) return true
  const { totalDocs } = await req.payload.count({
    collection: 'acervos',
    where: { claveObras: { equals: valor } },
    req,
  })
  if (totalDocs > 0) return true
  if (id != null) {
    const actual = await req.payload
      .findByID({ collection: 'obras', id, depth: 0, trash: true, overrideAccess: true, req })
      .catch(() => null)
    if (actual?.museo === valor) return true
  }
  return 'Ese acervo no existe en la colección Acervos.'
}

// INBAL-330: opcional, PE- y cinco dígitos, y sin repetirse entre obras (también las de la
// papelera, que se pueden restaurar). La base lo exige con un índice único; aquí se revisa
// antes para dar un mensaje claro. En una obra sin No. SIGROPAM es obligatorio: la identifica.
export const pagoEspecieValido: TextFieldSingleValidation = async (
  valor,
  { req, id, previousValue, siblingData },
) => {
  const formato = validarPagoEspecie(valor)
  if (formato !== true) return formato
  if (!valor)
    return (siblingData as { sinSigropam?: boolean } | undefined)?.sinSigropam
      ? MENSAJE_PE_OBLIGATORIO
      : true
  if (valor === previousValue) return true
  const { docs } = await req.payload.find({
    collection: 'obras',
    where: {
      and: [
        { pagoEspecie: { equals: valor } },
        ...(id != null ? [{ id: { not_equals: id } }] : []),
      ],
    },
    trash: true,
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { sigropam: true, titulo: true },
    req,
  })
  return docs.length ? mensajePagoOcupado(valor, docs[0]) : true
}

// Obligatorio salvo que se marque "No se cuenta con No. SIGROPAM" (INBAL-330); entonces queda
// vacío y la obra se identifica por su No. de Pago en Especie.
export const sigropamValido: TextFieldSingleValidation = (valor, { siblingData }) => {
  if ((siblingData as { sinSigropam?: boolean } | undefined)?.sinSigropam) return true
  if (!valor)
    return `Escribe el No. SIGROPAM. Si la obra no tiene, marca "${ETIQUETA_SIN_SIGROPAM}" y escribe su No. de Pago en Especie.`
  return /^\d+$/.test(valor) ? true : 'El No. SIGROPAM solo lleva números.'
}

// Antes de validar: el SIGROPAM vacío es null (la columna es única y no admite dos ''), una
// obra marcada sin SIGROPAM no conserva uno viejo, y quien escribe un SIGROPAM en una obra
// que no lo tenía (por la API o la carga) la desmarca.
export function prepararSigropam(
  data: Record<string, unknown>,
  original?: Record<string, unknown> | null,
) {
  if ('sigropam' in data) {
    const v = String(data.sigropam ?? '').trim()
    data.sigropam = v || null
    // Payload ya mezcla lo enviado con lo guardado: si la casilla no cambió en esta petición
    // y llega un SIGROPAM a una obra que no lo tenía, es que se le asignó.
    const casillaIgual =
      data.sinSigropam === undefined || Boolean(data.sinSigropam) === Boolean(original?.sinSigropam)
    if (v && original?.sinSigropam && !original.sigropam && casillaIgual) data.sinSigropam = false
  }
  const sin = data.sinSigropam ?? original?.sinSigropam
  if (sin) data.sigropam = null
  return data
}

// En el panel no se guarda una obra sin fecha; "S/F" cuenta como fecha.
const fechaCreacionValida: TextFieldSingleValidation = (valor, { req }) =>
  req?.payloadAPI === 'local' ||
  !!valor?.trim() ||
  'Escribe la fecha de creación, por ejemplo 1940, ca. 1925 o S/F.'

// Término de catálogo (INBAL-284). La obra guarda la relación y, en el campo de texto del
// mismo nombre, una copia del nombre que leen el sitio, el buscador y los filtros. Un
// término desactivado ya no se ofrece, salvo en las obras que ya lo tienen.
const idDe = (v: unknown) =>
  v && typeof v === 'object' ? (v as { id: number }).id : (v as number | null)

function terminoCatalogo(slug: CatalogoSlug, obligatorio: boolean, description?: string): Field {
  const { singular, campoObra } = CATALOGOS[slug]
  const validate: RelationshipFieldSingleValidation = async (valor, opciones) => {
    const { req, siblingData } = opciones
    // Obligatorio solo en el panel; una obra vieja con valor sin catalogar se puede seguir
    // guardando mientras el INBAL normaliza (si aquí no se elige, el valor se conserva).
    const previo = (siblingData as Record<string, unknown>)[campoObra]
    if (obligatorio && valor == null && req?.payloadAPI !== 'local' && !previo) {
      return `Elige ${singular === 'Autor' ? 'el autor' : `la ${singular.toLowerCase()}`} del catálogo.`
    }
    const base = await validarRelacion(valor, opciones)
    // INBAL-326: un valor inactivo no se asigna desde el panel ni la API, pero la ficha que
    // ya lo tiene se guarda sin cambiarlo. La carga de Excel lo revisa por su cuenta
    // (lib/importar/carga-obras.ts) y los scripts internos (API local) no se frenan.
    if (base !== true || valor == null || !req || req.payloadAPI === 'local') return base
    const termino = (await req.payload
      .findByID({
        collection: slug,
        id: idDe(valor)!,
        depth: 0,
        req,
        overrideAccess: true,
        select: { activo: true, nombre: true },
      })
      .catch(() => null)) as { activo?: boolean | null; nombre?: string | null } | null
    if (termino?.activo !== false) return true
    let anterior: unknown = opciones.previousValue
    if (anterior == null && opciones.id != null) {
      const actual = await req.payload
        .findByID({
          collection: 'obras',
          id: opciones.id,
          depth: 0,
          trash: true,
          overrideAccess: true,
          req,
        })
        .catch(() => null)
      anterior = (actual as Record<string, unknown> | null)?.[`${campoObra}Cat`]
    }
    return terminoAsignable(valor, anterior, false, {
      nombre: termino.nombre,
      catalogo: CATALOGOS[slug].plural,
    })
  }
  return {
    name: `${campoObra}Cat`,
    label: obligatorio ? `${singular}*` : singular,
    type: 'relationship',
    relationTo: slug,
    index: true,
    validate,
    filterOptions: ({ siblingData }): Where => ({
      or: [
        { activo: { equals: true } },
        { id: { equals: idDe((siblingData as Record<string, unknown>)[`${campoObra}Cat`]) ?? 0 } },
      ],
    }),
    admin: {
      placeholder: `Busca en el catálogo de ${CATALOGOS[slug].plural.toLowerCase()}`,
      description,
      // Etiqueta «Inactivo» junto al valor, solo en el panel.
      components: { Field: '/components/admin/CampoTermino#CampoTermino' },
    },
  }
}

// INBAL-326: lo que un editor propone en una obra publicada no pasa por la validación de los
// campos (la ficha publicada no cambia hasta aprobarse); un valor inactivo se rechaza aquí,
// con el mismo aviso, en vez de llegar a la propuesta y fallar al aprobarla.
async function rechazarInactivosPropuestos(
  data: Record<string, unknown>,
  original: Record<string, unknown>,
  enviados: string[],
  req: PayloadRequest,
) {
  const campos = SLUGS_CATALOGO.map((slug) => ({ campo: `${CATALOGOS[slug].campoObra}Cat`, slug }))
  const errores: { path: string; message: string }[] = []
  for (const { campo, slug, id } of terminosPropuestos(data, original, enviados, campos)) {
    const termino = (await req.payload
      .findByID({
        collection: slug as CatalogoSlug,
        id: id as number,
        depth: 0,
        req,
        overrideAccess: true,
        select: { activo: true, nombre: true },
      })
      .catch(() => null)) as { activo?: boolean | null; nombre?: string | null } | null
    if (termino?.activo === false)
      errores.push({
        path: campo,
        message: avisoInactivo(termino.nombre, CATALOGOS[slug as CatalogoSlug].plural),
      })
  }
  if (errores.length) throw new ValidationError({ collection: 'obras', errors: errores, req })
}

// Copia del nombre: solo se ve, de solo lectura, cuando la obra trae un valor que aún no
// está ligado al catálogo.
const copiaCatalogo = (campoObra: string) => ({
  readOnly: true,
  condition: (_: unknown, sibling: Record<string, unknown>) =>
    !sibling[`${campoObra}Cat`] && Boolean(sibling[campoObra]),
  description: 'Registrado sin catálogo. Elige el término en la lista para normalizarlo.',
})

// Llena la copia del nombre desde la relación elegida, antes de validar.
async function copiarNombresDeCatalogo(data: Record<string, unknown>, req: PayloadRequest) {
  for (const slug of SLUGS_CATALOGO) {
    const { campoObra } = CATALOGOS[slug]
    const clave = `${campoObra}Cat`
    if (!(clave in data)) continue
    const id = idDe(data[clave])
    if (id == null) continue
    const termino = await req.payload
      .findByID({
        collection: slug,
        id,
        depth: 0,
        req,
        overrideAccess: true,
        select: { nombre: true },
      })
      .catch(() => null)
    if (termino) data[campoObra] = (termino as { nombre: string }).nombre
  }
}

// Solo los usuarios del panel leen los datos internos (ubicación, observaciones,
// originales, muerte del autor y origen del registro).
const soloPanel = { read: ({ req }: { req: { user?: unknown } }) => Boolean(req.user) }

export const Obras: CollectionConfig = {
  slug: 'obras',
  // INBAL-249: borrar manda a la papelera; se restaura o se borra para siempre desde ahí.
  trash: true,
  labels: { singular: 'Obra', plural: 'Obras' },
  admin: {
    useAsTitle: 'titulo',
    group: 'Colección',
    description:
      'Obras del catálogo. Una obra nueva se guarda oculta; aparece en el sitio cuando marcas "Publicada en el sitio" y guardas.',
    defaultColumns: [
      'imagen',
      'titulo',
      'autor',
      'fechaTexto',
      'museo',
      'derechos',
      'publicada',
      'editadoPor',
    ],
    // La galería y el buscador del panel buscan también por No. de Pago en Especie, que no va
    // en `busqueda` porque esa columna la usa también el buscador público.
    listSearchableFields: ['busqueda', 'pagoEspecie'],
    pagination: { defaultLimit: 25, limits: [25, 50, 100] },
    hideAPIURL: true,
    // Galería visual en lugar de la tabla de Payload.
    components: {
      views: {
        list: { Component: '/components/admin/galeria/Papelera#ObrasConPapelera' },
      },
      edit: {
        beforeDocumentControls: ['/components/admin/galeria/navegacion#NavObra'],
      },
    },
    // Botón "Vista previa": abre la ficha como la verá el público, aunque la obra siga
    // oculta (ver app/(frontend)/vista-previa/route.ts). Ruta relativa: abre el sitio del
    // mismo ambiente que el panel (INBAL-320). Con la clave pública: No. SIGROPAM o, si no
    // tiene, No. de Pago en Especie (INBAL-330).
    preview: (doc) => rutaVistaPreviaObra(doc?.clavePublica ?? doc?.sigropam),
  },
  // Roles y alcance por acervo en access/roles.ts; qué puede cambiar cada quien, en
  // hooks/permisos-obra.ts (INBAL-292).
  access: {
    // El público solo ve obras publicadas; en el panel, cada quien las de su acervo.
    read: obrasVisibles,
    readVersions: versionesVisibles,
    create: crearEnSuAcervo,
    update: obrasModificables,
    // Borrar solo el superadministrador; los demás la ocultan o piden ocultarla.
    delete: soloSuperadmin,
  },
  defaultSort: 'autor',
  // Historial: cada guardado queda como versión que se puede comparar y restaurar.
  versions: { maxPerDoc: MAX_VERSIONES },
  // Sin bloqueo: quien guarda y deja la obra abierta impediría aprobarla. Lo del editor en una
  // obra publicada queda aparte en la propuesta y no pisa lo que hace el administrador.
  lockDocuments: false,
  endpoints: [historialObra, revisionObra],
  hooks: {
    beforeOperation: [
      vaciarAlAbrir('obras'),
      limitarConsultasPublicas({
        camposInternos: [
          'localizacion',
          'observaciones',
          'original',
          'editadoPor',
          'autorMuerte',
          'origen',
          'revision',
          'revisionMotivo',
          'propuesta',
          'revisionAutores',
          'pagoEspecie',
          'camposPersonalizados',
        ],
      }),
    ],
    beforeValidate: [
      async ({ data, req, originalDoc }) => {
        if (data) {
          prepararSigropam(data, originalDoc)
          await copiarNombresDeCatalogo(data, req)
        }
        return data
      },
    ],
    beforeChange: [
      ocultarAlMandarAPapelera,
      permisosDeObra,
      async ({ data, req, originalDoc }) => {
        // Lo que edita alguien de un acervo en una obra publicada no sale al sitio hasta que
        // se apruebe. La decisión que aplica una propuesta ya aprobada no se vuelve a separar.
        if (
          trabajaEnAcervo(req.user) &&
          !req.context?.[DECISION_REVISION] &&
          originalDoc?.publicada &&
          data.publicada !== false
        ) {
          const enviados = Object.keys(req.data ?? data)
          await rechazarInactivosPropuestos(data, originalDoc, enviados, req)
          const propuesta = separarPropuesta(data, originalDoc, enviados)
          if (propuesta) {
            data.propuesta = propuesta
            data.revision = 'enviada'
            data.revisionMotivo = null
          } else if (originalDoc.propuesta) {
            // Regresó todo a lo publicado: ya no hay nada que aprobar.
            data.propuesta = null
            data.revision = null
            data.revisionAutores = []
          }
        }
        // Índice de búsqueda sin acentos (título, autor, técnica, No. SIGROPAM y acervo).
        // Sin los valores propuestos: el índice sigue a lo publicado.
        const doc = { ...originalDoc, ...(originalDoc?.propuesta as Propuesta)?.base, ...data }
        // INBAL-330: la clave pública es el No. SIGROPAM o, si no hay, el de Pago en Especie;
        // también entra al índice para que el buscador encuentre la obra por la clave de su URL.
        data.clavePublica = claveDeObra(doc)
        // INBAL-337: con el acervo, "munal" o "Museo Nacional de Arte" encuentran sus obras.
        data.busqueda = textoBusqueda({ ...doc, clavePublica: data.clavePublica })
        // Un solo año: el año final es el mismo que el inicial.
        if (data.anioInicio != null && data.anioFin == null) data.anioFin = data.anioInicio
        // Quién hizo este cambio. Los importadores no tienen usuario: sin borrarlo, su
        // versión quedaría en el historial a nombre de la última persona que editó.
        data.editadoPor = req.user?.id ?? null
        return data
      },
    ],
    afterRead: [
      // Editores y responsables siguen viendo y trabajando la propuesta; contenidos y el
      // superadministrador ven lo publicado y la propuesta aparte, y el sitio nunca la recibe.
      ({ doc, req }) => {
        const propuesta = doc.propuesta as Propuesta | null | undefined
        return trabajaEnAcervo(req.user) && propuesta
          ? { ...doc, ...aplicarPropuesta(doc, propuesta) }
          : doc
      },
    ],
    // Oculta del público la imagen de una obra oculta o sin derechos validados y regenera el sitio.
    afterChange: [
      registrarEnBitacora,
      privacidadDespuesDeGuardar,
      revalidarAlGuardar,
      vaciarAlMandar('obras'),
    ],
    afterDelete: [registrarBorrado, privacidadDespuesDeBorrar, revalidarAlBorrar],
  },
  fields: [
    // ---------- Panel lateral: visor con vista previa en vivo ----------
    {
      name: 'vistaImagen',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/VistaImagen#VistaImagen' },
      },
    },
    {
      name: 'accionesRevision',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/RevisionObra#RevisionObra' },
      },
    },
    {
      name: 'historial',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/HistorialObra#HistorialObra' },
      },
    },
    // ---------- Contenido ----------
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Ficha',
          fields: [
            {
              name: 'copiaRecuperacion',
              type: 'ui',
              admin: {
                components: { Field: '/components/admin/CopiaRecuperacion#CopiaRecuperacion' },
              },
            },
            {
              name: 'avisoRevision',
              type: 'ui',
              admin: {
                components: { Field: '/components/admin/RevisionObra#AvisoRevision' },
              },
            },
            {
              name: 'publicada',
              label: 'Publicada en el sitio',
              type: 'checkbox',
              // Guardar no publica: una obra nueva nace oculta hasta que alguien la marca.
              defaultValue: false,
              index: true,
              admin: {
                description:
                  'Márcala para mostrar la obra en el sitio; desmárcala para ocultarla sin borrarla. Publicar lo decide un administrador.',
                components: {
                  Cell: '/components/admin/Celdas#CeldaEstado',
                  Field: '/components/admin/CampoPublicada#CampoPublicada',
                },
              },
            },
            {
              name: 'titulo',
              label: 'Título',
              type: 'text',
              required: true,
              admin: { components: { Cell: '/components/admin/Celdas#CeldaTitulo' } },
            },
            terminoCatalogo(
              'autores',
              true,
              'Nombre del autor por apellido y nombre, ejemplo: "Izquierdo, María".',
            ),
            {
              name: 'autor',
              label: 'Autor registrado',
              type: 'text',
              required: true,
              index: true,
              admin: copiaCatalogo('autor'),
            },
            {
              name: 'autorVida',
              label: 'Vida del autor',
              type: 'text',
              admin: {
                placeholder: '1907 – 1954',
                description:
                  'Años o lugares de nacimiento y muerte, como se mostrarán junto al nombre. Opcional.',
              },
            },
            {
              name: 'descripcion',
              label: 'Descripción pública',
              type: 'textarea',
              admin: {
                description:
                  'Texto breve sobre la obra que se muestra en su ficha del sitio. Opcional.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'fechaTexto',
                  label: 'Fecha de creación*',
                  type: 'text',
                  // Obligatoria en el panel; la columna sigue admitiendo vacío para no tocar
                  // registros viejos, y los importadores siempre ponen al menos "S/F".
                  validate: fechaCreacionValida,
                  admin: { width: '40%', placeholder: '1940, ca. 1925, S/F, Siglo XIX…' },
                },
                {
                  name: 'anioInicio',
                  label: 'Año inicial',
                  type: 'number',
                  index: true,
                  // Desde el año 1: la base final trae piezas antiguas (16393, "Siglo VIII").
                  min: 1,
                  max: 2100,
                  admin: { width: '30%', description: 'Para el filtro por años.' },
                },
                {
                  name: 'anioFin',
                  label: 'Año final',
                  type: 'number',
                  index: true,
                  min: 1,
                  max: 2100,
                  validate: (
                    v: number | null | undefined,
                    { siblingData }: { siblingData: { anioInicio?: number | null } },
                  ) =>
                    v == null || siblingData.anioInicio == null || v >= siblingData.anioInicio
                      ? true
                      : 'El año final no puede ser menor que el inicial.',
                  admin: { width: '30%', description: 'Si es un solo año, déjalo vacío.' },
                },
              ],
            },
            {
              // Ya no se captura (INBAL-293): "ca." va en la fecha de creación. Se conserva
              // lo que trajo el importador.
              name: 'fechaAproximada',
              label: 'Fecha aproximada (ca., siglo o rango dudoso)',
              type: 'checkbox',
              defaultValue: false,
              admin: { hidden: true },
            },
            terminoCatalogo('periodos', false),
            {
              name: 'periodo',
              label: 'Periodo registrado',
              type: 'text',
              index: true,
              admin: copiaCatalogo('periodo'),
            },
            {
              // Tipo de obra ahora es Disciplina, como lo llama el INBAL (INBAL-293). Se
              // conserva lo que había.
              name: 'tipo',
              label: 'Tipo de obra',
              type: 'select',
              options: [...TIPOS],
              index: true,
              admin: { hidden: true },
            },
            terminoCatalogo('tecnicas', true),
            {
              name: 'tecnica',
              label: 'Técnica registrada',
              type: 'text',
              index: true,
              admin: copiaCatalogo('tecnica'),
            },
            terminoCatalogo('disciplinas', true),
            {
              name: 'disciplina',
              label: 'Disciplina registrada',
              type: 'text',
              index: true,
              admin: copiaCatalogo('disciplina'),
            },
            {
              name: 'fondo',
              label: 'Fondo o colección',
              type: 'text',
              index: true,
              admin: {
                description:
                  'Fondo, colección o legado dentro del acervo. Opcional. (No confundir con el fondo en cm de las medidas.)',
                components: { Field: '/components/admin/CampoSugerencias#CampoSugerencias' },
              },
            },
            {
              name: 'dimensiones',
              label: 'Dimensiones',
              type: 'text',
              admin: { placeholder: '39.5 × 48 cm, diámetro 30 cm, variables…' },
            },
            {
              // Medidas numéricas del Excel; la captura pasó a Dimensiones (INBAL-293).
              type: 'row',
              fields: [
                {
                  name: 'altoCm',
                  label: 'Alto (cm)',
                  type: 'number',
                  min: 0,
                  admin: { hidden: true },
                },
                {
                  name: 'anchoCm',
                  label: 'Ancho (cm)',
                  type: 'number',
                  min: 0,
                  admin: { hidden: true },
                },
                {
                  name: 'profundidadCm',
                  label: 'Fondo (cm)',
                  type: 'number',
                  min: 0,
                  admin: { hidden: true },
                },
              ],
            },
          ],
        },
        {
          label: 'Catálogo',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'museo',
                  label: 'Acervo',
                  type: 'text',
                  required: true,
                  index: true,
                  validate: acervoValido,
                  admin: {
                    width: '60%',
                    placeholder: 'Elige el acervo',
                    components: {
                      Field: {
                        path: '/components/admin/CampoAcervo#CampoAcervo',
                        clientProps: { opciones: MUSEOS.map((m) => ({ ...m })) },
                      },
                    },
                  },
                },
                {
                  name: 'sigropam',
                  label: 'No. SIGROPAM',
                  type: 'text',
                  // Obligatorio salvo en obras sin No. SIGROPAM (INBAL-330): lo exige
                  // sigropamValido y el campo muestra el asterisco según la casilla.
                  unique: true,
                  index: true,
                  validate: sigropamValido,
                  admin: {
                    width: '40%',
                    description: 'Identificador único. También da nombre a su imagen.',
                    components: { Field: '/components/admin/CampoSigropam#CampoSigropam' },
                  },
                },
              ],
            },
            {
              // INBAL-330: obras de Pago en Especie que no tienen No. SIGROPAM. La casilla se
              // dibuja junto al No. SIGROPAM (CampoSigropam); aquí solo guarda el valor.
              name: 'sinSigropam',
              label: ETIQUETA_SIN_SIGROPAM,
              type: 'checkbox',
              defaultValue: false,
              admin: { components: { Field: '/components/admin/CampoSigropam#CasillaOculta' } },
            },
            {
              // Clave pública (INBAL-330): No. SIGROPAM o, si no hay, No. de Pago en Especie. La
              // calcula beforeChange; la usan la URL de la ficha, los enlaces y la carga de Excel.
              name: 'clavePublica',
              label: 'Clave de la ficha',
              type: 'text',
              unique: true,
              index: true,
              admin: { hidden: true, readOnly: true },
            },
            {
              // INBAL-330: independiente del No. SIGROPAM; se captura a mano, nunca se genera.
              name: 'pagoEspecie',
              label: 'No. de Pago en Especie',
              type: 'text',
              unique: true,
              index: true,
              validate: pagoEspecieValido,
              hooks: { beforeValidate: [({ value }) => normalizarPagoEspecie(value)] },
              // Identificador interno: el sitio público no lo muestra.
              access: soloPanel,
              admin: {
                width: '40%',
                description:
                  'Opcional. Solo para obras de Pago en Especie: escribe los cinco dígitos, por ejemplo 00125 para PE-00125.',
                components: { Field: '/components/admin/CampoPagoEspecie#CampoPagoEspecie' },
              },
            },
            {
              name: 'origen',
              label: 'Origen del registro',
              type: 'select',
              // Lo que se captura en el formulario del panel es manual (INBAL-317); los
              // importadores (Excel, prototipo, ARCA) ponen su origen al crear.
              defaultValue: 'manual',
              options: [
                { value: 'manual', label: 'Captura manual' },
                { value: 'prototipo', label: 'Prototipo' },
                { value: 'excel', label: 'Excel SIGROPAM' },
                { value: 'arca', label: 'ARCA' },
              ],
              access: soloPanel,
              admin: {
                readOnly: true,
                description:
                  'Se llena solo: Captura manual desde este formulario o el origen del importador.',
              },
            },
            {
              name: 'localizacion',
              label: 'Localización',
              type: 'text',
              access: soloPanel,
              admin: { description: 'Interna: bodega, préstamo o sala. No se publica.' },
            },
            {
              name: 'observaciones',
              label: 'Observaciones',
              type: 'textarea',
              access: soloPanel,
              admin: { description: 'Interna: oficios, inventario, conservación. No se publica.' },
            },
            // INBAL-334: datos que no tienen campo propio (procedencia, etc.). Solo el
            // superadministrador los crea, cambia o borra; los demás roles los ven en el panel.
            // No se publican: el sitio no los recibe (camposInternos).
            {
              name: 'camposPersonalizados',
              label: 'Campos personalizados',
              labels: { singular: 'campo personalizado', plural: 'campos personalizados' },
              type: 'array',
              access: {
                read: soloPanel.read,
                create: ({ req }) => esSuperadmin(req.user),
                update: ({ req }) => esSuperadmin(req.user),
              },
              admin: {
                initCollapsed: false,
                description:
                  'Información adicional que no tiene campo propio, por ejemplo Procedencia. Solo el superadministrador los agrega, cambia o quita. No se publican.',
                components: {
                  RowLabel:
                    '/components/admin/EtiquetaCampoPersonalizado#EtiquetaCampoPersonalizado',
                },
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'nombre',
                      label: 'Nombre del campo',
                      type: 'text',
                      required: true,
                      maxLength: 80,
                      admin: { width: '35%', placeholder: 'Procedencia' },
                    },
                    {
                      name: 'contenido',
                      label: 'Contenido',
                      type: 'textarea',
                      required: true,
                      maxLength: 2000,
                      admin: {
                        width: '65%',
                        placeholder: 'Colección particular, adquisición en 1985.',
                      },
                    },
                  ],
                },
              ],
            },
            {
              name: 'original',
              label: 'Datos originales de SIGROPAM',
              type: 'group',
              access: soloPanel,
              admin: {
                description: 'Como venían en el Excel, antes de normalizar. Solo lectura.',
                // En una obra nueva o capturada a mano solo serían cajas vacías.
                condition: (data) => Object.values(data?.original ?? {}).some(Boolean),
              },
              fields: [
                { name: 'autor', label: 'Autor', type: 'text', admin: { readOnly: true } },
                { name: 'fecha', label: 'Fecha', type: 'text', admin: { readOnly: true } },
                { name: 'tecnica', label: 'Técnica', type: 'text', admin: { readOnly: true } },
                { name: 'medida', label: 'Medida', type: 'textarea', admin: { readOnly: true } },
                {
                  name: 'disciplina',
                  label: 'Disciplina',
                  type: 'text',
                  admin: { readOnly: true },
                },
                { name: 'acervo', label: 'Acervo', type: 'text', admin: { readOnly: true } },
              ],
            },
            {
              name: 'busqueda',
              // "Buscar por título, autor o No. SIGROPAM" en la papelera (vista de Payload).
              label: 'título, autor o No. SIGROPAM',
              type: 'text',
              index: true,
              admin: { hidden: true },
            },
            {
              name: 'editadoPor',
              label: 'Último cambio por',
              type: 'relationship',
              relationTo: 'users',
              admin: { readOnly: true },
              access: soloPanel,
            },
            // Solo los cambia /api/obras/:id/revision, que valida el rol.
            {
              name: 'revision',
              label: 'Revisión',
              type: 'select',
              index: true,
              options: [
                { value: 'enviada', label: 'En revisión' },
                { value: 'aprobada', label: 'Aprobada' },
                { value: 'rechazada', label: 'Rechazada' },
              ],
              admin: { hidden: true },
              access: { ...soloPanel, create: () => false, update: () => false },
            },
            {
              name: 'revisionMotivo',
              label: 'Motivo del rechazo',
              type: 'text',
              admin: { hidden: true },
              access: { ...soloPanel, create: () => false, update: () => false },
            },
            {
              name: 'propuesta',
              label: 'Cambios por aprobar',
              type: 'json',
              admin: { hidden: true },
              access: { ...soloPanel, create: () => false, update: () => false },
            },
            {
              // Quiénes prepararon lo que está en revisión (ids de usuario): no pueden aprobarlo.
              name: 'revisionAutores',
              label: 'Autores de la revisión',
              type: 'json',
              admin: { hidden: true },
              access: { ...soloPanel, create: () => false, update: () => false },
            },
          ],
        },
        {
          label: 'Datos de la imagen',
          fields: [
            {
              name: 'imagen',
              label: 'Imagen',
              type: 'upload',
              relationTo: 'media',
              admin: {
                components: {
                  Cell: '/components/admin/Celdas#CeldaImagen',
                  Field: '/components/admin/CampoGaleriaObra#CampoGaleriaObra',
                },
              },
            },
            {
              // Se edita junto con la principal, en el campo de arriba.
              name: 'galeria',
              label: 'Otras imágenes',
              type: 'upload',
              relationTo: 'media',
              hasMany: true,
              maxRows: 12,
              admin: { hidden: true },
            },
            {
              name: 'video',
              label: 'Video',
              type: 'text',
              validate: (valor: string | null | undefined) =>
                !valor || urlInsercion(valor) ? true : 'Pega una liga de YouTube o Vimeo.',
              admin: {
                description:
                  'Liga de YouTube o Vimeo. Se muestra en la ficha, debajo de la imagen.',
                placeholder: 'https://www.youtube.com/watch?v=...',
              },
            },
            {
              // Solo para ordenar las búsquedas (obras con imagen primero). Lo calcula un
              // disparador de Postgres (migración obras_con_imagen_primero): tiene imagen y sus
              // derechos están validados (INBAL-336), igual que el filtro "con imagen". Así sigue al día
              // aunque la imagen se borre o los derechos cambien por un script.
              name: 'tieneImagen',
              type: 'checkbox',
              index: true,
              admin: { hidden: true, disableListColumn: true, disableListFilter: true },
              access: { create: () => false, update: () => false },
            },
            {
              name: 'derechos',
              label: 'Derechos de imagen',
              type: 'select',
              defaultValue: 'por-confirmar',
              // "Libre" ya no se ofrece (INBAL-293). Las obras que lo tienen lo conservan y se
              // pueden seguir guardando (u ocultando) hasta que alguien les elija otro estado:
              // Payload valida contra las opciones filtradas.
              filterOptions: ({ options, siblingData }) =>
                (siblingData as { derechos?: string }).derechos === 'libre'
                  ? options
                  : options.filter((o) => (typeof o === 'string' ? o : o.value) !== 'libre'),
              options: [
                { value: 'libre', label: 'Libre / dominio público' },
                { value: 'autorizada', label: 'Uso autorizado' },
                { value: 'restringida', label: 'Restringida (no mostrar imagen)' },
                { value: 'por-confirmar', label: 'Por confirmar' },
              ],
              admin: {
                description:
                  'Con "Restringida" o "Por confirmar" la obra se publica sin imagen. En México los derechos duran la vida del autor más 100 años.',
                components: {
                  Cell: '/components/admin/Celdas#CeldaDerechos',
                  Field: '/components/admin/CampoDerechos#CampoDerechos',
                },
              },
            },
            {
              name: 'autorMuerte',
              label: 'Año de muerte del autor',
              type: 'number',
              min: 1000,
              max: 2100,
              // Dato de trabajo para revisar derechos; el sitio no lo muestra. Ya no se
              // captura (INBAL-293), pero se conserva lo que trajo el importador.
              access: soloPanel,
              admin: {
                hidden: true,
                description:
                  'Sirve para saber si la obra ya es de dominio público (muerte + 100 años).',
              },
            },
          ],
        },
      ],
    },
  ],
}
