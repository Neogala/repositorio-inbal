import { checkBotId } from 'botid/server'

// ¿La petición viene de un bot? Lo decide Vercel BotID (modo básico) con la prueba que
// agrega el navegador en las rutas de lib/botid-rutas.ts.
//
// Solo en Vercel: fuera (local, CI, Docker) BotID no tiene con qué verificar y el
// navegador tampoco carga su script. Si el servicio de BotID falla, la petición pasa:
// dejar fuera del panel a quien sí es persona es peor que un bot más, y el firewall de
// Vercel limita igual las peticiones por IP en estas rutas.
export async function esBot(): Promise<boolean> {
  if (!process.env.VERCEL) return false
  try {
    return (await checkBotId()).isBot
  } catch (error) {
    console.error('BotID no pudo verificar la petición', {
      mensaje: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

export const MENSAJE_BOT =
  'No pudimos confirmar que la petición venga de un navegador. Recarga la página e intenta de nuevo.'
