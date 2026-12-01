// Rutas que verifica Vercel BotID: las que un bot usaría para adivinar contraseñas,
// llenar el buzón de consultas o descargar la colección completa. El navegador agrega
// la prueba de que hay una persona (instrumentation-client.ts) y el servidor la revisa
// (lib/botid.ts). Una ruta revisada en el servidor tiene que estar aquí: si no, el
// navegador no manda la prueba y la petición sale como bot.
export const RUTAS_BOTID = [
  { path: '/api/users/login', method: 'POST' },
  { path: '/api/users/forgot-password', method: 'POST' },
  { path: '/api/consultas/enviar', method: 'POST' },
  { path: '/investigacion/exportar', method: 'GET' },
] as const
