import { describe, expect, it, vi } from 'vitest'

import { armarCorreo, enviarConResend } from '@/lib/contacto'
import { correoRecuperar } from '@/lib/correo-panel'
import { COLORES_CORREO, plantillaCorreo, textoConSaltos } from '@/lib/plantilla-correo'

// Correos con la identidad del INBAL (INBAL-90 e INBAL-309).
describe('plantillaCorreo', () => {
  it('lleva la banda verde, el nombre del instituto y el botón', () => {
    const html = plantillaCorreo({
      avance: 'Avance',
      titulo: 'Título',
      parrafos: ['Uno'],
      boton: { texto: 'Abrir', url: 'https://sitio.mx/a?b=1&c=2' },
      pie: 'Pie',
    })
    expect(html).toContain(COLORES_CORREO.verde)
    expect(html).toContain('Colección digital')
    expect(html).toContain('Instituto Nacional de Bellas Artes y Literatura')
    expect(html).toContain('href="https://sitio.mx/a?b=1&amp;c=2"')
  })

  it('escapa lo que escribe quien manda una consulta y respeta sus saltos de línea', () => {
    expect(textoConSaltos('<b>hola</b>\nadiós')).toBe('&lt;b&gt;hola&lt;/b&gt;<br>adiós')
    const c = armarCorreo(
      {
        nombre: 'Ana <script>',
        correo: 'ana@ejemplo.mx',
        acervo: 'munal',
        obra: '13154',
        mensaje: 'Línea 1\n<img src=x onerror=alert(1)>',
        privacidad: true,
      } as never,
      'Museo Nacional de Arte',
      'https://sitio.mx',
      7,
    )
    expect(c.html).toContain('Ana &lt;script&gt;')
    expect(c.html).not.toContain('<img src=x')
    expect(c.html).toContain('Línea 1<br>')
    expect(c.html).toContain('https://sitio.mx/admin/collections/consultas/7')
    expect(c.html).toContain('Obra o No. SIGROPAM')
  })

  it('el correo de recuperar contraseña usa la plantilla', () => {
    const html = correoRecuperar('https://sitio.mx', 't0k', 'Vania')
    expect(html).toContain(COLORES_CORREO.verde)
    expect(html).toContain('Elegir una contraseña nueva')
  })

  it('Resend recibe el texto y el HTML', async () => {
    const pedir = vi.fn(async () => new Response('{}', { status: 200 }))
    await enviarConResend(
      {
        apiKey: 'k',
        remitente: 'Colección <c@d.mx>',
        destino: 'a@d.mx',
        responderA: 'ana@ejemplo.mx',
        correo: { asunto: 'A', texto: 'T', html: '<p>H</p>' },
      },
      pedir as unknown as typeof fetch,
    )
    const cuerpo = JSON.parse((pedir.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(cuerpo).toMatchObject({ text: 'T', html: '<p>H</p>' })
  })
})
