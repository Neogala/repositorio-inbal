import { describe, expect, it } from 'vitest'

import {
  ASUNTO_RECUPERAR,
  configuracionCorreo,
  correoRecuperar,
  leerRemitente,
} from '@/lib/correo-panel'

// INBAL-90: el panel manda el correo de recuperar contraseña por Resend.
describe('leerRemitente', () => {
  it('acepta "Nombre <correo>" y solo el correo', () => {
    expect(leerRemitente('Colección INBAL <avisos@inbal.gob.mx>')).toEqual({
      direccion: 'avisos@inbal.gob.mx',
      nombre: 'Colección INBAL',
    })
    expect(leerRemitente('"Acervo INBAL" <a@b.mx>')).toEqual({
      direccion: 'a@b.mx',
      nombre: 'Acervo INBAL',
    })
    expect(leerRemitente(' avisos@inbal.gob.mx ')).toEqual({
      direccion: 'avisos@inbal.gob.mx',
      nombre: 'Colección INBAL',
    })
  })

  it('sin un correo válido no hay remitente', () => {
    expect(leerRemitente('')).toBeNull()
    expect(leerRemitente(undefined)).toBeNull()
    expect(leerRemitente('Colección INBAL')).toBeNull()
    expect(leerRemitente('INBAL <sin-arroba>')).toBeNull()
  })
})

describe('configuracionCorreo', () => {
  it('necesita la clave y el remitente', () => {
    const remitente = 'Colección INBAL <avisos@inbal.gob.mx>'
    expect(configuracionCorreo({ RESEND_API_KEY: 're_x', CONTACTO_REMITENTE: remitente })).toEqual({
      apiKey: 're_x',
      remitente: { direccion: 'avisos@inbal.gob.mx', nombre: 'Colección INBAL' },
    })
    expect(configuracionCorreo({ CONTACTO_REMITENTE: remitente })).toBeNull()
    expect(configuracionCorreo({ RESEND_API_KEY: ' ', CONTACTO_REMITENTE: remitente })).toBeNull()
    expect(configuracionCorreo({ RESEND_API_KEY: 're_x' })).toBeNull()
  })
})

describe('correoRecuperar', () => {
  it('lleva la liga del ambiente a la pantalla para elegir otra contraseña', () => {
    const html = correoRecuperar('https://coleccion-inbal.vercel.app/', 'abc123', 'Vania')
    expect(html).toContain('href="https://coleccion-inbal.vercel.app/admin/reset/abc123"')
    expect(html).toContain('Hola, Vania:')
    expect(html).toContain('vence en una hora')
    expect(ASUNTO_RECUPERAR).toMatch(/contraseña/)
  })

  it('escapa el nombre y codifica el token', () => {
    const html = correoRecuperar('http://localhost:3000', 'a/b c', '<script>x</script>')
    expect(html).not.toContain('<script>x')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('/admin/reset/a%2Fb%20c')
    expect(correoRecuperar('http://localhost:3000', 't')).toContain('Hola:')
  })
})
