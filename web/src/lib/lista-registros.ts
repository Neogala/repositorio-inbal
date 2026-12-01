// Listas propias del panel para las colecciones que antes usaban la tabla de Payload
// (catálogos, Audios, Documentos y Bitácora). Aquí solo hay datos y funciones puras:
// qué columnas lleva cada lista, cómo se busca y cómo se arma la consulta al API. El
// componente (components/admin/galeria/ListaRegistros.tsx) solo lo pinta.
import { stringify } from 'qs-esm'

import { CATALOGOS, type CatalogoSlug } from './catalogos'
import { LIMITE_DOCUMENTO_MB } from './limites'
import { normalizar } from './normalizar'

export type Tono = 'ok' | 'aviso' | 'error' | 'off'

export type Celda =
  /** Texto principal en negritas, con una línea secundaria opcional. Si el campo está
   *  vacío se usa `respaldo` (en Bitácora, la cuenta cuando el registro no es de una obra). */
  | { tipo: 'titulo'; campo: string; respaldo?: string; secundario?: string }
  | { tipo: 'texto'; campo: string }
  /** Insignia de color según el valor del campo. */
  | { tipo: 'insignia'; campo: string; valores: Record<string, { texto: string; tono: Tono }> }
  | { tipo: 'fecha'; campo: string; hora?: boolean }
  /** Cuántos elementos tiene un campo de lista ("3 obras"). */
  | { tipo: 'conteo'; campo: string; uno: string; varios: string }

export type Columna = {
  titulo: string
  celda: Celda
  /** Ancho en la rejilla de computadora (CSS grid). */
  ancho: string
  /** Campo por el que se ordena al hacer clic en el título. */
  orden?: string
  /** En celular solo se ven las columnas marcadas. */
  movil?: boolean
}

type Where = Record<string, unknown>

export type Filtro = { valor: string; etiqueta: string; where?: Where }

export type ConfigLista = {
  coleccion: string
  titulo: string
  /** Texto del botón de alta ("+ Nuevo autor"); sin él la lista es de solo lectura. */
  nuevo?: string
  /** Lo que se elige cuando la lista se abre como selector ("Elige un autor"). */
  elegir: string
  /** Una línea bajo el conteo que explica la sección. */
  ayuda?: string
  /** "autores" en "152 autores". */
  unidad: [uno: string, varios: string]
  buscar: { placeholder: string; campos: string[]; normalizar?: string }
  filtros?: Filtro[]
  orden: string
  columnas: Columna[]
  /** Subida de varios archivos a la vez (colecciones de archivos). */
  lotes?: boolean
}

export const POR_PAGINA = 50

const ESTADO_ACTIVO: Celda = {
  tipo: 'insignia',
  campo: 'activo',
  valores: {
    true: { texto: 'Activo', tono: 'ok' },
    false: { texto: 'Desactivado', tono: 'off' },
  },
}

// Mismas etiquetas que lib/permisos-uso.ts (no se importa: arrastra el control de acceso).
const USO: Celda = {
  tipo: 'insignia',
  campo: 'permisos.uso',
  valores: {
    'por-confirmar': { texto: 'Por confirmar', tono: 'aviso' },
    'dominio-publico': { texto: 'Dominio público', tono: 'ok' },
    autorizado: { texto: 'Autorizado', tono: 'ok' },
    consulta: { texto: 'Solo consulta', tono: 'off' },
    restringido: { texto: 'Restringido', tono: 'error' },
  },
}

const ACTUALIZADO: Columna = {
  titulo: 'Última modificación',
  celda: { tipo: 'fecha', campo: 'updatedAt' },
  ancho: '120px',
  orden: 'updatedAt',
}

const NUEVO: Record<CatalogoSlug, string> = {
  autores: '+ Nuevo autor',
  tecnicas: '+ Nueva técnica',
  disciplinas: '+ Nueva disciplina',
  periodos: '+ Nuevo periodo',
}

const ELEGIR: Record<CatalogoSlug, string> = {
  autores: 'Elige un autor',
  tecnicas: 'Elige una técnica',
  disciplinas: 'Elige una disciplina',
  periodos: 'Elige un periodo',
}

