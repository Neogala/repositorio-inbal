// INBAL-345: datos estructurados (schema.org en JSON-LD) de la ficha, los acervos y las
// curadurías. Puro, sin base: las páginas pasan lo que ya consultaron.

type Nodo = Record<string, unknown>

export const NOMBRE_SITIO = 'Colección Digital INBAL'

// JSON listo para ir dentro de <script type="application/ld+json">. JSON.stringify no escapa
// '<', así que un título con '</script>' cerraría la etiqueta: se escapan <, > y & como
// <..., que siguen siendo el mismo texto para quien lee el JSON. U+2028 y U+2029 rompen
// algunos intérpretes de JavaScript aunque el JSON sea válido.
export function serializarJsonLd(datos: unknown): string {
  return JSON.stringify(datos)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

// Quita campos vacíos para no publicar "", null ni listas vacías.
function limpio(n: Nodo): Nodo {
  return Object.fromEntries(
    Object.entries(n).filter(
      ([, v]) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0),
    ),
  )
}

const absoluta = (src: string, sitio: string) => new URL(src, `${sitio}/`).href

// Nombres que no son una persona: no se publican como creator.
const SIN_AUTOR = /^(sin autor|autor no identificado|autor sin identificar|an[oó]nim[oa]s?)$/i

// "Izquierdo, María" -> "María Izquierdo": schema.org espera el nombre en orden natural.
export function nombreNatural(autor: string): string {
  const partes = autor.split(',').map((p) => p.trim())
  return partes.length === 2 && partes[0] && partes[1] ? `${partes[1]} ${partes[0]}` : autor.trim()
}

// "1900-1990" o "1949-": solo los años claros. "activo en el siglo XX", "ca. 1900" y demás
// variantes del catálogo no se interpretan.
export function vidaAutor(vida: string | null | undefined): { nacimiento?: string; muerte?: string } {
  const m = /^\s*(\d{4})\s*-\s*(\d{4})?\s*$/.exec(vida ?? '')
  if (!m) return {}
  const [, n, d] = m
  if (d && Number(d) < Number(n)) return {}
  return d ? { nacimiento: n, muerte: d } : { nacimiento: n }
}

export function autoresJsonLd(autor: string | null | undefined, vida: string | null | undefined): Nodo[] {
  const nombres = (autor ?? '')
    .split(';')
    .map((a) => a.trim())
    .filter((a) => a && !SIN_AUTOR.test(a))
  // La vida del autor solo es clara si hay uno.
  const { nacimiento, muerte } = nombres.length === 1 ? vidaAutor(vida) : {}
  return nombres.map((a) =>
    limpio({ '@type': 'Person', name: nombreNatural(a), birthDate: nacimiento, deathDate: muerte }),
  )
}

// Año como fecha ISO (cuatro dígitos) o, con un rango claro, 'inicio/fin' (intervalo ISO 8601,
// como pide la tarjeta). Una fecha aproximada ("ca. 1920") o un año imposible no se publica.
export function fechaCreacion(
  obra: { anioInicio?: number | null; anioFin?: number | null; fechaAproximada?: boolean | null },
  hoy = new Date(),
): string | null {
  const { anioInicio: a, anioFin: b, fechaAproximada } = obra
  const valido = (n: number) => Number.isInteger(n) && n >= 1 && n <= hoy.getFullYear()
  if (fechaAproximada || a == null || !valido(a)) return null
  const iso = (n: number) => String(n).padStart(4, '0')
  if (b == null || b === a) return iso(a)
  return valido(b) && b > a ? `${iso(a)}/${iso(b)}` : null
}

const medida = (cm: number | null | undefined) =>
  typeof cm === 'number' && cm > 0
    ? { '@type': 'QuantitativeValue', value: cm, unitCode: 'CMT', unitText: 'cm' }
    : null

const INBAL = { '@type': 'GovernmentOrganization', name: 'Instituto Nacional de Bellas Artes y Literatura' }

// El sitio como nodo único: las demás páginas lo nombran por su @id.
const idSitio = (sitio: string) => `${sitio}/#sitio`
const refSitio = (sitio: string) => ({ '@type': 'WebSite', '@id': idSitio(sitio) })

// Derechos con los que la imagen se puede publicar en los datos estructurados (la tarjeta pide
// solo autorizada o libre; "por confirmar" se ve en la ficha, pero no se anuncia a buscadores).
const DERECHOS_CON_IMAGEN = ['libre', 'autorizada']

export type ObraJsonLd = {
  url: string
  titulo: string
  autor?: string | null
  autorVida?: string | null
  descripcion?: string | null
  anioInicio?: number | null
  anioFin?: number | null
  fechaAproximada?: boolean | null
  disciplina?: string | null
  tecnica?: string | null
  altoCm?: number | null
  anchoCm?: number | null
  profundidadCm?: number | null
  // No. SIGROPAM o, si no tiene, No. de Pago en Especie (lib/clave-obra).
  identificador: { etiqueta: string; valor: string }
  derechos?: string | null
  // Texto de la licencia que ya muestra la ficha ("Uso autorizado por el INBAL").
  textoDerechos?: string | null
  // Ya filtrada por la regla del sitio (imagenDe en lib/obras): null si no se puede mostrar.
  imagen: { src: string } | null
  museo: { nombre: string; url?: string | null } | null
}

