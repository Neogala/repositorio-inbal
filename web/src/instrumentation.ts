import * as Sentry from '@sentry/nextjs'

// Monitoreo de errores del servidor con Sentry. Solo se activa con SENTRY_DSN; sin
// esa variable (desarrollo, pruebas) no hace nada.
export async function register() {
  if (!process.env.SENTRY_DSN) return
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    // Muestreo bajo de rendimiento: el sitio es de consulta y el plan gratuito es limitado.
    tracesSampleRate: 0.1,
  })
}

// Errores de render, rutas y server actions.
export const onRequestError = Sentry.captureRequestError
