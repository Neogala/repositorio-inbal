// INBAL-320: cada ambiente tiene su propio panel, su base, su Storage y su sitio. Lo
// que se publica en el panel de pruebas solo se ve en el sitio de pruebas. El panel lo
// dice con una franja (components/admin/AvisoAmbiente.tsx) y los enlaces "Vista previa"
// y "Ver en el sitio" son relativos: siempre abren el sitio del mismo ambiente.
//
// El ambiente sale de las variables de sistema de Vercel, que no hay que definir:
//   VERCEL_TARGET_ENV = 'production' en producción (rama main) y 'dev' en el ambiente
//   personalizado de pruebas (rama develop); VERCEL_ENV como respaldo. Fuera de Vercel
//   (local y CI) no existen: ambiente local.
// SITIO_PUBLICO_URL (opcional) es la dirección del sitio público que se nombra desde el
// panel de pruebas; por omisión, la de producción en Vercel.

export type ClaveAmbiente = 'produccion' | 'pruebas' | 'local'

export type Ambiente = {
  clave: ClaveAmbiente
  nombre: string
  // Dominio del sitio que alimenta este panel (sin https://).
  sitio: string
  // Dominio del sitio público (producción).
  sitioPublico: string
  aviso: string
}

type Variables = Record<string, string | undefined>

export const SITIO_PUBLICO_POR_OMISION = 'https://coleccion-inbal.vercel.app'

// Dominio de una URL ('https://a.b/x' -> 'a.b'); si no es URL, el texto tal cual.
export function dominio(url: string | undefined): string {
  const texto = (url ?? '').trim()
  if (!texto) return ''
  if (/^https?:\/\//i.test(texto)) {
    try {
      return new URL(texto).host
    } catch {
      // Cae al recorte de abajo.
    }
  }
  return texto.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '')
}

export function claveAmbiente(env: Variables = process.env): ClaveAmbiente {
  const vercel = (env.VERCEL_TARGET_ENV || env.VERCEL_ENV || '').trim().toLowerCase()
  if (vercel === 'production') return 'produccion'
  // 'dev' (ambiente personalizado), 'preview' o cualquier otro despliegue de Vercel.
  if (vercel) return 'pruebas'
  return 'local'
}

export function ambienteActual(env: Variables = process.env): Ambiente {
  const clave = claveAmbiente(env)
  const sitio = dominio(env.NEXT_PUBLIC_SITE_URL) || 'localhost:3000'
  const sitioPublico = dominio(env.SITIO_PUBLICO_URL) || dominio(SITIO_PUBLICO_POR_OMISION)
  if (clave === 'produccion') {
    return {
      clave,
      nombre: 'Sitio público',
      sitio,
      sitioPublico,
      aviso: `Lo que publiques aquí se ve en ${sitio}.`,
    }
  }
  if (clave === 'pruebas') {
    return {
      clave,
      nombre: 'Ambiente de pruebas',
      sitio,
      sitioPublico,
      aviso: `Los cambios solo se ven en ${sitio}. El sitio público (${sitioPublico}) tiene su propio panel y su propia base.`,
    }
  }
  return {
    clave,
    nombre: 'Ambiente local',
    sitio,
    sitioPublico,
    aviso: `Los cambios solo se ven en ${sitio}.`,
  }
}

// Texto de los enlaces del panel que abren el sitio ("Vista previa", "Ver en el sitio").
export function destinoEnlace(env: Variables = process.env): string {
  const { clave, sitio } = ambienteActual(env)
  if (clave === 'pruebas') return `${sitio} (pruebas)`
  return sitio
}

// Rutas de vista previa: relativas, para que abran el sitio del mismo ambiente que el
// panel (y la sesión del panel sirva para ver una obra oculta). Reciben la clave pública de
// la obra: su No. SIGROPAM o, si no tiene, su No. de Pago en Especie (INBAL-330).
export function rutaVistaPreviaObra(clave: unknown): string | null {
  if (clave == null || clave === '') return null
  return `/vista-previa?clave=${encodeURIComponent(String(clave))}`
}

export function rutaContenido(seccion: 'acervos' | 'curadurias', slug: unknown): string | null {
  return typeof slug === 'string' && slug ? `/${seccion}/${slug}` : null
}