export function jsonLdObra(o: ObraJsonLd, sitio: string): Nodo {
  const creadores = autoresJsonLd(o.autor, o.autorVida)
  const conImagen = o.imagen && DERECHOS_CON_IMAGEN.includes(o.derechos ?? '')
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'VisualArtwork',
    '@id': `${o.url}#obra`,
    url: o.url,
    name: o.titulo,
    description: o.descripcion?.trim(),
    identifier: {
      '@type': 'PropertyValue',
      propertyID: o.identificador.etiqueta,
      value: o.identificador.valor,
    },
    creator: creadores.length > 1 ? creadores : creadores[0],
    dateCreated: fechaCreacion(o),
    artform: o.disciplina,
    artMedium: o.tecnica,
    height: medida(o.altoCm),
    width: medida(o.anchoCm),
    depth: medida(o.profundidadCm),
    image: conImagen ? absoluta(o.imagen!.src, sitio) : undefined,
    // La política de uso vive en Investigación (sección Licencias).
    license: o.derechos ? `${sitio}/investigacion#licencias` : undefined,
    copyrightNotice: o.textoDerechos,
    // El museo que la resguarda; la colección digital es el sitio que la publica.
    holdingArchive: o.museo
      ? limpio({
          '@type': 'Museum',
          name: o.museo.nombre,
          url: o.museo.url ?? undefined,
          parentOrganization: INBAL,
        })
      : undefined,
    isPartOf: refSitio(sitio),
    inLanguage: 'es-MX',
  })
}

// Migas de pan: las mismas que se ven en la página. La última (la página actual) va sin item.
export function jsonLdMigas(migas: { nombre: string; ruta?: string }[], sitio: string): Nodo {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: migas.map((m, i) =>
      limpio({
        '@type': 'ListItem',
        position: i + 1,
        name: m.nombre,
        item: m.ruta != null ? `${sitio}${m.ruta}` : undefined,
      }),
    ),
  }
}

// Inicio: el sitio con su buscador (el cuadro de búsqueda de Google lleva a /obras?q=).
export function jsonLdSitio(sitio: string): Nodo {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': idSitio(sitio),
    name: NOMBRE_SITIO,
    url: `${sitio}/`,
    inLanguage: 'es-MX',
    publisher: INBAL,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${sitio}/obras?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  }
}

// /obras: listado dinámico, sin hasPart.
export function jsonLdListadoObras(sitio: string, descripcion: string): Nodo {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${sitio}/obras#pagina`,
    url: `${sitio}/obras`,
    name: 'Obras',
    description: descripcion,
    isPartOf: refSitio(sitio),
    inLanguage: 'es-MX',
  }
}

export type AcervoJsonLd = {
  url: string
  nombre: string
  semblanza?: string | null
  direccion?: string | null
  sitioWeb?: string | null
  imagen?: string | null
}

// La página del acervo es una CollectionPage sobre el museo.
export function jsonLdAcervo(a: AcervoJsonLd, sitio: string): Nodo {
  const web = a.sitioWeb?.trim()
  const descripcion = a.semblanza?.trim()
  const imagen = a.imagen ? absoluta(a.imagen, sitio) : undefined
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${a.url}#pagina`,
    url: a.url,
    name: a.nombre,
    description: descripcion,
    image: imagen,
    about: limpio({
      '@type': 'Museum',
      '@id': `${a.url}#museo`,
      name: a.nombre,
      description: descripcion,
      // La dirección se captura como texto libre: no se intenta partir en calle y ciudad.
      address: a.direccion?.trim(),
      sameAs: web && /^https?:\/\//i.test(web) ? web : undefined,
      image: imagen,
      parentOrganization: INBAL,
    }),
    isPartOf: refSitio(sitio),
    inLanguage: 'es-MX',
  })
}

export type CuraduriaJsonLd = {
  url: string
  titulo: string
  subtitulo?: string | null
  texto?: string | null
  curador?: string | null
  imagen?: string | null
  // Obras publicadas del recorrido, con su ficha.
  obras?: { titulo: string; url: string }[]
}

export function jsonLdCuraduria(c: CuraduriaJsonLd, sitio: string): Nodo {
  const curador = c.curador?.trim()
  // "Curaduría INBAL" es el equipo, no una persona.
  const tipo = curador && /inbal|curadur/i.test(curador) ? 'Organization' : 'Person'
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${c.url}#recorrido`,
    url: c.url,
    name: c.titulo,
    headline: c.subtitulo?.trim(),
    description: c.texto?.trim() || c.subtitulo?.trim(),
    author: curador ? { '@type': tipo, name: curador } : undefined,
    image: c.imagen ? absoluta(c.imagen, sitio) : undefined,
    hasPart: (c.obras ?? []).map((o) => ({
      '@type': 'VisualArtwork',
      '@id': `${o.url}#obra`,
      name: o.titulo,
      url: o.url,
    })),
    isPartOf: refSitio(sitio),
    inLanguage: 'es-MX',
  })
}
