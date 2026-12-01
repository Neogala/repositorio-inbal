// Textos del sitio tal como salen de fábrica. Son los valores iniciales del global
// "sitio" y el respaldo del front mientras un campo esté vacío.
import type { Media, Sitio } from '../payload-types'
import { footerNav, mainNav, type FooterLink, type NavLink } from './navigation'

export const TEXTOS_SITIO = {
  portadaCeja: 'Instituto Nacional de Bellas Artes y Literatura',
  portadaLinea1: 'Patrimonio',
  portadaLinea2: 'artístico',
  portadaLinea3: 'de México',
  portadaFraseTitulo: 'Patrimonio en movimiento',
  portadaFraseTexto:
    'Miles de obras de la red de museos del INBAL, catalogadas y abiertas al mundo entero.',

  accesosCeja: 'Explora el repositorio',
  accesosTitulo: 'Recorre las obras',
  curaduriaCeja: 'Curaduría inaugural',
  destacadasCeja: 'Selección curada',
  destacadasTitulo: 'Obras destacadas',
  destacadasEnlace: 'Ver galería completa',
  acervosCeja: 'Del espacio físico al acervo digital',
  acervosTitulo: 'Explora por acervo',
  recursosCeja: 'Para investigadores y público',
  recursosTitulo: 'Recursos para investigación',

  entradaObrasTitulo: 'Obras',
  entradaObrasTexto:
    'Explora el patrimonio artístico nacional a través del acervo digitalizado de los museos del INBAL. Filtra por época, museo o técnica',
  entradaAcervosTitulo: 'Acervos',
  entradaAcervosTexto:
    'Selecciona el acervo para conocer su información, explorar su colección digitalizada y recorrer sus curadurías. Del espacio físico al acervo digital.',
  entradaCuraduriasTitulo: 'Curadurías',
  entradaCuraduriasTexto:
    'Recorridos temáticos comentados por el equipo curatorial del INBAL. Salas sin muros que cruzan épocas y acervos.',

  // Investigación (INBAL-282).
  investigacionTitulo: 'Investigación',
  investigacionTexto:
    'Herramientas para investigadores, estudiantes y público especializado: busca con precisión en todo el acervo, cita obras correctamente y conoce cómo está catalogado y licenciado el repositorio.',
  investigacionEstadoTitulo: 'Estado del repositorio',
  investigacionEstadoTexto: 'Cifras del acervo digitalizado y su cobertura por museo.',
  investigacionEstadoNota:
    'Las cifras se calculan sobre las obras cargadas actualmente en la colección.',
  investigacionLicenciasTitulo: 'Licencias y reutilización',
  investigacionLicenciasTexto:
    'Cómo puedes usar imágenes y metadatos, y cómo dar el crédito adecuado.',
  investigacionLibreTitulo: 'Uso libre',
  investigacionLibreTexto:
    'Obras cuyos derechos patrimoniales han expirado. Imágenes en alta resolución descargables y reutilizables, incluso con fines comerciales, citando la fuente.',
  investigacionReservadosTitulo: 'Uso conforme a política',
  investigacionReservadosTexto:
    'Obras aún protegidas (en México, vida del autor más 100 años). Consulta disponible en línea; la reutilización requiere autorización.',
  investigacionLicenciasNota:
    'Los metadatos del repositorio se publican bajo el estándar CENCROPAM para su reutilización académica. Da crédito con la cita generada en el módulo de Citación.',
  investigacionRecursosTitulo: 'Documentos y enlaces',
  investigacionRecursosTexto: 'Guías, normas y materiales de consulta del repositorio.',
  investigacionContactoTitulo: 'Contacto con curadurías',
  investigacionContactoTexto:
    'Para consultas académicas, solicitudes de uso o para reportar datos y nuevos hallazgos sobre una obra.',
  investigacionContactoPrivacidad:
    'Usaremos tu nombre y tu correo solo para responder esta consulta. El equipo del acervo puede escribirte para darle seguimiento.',

  pieFrase:
    'Preservar, organizar y difundir el patrimonio artístico de México. Un proyecto de la Coordinación de Artes Visuales.',
  pieLegal:
    'Instituto Nacional de Bellas Artes y Literatura · Secretaría de Cultura · Gobierno de México',
} as const

export type TextosSitio = Record<keyof typeof TEXTOS_SITIO, string>

export const MENU_INICIAL = mainNav.map((l) => ({ etiqueta: l.label, enlace: l.href }))

export const PIE_INICIAL = footerNav.map((c) => ({
  titulo: c.title,
  enlaces: c.links.map((l) => ({ etiqueta: l.label, enlace: l.href ?? undefined })),
}))

export type DatosSitio = {
  textos: TextosSitio
  menu: NavLink[]
  pie: { title: string; links: FooterLink[] }[]
  investigacion: {
    imagen: string | null
    enlaces: { etiqueta: string; enlace: string; descripcion: string }[]
  }
  // INBAL-300: la ficha muestra la localización solo si el INBAL lo decide.
  fichaLocalizacion: boolean
}

// Un campo vacío no deja un hueco en el sitio: se usa el texto de fábrica.
export function aDatosSitio(g: Partial<Sitio>): DatosSitio {
  const textos = Object.fromEntries(
    (Object.keys(TEXTOS_SITIO) as (keyof TextosSitio)[]).map((k) => [
      k,
      (g[k] as string | null | undefined)?.trim() || TEXTOS_SITIO[k],
    ]),
  ) as TextosSitio
  const menu = g.menu?.length ? g.menu : MENU_INICIAL
  const pie = g.pieColumnas?.length ? g.pieColumnas : PIE_INICIAL
  return {
    textos,
    menu: menu.map((l) => ({ href: l.enlace, label: l.etiqueta })),
    pie: pie.map((c) => ({
      title: c.titulo,
      links: (c.enlaces ?? []).map((l) => ({ href: l.enlace || null, label: l.etiqueta })),
    })),
    investigacion: {
      imagen:
        g.investigacionImagen && typeof g.investigacionImagen === 'object'
          ? ((g.investigacionImagen as Media).url ?? null)
          : null,
      enlaces: (g.investigacionEnlaces ?? [])
        .filter((l) => l.etiqueta?.trim() && l.enlace?.trim())
        .map((l) => ({
          etiqueta: l.etiqueta.trim(),
          enlace: l.enlace.trim(),
          descripcion: l.descripcion?.trim() ?? '',
        })),
    },
    fichaLocalizacion: g.fichaLocalizacion === true,
  }
}