function listaCatalogo(slug: CatalogoSlug): ConfigLista {
  const { plural, singular } = CATALOGOS[slug]
  return {
    coleccion: slug,
    titulo: plural,
    nuevo: NUEVO[slug],
    elegir: ELEGIR[slug],
    unidad: [singular.toLowerCase(), plural.toLowerCase()],
    // `busqueda` guarda el nombre y sus variantes sin acentos (Catalogos.ts).
    buscar: { placeholder: 'Nombre, variante o clave', campos: ['clave'], normalizar: 'busqueda' },
    filtros: [
      { valor: 'todos', etiqueta: 'Todos' },
      { valor: 'activos', etiqueta: 'Activos', where: { activo: { not_equals: false } } },
      { valor: 'desactivados', etiqueta: 'Desactivados', where: { activo: { equals: false } } },
    ],
    orden: slug === 'periodos' ? 'orden' : 'nombre',
    columnas: [
      {
        titulo: 'Nombre',
        celda: {
          tipo: 'titulo',
          campo: 'nombre',
          secundario: slug === 'autores' ? 'vida' : undefined,
        },
        ancho: 'minmax(0, 1fr)',
        orden: 'nombre',
        movil: true,
      },
      { titulo: 'Clave', celda: { tipo: 'texto', campo: 'clave' }, ancho: '110px', orden: 'clave' },
      { titulo: 'Estado', celda: ESTADO_ACTIVO, ancho: '120px', movil: true },
      ACTUALIZADO,
    ],
  }
}

