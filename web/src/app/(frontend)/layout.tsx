import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import type { Metadata, Viewport } from 'next'
import { Fraunces, Noto_Sans } from 'next/font/google'
import React from 'react'

import { SiteFooter } from '@/components/SiteFooter/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader/SiteHeader'
import { sitioIndexable } from '@/lib/buscadores'
import { paginasDelSitio } from '@/lib/paginas'
import { obtenerSitio } from '@/lib/sitio'
import { TintesSafari } from '@/components/TintesSafari/TintesSafari'
import { EsqueletoImagenes } from '@/components/EsqueletoImagenes'
import './styles.css'

const fraunces = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  variable: '--font-fraunces',
  display: 'swap',
})

const notoSans = Noto_Sans({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-noto-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: {
    default: 'Colección Digital INBAL',
    template: '%s · Colección Digital INBAL',
  },
  description:
    'Preservar, organizar y difundir el patrimonio artístico de México. Obras de los museos del Instituto Nacional de Bellas Artes y Literatura.',
  openGraph: { siteName: 'Colección Digital INBAL', locale: 'es_MX', type: 'website' },
  robots: sitioIndexable() ? undefined : { index: false, follow: false },
}

// Hasta el borde de abajo: Chrome en Android ya no pone la franja blanca sobre la barra del
// sistema y la portada se ve detrás. Lo que va pegado abajo suma env(safe-area-inset-bottom).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const [sitio, paginas] = await Promise.all([obtenerSitio(), paginasDelSitio()])

  return (
    <html lang="es" className={`${fraunces.variable} ${notoSans.variable}`}>
      <body>
        <a className="saltar-contenido" href="#contenido">
          Saltar al contenido
        </a>
        <SiteHeader menu={sitio.menu} />
        <main id="contenido" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter sitio={sitio} paginas={paginas} />
        <TintesSafari />
        <EsqueletoImagenes />
        {/* Visitas y velocidad real del sitio público en Vercel (sin cookies). */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
