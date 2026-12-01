import * as Sentry from '@sentry/nextjs'
import { initBotId } from 'botid/client/core'

import { RUTAS_BOTID } from '@/lib/botid-rutas'

// Errores del navegador. Solo con NEXT_PUBLIC_SENTRY_DSN (se incluye al compilar).
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    tracesSampleRate: 0.1,
  })
}

// Vercel BotID en el inicio de sesión, el formulario de contacto y la exportación
// (lib/botid-rutas.ts). Solo en Vercel (Vercel define NEXT_PUBLIC_VERCEL_ENV al compilar):
// en local y en CI el servidor no lo revisa y el script de la prueba no existe.
if (process.env.NEXT_PUBLIC_VERCEL_ENV) {
  initBotId({ protect: [...RUTAS_BOTID] })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
