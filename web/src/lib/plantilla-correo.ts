// Plantilla de los correos del sitio y del panel con la identidad del INBAL (INBAL-90 e
// INBAL-309): banda verde con "INBAL | Colección digital", texto sobre papel y pie
// institucional. HTML de tablas con estilos en línea, que es lo que respetan Gmail, Outlook
// y Apple Mail. El logo va como texto: las imágenes del sitio están detrás de la protección
// de Vercel y el cliente de correo no las podría cargar.

export const COLORES_CORREO = {
  verde: '#1e5b4f',
  arena: '#dbd3b6',
  tinta: '#211a1c',
  papel: '#faf7f2',
  linea: '#e8e3da',
  gris: '#5d6b63',
} as const

const C = COLORES_CORREO
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = 'Arial, Helvetica, sans-serif'

export function escaparHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
}

/** Texto de quien escribe (puede traer saltos de línea): escapado y con <br>. */
export const textoConSaltos = (s: string) => escaparHtml(s).replace(/\r?\n/g, '<br>')

export type ContenidoCorreo = {
  /** Texto que algunos clientes muestran junto al asunto en la bandeja. */
  avance: string
  titulo: string
  /** Párrafos en HTML ya escapado. */
  parrafos: string[]
  boton?: { texto: string; url: string }
  /** Datos en pares etiqueta y valor (valor en HTML ya escapado). */
  datos?: [string, string][]
  /** Nota final en letra pequeña (HTML ya escapado). */
  nota?: string
  /** Leyenda del pie, debajo del nombre del instituto. */
  pie: string
}

export function plantillaCorreo(c: ContenidoCorreo): string {
  const parrafos = c.parrafos
    .map(
      (p) =>
        `<p style="margin: 0 0 16px; font-family: ${SANS}; font-size: 15px; line-height: 1.6; color: ${C.tinta};">${p}</p>`,
    )
    .join('')
  const datos = c.datos?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 4px 0 20px; border-top: 1px solid ${C.linea};">${c.datos
        .map(
          ([k, v]) =>
            `<tr><td style="padding: 10px 12px 10px 0; border-bottom: 1px solid ${C.linea}; font-family: ${SANS}; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: ${C.gris}; vertical-align: top; white-space: nowrap;">${escaparHtml(k)}</td><td style="padding: 10px 0; border-bottom: 1px solid ${C.linea}; font-family: ${SANS}; font-size: 15px; line-height: 1.5; color: ${C.tinta};">${v}</td></tr>`,
        )
        .join('')}</table>`
    : ''
  const boton = c.boton
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin: 8px 0 24px;"><tr><td style="border-radius: 50px; background: ${C.verde};"><a href="${escaparHtml(c.boton.url)}" style="display: inline-block; padding: 13px 28px; font-family: ${SANS}; font-size: 14px; font-weight: bold; letter-spacing: 0.04em; color: #ffffff; text-decoration: none; border-radius: 50px;">${escaparHtml(c.boton.texto)}</a></td></tr></table>`
    : ''
  const nota = c.nota
    ? `<p style="margin: 8px 0 0; font-family: ${SANS}; font-size: 13px; line-height: 1.5; color: ${C.gris};">${c.nota}</p>`
    : ''
  return `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaparHtml(c.titulo)}</title></head>
<body style="margin: 0; padding: 0; background: ${C.papel};">
<div style="display: none; max-height: 0; overflow: hidden;">${escaparHtml(c.avance)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: ${C.papel};">
<tr><td align="center" style="padding: 32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background: #ffffff; border: 1px solid ${C.linea}; border-radius: 16px; overflow: hidden;">
<tr><td style="background: ${C.verde}; padding: 22px 32px; border-bottom: 4px solid ${C.arena};">
<span style="font-family: ${SERIF}; font-size: 26px; font-weight: bold; letter-spacing: 0.02em; color: #ffffff;">INBAL</span>
<span style="font-family: ${SERIF}; font-size: 22px; color: ${C.arena};">&nbsp;|&nbsp;</span>
<span style="font-family: ${SERIF}; font-size: 20px; font-style: italic; color: #ffffff;">Colección digital</span>
</td></tr>
<tr><td style="padding: 32px 32px 28px;">
<h1 style="margin: 0 0 20px; font-family: ${SERIF}; font-size: 24px; font-weight: normal; line-height: 1.3; color: ${C.tinta};">${escaparHtml(c.titulo)}</h1>
${parrafos}${datos}${boton}${nota}
</td></tr>
<tr><td style="padding: 18px 32px; background: ${C.papel}; border-top: 1px solid ${C.linea};">
<p style="margin: 0; font-family: ${SANS}; font-size: 12px; line-height: 1.5; color: ${C.gris};">Instituto Nacional de Bellas Artes y Literatura<br>${c.pie}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}
