import { withPayload } from '@payloadcms/next/withPayload'
import { withBotId } from 'botid/next/config'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// Encabezados de seguridad para todo el sitio y el panel. La CSP se aplica solo en las
// compilaciones de producción: en desarrollo Next necesita eval y su propio websocket, y
// ahí va en modo informe. Lleva 'unsafe-inline' porque el panel de Payload usa scripts y
// estilos en línea. tests/e2e/csp.e2e.spec.ts recorre el sitio y el panel buscando bloqueos.
const origenStorage =
  process.env.S3_BUCKET && process.env.S3_ENDPOINT ? new URL(process.env.S3_ENDPOINT).origin : ''

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // Videos de las obras (ligas de YouTube o Vimeo capturadas en el panel).
  'frame-src https://www.youtube-nocookie.com https://player.vimeo.com',
  // Sentry manda los errores del navegador a su servicio.
  `connect-src 'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io ${origenStorage}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const ENCABEZADOS_SEGURIDAD = [
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key:
      process.env.NODE_ENV === 'production'
        ? 'Content-Security-Policy'
        : 'Content-Security-Policy-Report-Only',
    value: CSP,
  },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

const nextConfig: NextConfig = {
  agentRules: false,
  // Sin "X-Powered-By": no anuncia el framework (withPayload lo respeta).
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: ENCABEZADOS_SEGURIDAD }],
  // Solo la imagen de Docker usa la salida standalone (ver Dockerfile); en Vercel y con
  // `next start` no hace falta.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  images: {
    // AVIF pesa ~20-30% menos que WebP; Next cae a WebP si el navegador no lo acepta.
    formats: ['image/avif', 'image/webp'],
    // 80 para los recorridos con zoom y 85 para la imagen original de la ficha.
    qualities: [75, 80, 85],
    // Un día: con 60 s casi cada visita volvía a optimizar las imágenes (~2 s cada una).
    // Si una imagen pasa a privada, sus copias se borran (hooks/privacidad-media.ts).
    minimumCacheTTL: 86400,
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
      {
        pathname: '/img/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

const conPayload = withPayload(nextConfig, { devBundleServerPackages: false })

// withPayload agrega a todas las rutas Accept-CH y Critical-CH (tema claro u oscuro
// del panel). Critical-CH obliga al navegador a repetir la primera petición de cada
// página: ~600 ms en 4G. El sitio público no lo necesita, así que solo va en /admin.
const encabezadosPayload = conPayload.headers
const esDeTema = (h: { headers: { key: string }[] }) =>
  h.headers.some((x) => x.key === 'Critical-CH')
conPayload.headers = async () =>
  (await encabezadosPayload!()).map((h) =>
    h.source === '/:path*' && esDeTema(h) ? { ...h, source: '/admin/:path*' } : h,
  )

// Vercel BotID (lib/botid.ts): agrega las reescrituras de su script y de su verificación,
// que se sirven desde el mismo dominio y así caben en la CSP ('self').
export default withBotId(conPayload)