export const LISTAS: Record<string, ConfigLista> = {
  autores: listaCatalogo('autores'),
  tecnicas: listaCatalogo('tecnicas'),
  disciplinas: listaCatalogo('disciplinas'),
  periodos: listaCatalogo('periodos'),
  audios: {
    coleccion: 'audios',
    titulo: 'Audios',
    nuevo: '+ Nuevo audio',
    elegir: 'Elige un audio',
    unidad: ['audio', 'audios'],
    buscar: { placeholder: 'Título o archivo', campos: ['titulo', 'filename'] },
    orden: 'titulo',
    lotes: true,
    columnas: [
      {
        titulo: 'Título',
        celda: { tipo: 'titulo', campo: 'titulo', secundario: 'filename' },
        ancho: 'minmax(0, 1fr)',
        orden: 'titulo',
        movil: true,
      },
      { titulo: 'Uso', celda: USO, ancho: '140px', movil: true },
      ACTUALIZADO,
    ],
  },
  documentos: {
    coleccion: 'documentos',
    titulo: 'Documentos',
    nuevo: '+ Nuevo documento',
    elegir: 'Elige un documento',
    unidad: ['documento', 'documentos'],
    ayuda: `Archivos PDF de hasta ${LIMITE_DOCUMENTO_MB} MB que se consultan en la ficha de sus obras.`,
    buscar: { placeholder: 'Título o archivo', campos: ['titulo', 'filename'] },
    orden: '-updatedAt',
    lotes: true,
    columnas: [
      {
        titulo: 'Título',
        celda: { tipo: 'titulo', campo: 'titulo', secundario: 'filename' },
        ancho: 'minmax(0, 1fr)',
        orden: 'titulo',
        movil: true,
      },
      {
        titulo: 'Obras',
        celda: { tipo: 'conteo', campo: 'obras', uno: 'obra', varios: 'obras' },
        ancho: '90px',
      },
      { titulo: 'Uso', celda: USO, ancho: '140px', movil: true },
      ACTUALIZADO,
    ],
  },
  bitacora: {
    coleccion: 'bitacora',
    titulo: 'Bitácora',
    elegir: 'Elige un registro',
    unidad: ['registro', 'registros'],
    ayuda:
      'Quién hizo cada cambio en las obras, qué se decidió y quién cambió los permisos. No se puede editar.',
    buscar: {
      placeholder: 'Obra, No. SIGROPAM o persona',
      campos: ['obraTitulo', 'sigropam', 'usuarioNombre', 'cuenta'],
    },
    filtros: [
      { valor: 'todos', etiqueta: 'Todo' },
      { valor: 'revision', etiqueta: 'Revisiones', where: { accion: { equals: 'envio' } } },
      {
        valor: 'publico',
        etiqueta: 'Publicaciones',
        where: { accion: { in: ['publico', 'oculto'] } },
      },
      { valor: 'importo', etiqueta: 'Cargas de Excel', where: { accion: { equals: 'importo' } } },
      {
        valor: 'exportar',
        etiqueta: 'Exportaciones',
        where: { accion: { equals: 'exportar' } },
      },
      { valor: 'permisos', etiqueta: 'Permisos', where: { accion: { equals: 'permisos' } } },
    ],
    orden: '-createdAt',
    columnas: [
      {
        titulo: 'Fecha',
        celda: { tipo: 'fecha', campo: 'createdAt', hora: true },
        ancho: '150px',
        orden: 'createdAt',
      },
      {
        titulo: 'Acción',
        celda: {
          tipo: 'insignia',
          campo: 'accion',
          valores: {
            creo: { texto: 'Creó', tono: 'ok' },
            edito: { texto: 'Editó', tono: 'off' },
            publico: { texto: 'Publicó', tono: 'ok' },
            oculto: { texto: 'Ocultó', tono: 'off' },
            borro: { texto: 'Borró', tono: 'error' },
            papelera: { texto: 'A la papelera', tono: 'error' },
            restauro: { texto: 'Restauró', tono: 'ok' },
            envio: { texto: 'Envió a revisión', tono: 'aviso' },
            permisos: { texto: 'Cambió permisos', tono: 'aviso' },
            importo: { texto: 'Cargó Excel', tono: 'ok' },
            exportar: { texto: 'Exportó a Excel', tono: 'off' },
          },
        },
        ancho: '150px',
        movil: true,
      },
      {
        titulo: 'Obra o cuenta',
        celda: { tipo: 'titulo', campo: 'obraTitulo', respaldo: 'cuenta', secundario: 'resumen' },
        ancho: 'minmax(0, 1fr)',
        movil: true,
      },
      {
        titulo: 'Quién',
        celda: { tipo: 'texto', campo: 'usuarioNombre' },
        ancho: '160px',
        orden: 'usuarioNombre',
      },
      {
        titulo: 'Decisión',
        celda: {
          tipo: 'insignia',
          campo: 'estado',
          valores: {
            pendiente: { texto: 'Pendiente', tono: 'aviso' },
            aprobada: { texto: 'Aprobada', tono: 'ok' },
            rechazada: { texto: 'Devuelta', tono: 'error' },
            retirada: { texto: 'Retirada', tono: 'off' },
          },
        },
        ancho: '110px',
      },
    ],
  },
  paginas: {
    coleccion: 'paginas',
    titulo: 'Páginas',
    nuevo: '+ Nueva página',
    elegir: 'Elige una página',
    unidad: ['página', 'páginas'],
    ayuda: 'Páginas de texto del sitio, como el aviso de privacidad. Se ven en /<dirección> y en el pie.',
    buscar: { placeholder: 'Título o dirección', campos: ['titulo', 'slug'] },
    filtros: [
      { valor: 'todos', etiqueta: 'Todas' },
      { valor: 'publicadas', etiqueta: 'Publicadas', where: { publicada: { equals: true } } },
      { valor: 'ocultas', etiqueta: 'Sin publicar', where: { publicada: { not_equals: true } } },
    ],
    orden: 'titulo',
    columnas: [
      {
        titulo: 'Página',
        celda: { tipo: 'titulo', campo: 'titulo', secundario: 'slug' },
        ancho: 'minmax(0, 1fr)',
        orden: 'titulo',
        movil: true,
      },
      {
        titulo: 'Estado',
        celda: {
          tipo: 'insignia',
          campo: 'publicada',
          // Se guarda como falso por omisión; true y false son las claves de las de sí/no.
          valores: {
            true: { texto: 'Publicada', tono: 'ok' },
            false: { texto: 'Sin publicar', tono: 'off' },
          },
        },
        ancho: '140px',
        movil: true,
      },
      ACTUALIZADO,
    ],
  },
  consultas: {
    coleccion: 'consultas',
    titulo: 'Consultas',
    elegir: 'Elige una consulta',
    unidad: ['consulta', 'consultas'],
    ayuda:
      'Lo que escriben los visitantes desde Investigación. Llega al correo del acervo si está configurado en Acervos.',
    buscar: {
      placeholder: 'Nombre, correo, acervo u obra',
      campos: ['nombre', 'correo', 'acervoNombre', 'obra'],
    },
    filtros: [
      { valor: 'todos', etiqueta: 'Todas' },
      {
        valor: 'pendientes',
        etiqueta: 'Por atender',
        where: { estado: { not_equals: 'atendida' } },
      },
      {
        valor: 'sinenvio',
        etiqueta: 'Sin correo',
        where: { estado: { in: ['sin-envio', 'fallo'] } },
      },
      { valor: 'atendidas', etiqueta: 'Atendidas', where: { estado: { equals: 'atendida' } } },
    ],
    orden: '-createdAt',
    columnas: [
      {
        titulo: 'Fecha',
        celda: { tipo: 'fecha', campo: 'createdAt', hora: true },
        ancho: '150px',
        orden: 'createdAt',
      },
      {
        titulo: 'Persona',
        celda: { tipo: 'titulo', campo: 'nombre', secundario: 'correo' },
        ancho: 'minmax(0, 1fr)',
        movil: true,
      },
      {
        titulo: 'Acervo',
        celda: { tipo: 'texto', campo: 'acervoNombre' },
        ancho: '220px',
        orden: 'acervoNombre',
      },
      {
        titulo: 'Estado',
        celda: {
          tipo: 'insignia',
          campo: 'estado',
          valores: {
            nueva: { texto: 'Nueva', tono: 'aviso' },
            enviada: { texto: 'Enviada al acervo', tono: 'ok' },
            'sin-envio': { texto: 'Sin correo del acervo', tono: 'aviso' },
            fallo: { texto: 'El correo falló', tono: 'error' },
            atendida: { texto: 'Atendida', tono: 'off' },
          },
        },
        ancho: '170px',
        movil: true,
      },
    ],
  },
}

export type EstadoLista = { q: string; filtro: string; orden: string; pagina: number }

/** Condición de búsqueda y filtro para el API de Payload. */
export function condicion(
  cfg: ConfigLista,
  estado: Pick<EstadoLista, 'q' | 'filtro'>,
): Where | undefined {
  const partes: Where[] = []
  const filtro = cfg.filtros?.find((f) => f.valor === estado.filtro)?.where
  if (filtro) partes.push(filtro)
  const q = estado.q.trim()
  if (q) {
    const o: Where[] = cfg.buscar.campos.map((campo) => ({ [campo]: { like: q } }))
    if (cfg.buscar.normalizar) o.push({ [cfg.buscar.normalizar]: { like: normalizar(q) } })
    partes.push({ or: o })
  }
  if (partes.length === 0) return undefined
  return partes.length === 1 ? partes[0] : { and: partes }
}

/** Parámetros de la consulta a /api/<colección>. */
export function consulta(cfg: ConfigLista, estado: EstadoLista): string {
  return stringify(
    {
      limit: POR_PAGINA,
      page: estado.pagina,
      sort: estado.orden || cfg.orden,
      depth: 0,
      where: condicion(cfg, estado),
    },
    { addQueryPrefix: true },
  )
}

/** Consulta para contar cuántos registros tiene cada filtro (sin búsqueda). */
export function consultaConteo(cfg: ConfigLista, filtro: string): string {
  return stringify({ where: condicion(cfg, { q: '', filtro }) }, { addQueryPrefix: true })
}

/** Siguiente orden al hacer clic en una columna: ascendente, luego descendente. */
export function alternarOrden(actual: string, campo: string): string {
  return actual === campo ? `-${campo}` : campo
}

export function leer(doc: Record<string, unknown>, ruta: string): unknown {
  return ruta
    .split('.')
    .reduce<unknown>(
      (v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined),
      doc,
    )
}

const FECHA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
const FECHA_HORA = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export type Valor = { texto: string; secundario?: string; tono?: Tono }

/** Lo que se muestra en una celda. */
export function valorCelda(doc: Record<string, unknown>, celda: Celda): Valor {
  const v = leer(doc, celda.campo)
  switch (celda.tipo) {
    case 'titulo': {
      const sec = celda.secundario ? leer(doc, celda.secundario) : undefined
      const vacio = (x: unknown) => x == null || x === ''
      const principal = vacio(v) && celda.respaldo ? leer(doc, celda.respaldo) : v
      const texto = vacio(principal) ? 'Sin título' : String(principal)
      return sec == null || sec === '' ? { texto } : { texto, secundario: String(sec) }
    }
    case 'insignia': {
      // En las insignias de sí/no, un valor vacío (registros viejos) cuenta como verdadero:
      // así se guarda por omisión. En las demás, vacío no muestra nada.
      const booleana = 'true' in celda.valores
      if (v == null && !booleana) return { texto: '' }
      const clave = booleana ? String(v !== false) : String(v)
      return celda.valores[clave] ?? { texto: clave, tono: 'off' }
    }
    case 'fecha': {
      if (!v) return { texto: '' }
      const d = new Date(String(v))
      return { texto: Number.isNaN(d.getTime()) ? '' : (celda.hora ? FECHA_HORA : FECHA).format(d) }
    }
    case 'conteo': {
      const n = Array.isArray(v) ? v.length : 0
      return { texto: n === 0 ? '—' : `${n} ${n === 1 ? celda.uno : celda.varios}` }
    }
    default:
      return { texto: v == null ? '' : String(v) }
  }
}

/** "152 autores", "1 audio". */
export function resumen(cfg: ConfigLista, total: number): string {
  return `${total.toLocaleString('es-MX')} ${total === 1 ? cfg.unidad[0] : cfg.unidad[1]}`
}
