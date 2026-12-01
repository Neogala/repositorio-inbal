import { describe, expect, it, vi } from 'vitest'

import {
  armarCorreo,
  enviarConResend,
  LIMITES_CONTACTO,
  pareceAutomatico,
  validarContacto,
} from '@/lib/contacto'

const valido = {
  nombre: '  Ana   López ',
  correo: 'Ana@Ejemplo.MX',
  acervo: 'munal',
  obra: '13154',
  mensaje: 'Quisiera consultar la ficha de esta obra.',
  privacidad: true,
}

describe('validarContacto (INBAL-309)', () => {
  it('acepta una consulta completa y limpia los datos', () => {
    const r = validarContacto(valido, ['munal', 'mam'])
    expect(r).toEqual({
      ok: true,
      datos: {
        nombre: 'Ana López',
        correo: 'ana@ejemplo.mx',
        acervo: 'munal',
        obra: '13154',
        mensaje: 'Quisiera consultar la ficha de esta obra.',
      },
    })
  })

  it('señala cada campo con su motivo', () => {
    const r = validarContacto({ correo: 'sin-arroba', acervo: 'otro', mensaje: 'corto' }, ['munal'])
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(Object.keys(r.errores).sort()).toEqual(
      ['acervo', 'correo', 'mensaje', 'nombre', 'privacidad'].sort(),
    )
    expect(r.errores.acervo).toMatch(/de la lista/)
    expect(r.errores.correo).toMatch(/nombre@dominio/)
    expect(r.errores.mensaje).toMatch(/un poco más/)
  })

  it('pide acervo y mensaje cuando faltan y respeta los límites', () => {
    const r = validarContacto(
      {
        ...valido,
        acervo: '',
        mensaje: '',
        nombre: 'x'.repeat(LIMITES_CONTACTO.nombre + 1),
        obra: 'o'.repeat(LIMITES_CONTACTO.obra + 1),
      },
      ['munal'],
    )
    if (r.ok) throw new Error('debía fallar')
    expect(r.errores.acervo).toMatch(/Elige el acervo/)
    expect(r.errores.mensaje).toMatch(/Escribe tu consulta/)
    expect(r.errores.nombre).toMatch(/máximo/)
    expect(r.errores.obra).toMatch(/máximo/)
    const largo = validarContacto(
      { ...valido, mensaje: 'm'.repeat(LIMITES_CONTACTO.mensaje + 1) },
      ['munal'],
    )
    expect(!largo.ok && largo.errores.mensaje).toMatch(/máximo/)
  })

  it('no acepta valores que no son texto ni caracteres de control en una línea', () => {
    const r = validarContacto({ ...valido, nombre: 'Ana\u0000\nLópez', correo: 42 }, ['munal'])
    if (r.ok) throw new Error('debía fallar')
    expect(r.errores.correo).toBeDefined()
    const ok = validarContacto({ ...valido, nombre: 'Ana\u0000\nLópez' }, ['munal'])
    expect(ok.ok && ok.datos.nombre).toBe('Ana López')
  })
})

describe('pareceAutomatico', () => {
  const ahora = 1_000_000_000
  it('una persona que tardó unos segundos no lo parece', () => {
    expect(pareceAutomatico({ abierto: ahora - 10_000 }, ahora)).toBe(false)
  })
  it('campo trampa lleno, demasiado rápido, sin hora o con hora imposible', () => {
    expect(pareceAutomatico({ abierto: ahora - 10_000, sitio: 'http://x' }, ahora)).toBe(true)
    expect(pareceAutomatico({ abierto: ahora - 500 }, ahora)).toBe(true)
    expect(pareceAutomatico({}, ahora)).toBe(true)
    expect(pareceAutomatico({ abierto: ahora - 2 * 24 * 3600 * 1000 }, ahora)).toBe(true)
  })
})

describe('correo', () => {
  const datos = {
    nombre: 'Ana',
    correo: 'ana@ejemplo.mx',
    acervo: 'munal',
    obra: '',
    mensaje: 'Hola',
  }
  it('arma asunto y texto con la liga al panel', () => {
    const c = armarCorreo(datos, 'Museo Nacional de Arte', 'https://sitio.mx', 7)
    expect(c.asunto).toBe('Consulta de investigación: Museo Nacional de Arte')
    expect(c.texto).toContain('Correo: ana@ejemplo.mx')
    expect(c.texto).not.toContain('SIGROPAM')
    expect(c.texto).toContain('https://sitio.mx/admin/collections/consultas/7')
    expect(armarCorreo({ ...datos, obra: '13154' }, 'X', '', 1).texto).toContain('SIGROPAM: 13154')
  })

  it('envía por Resend a varios destinos con respuesta a quien escribe', async () => {
    const pedir = vi.fn(async () => new Response('{}', { status: 200 }))
    const r = await enviarConResend(
      {
        apiKey: 'k',
        remitente: 'Colección <c@d.mx>',
        destino: 'a@d.mx, b@d.mx',
        responderA: 'ana@ejemplo.mx',
        correo: { asunto: 'A', texto: 'T' },
      },
      pedir as unknown as typeof fetch,
    )
    expect(r).toBeNull()
    const [, init] = pedir.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toMatchObject({
      to: ['a@d.mx', 'b@d.mx'],
      reply_to: 'ana@ejemplo.mx',
      subject: 'A',
    })
  })

  it('devuelve el motivo si Resend rechaza o no responde', async () => {
    const envio = {
      apiKey: 'k',
      remitente: 'c@d.mx',
      destino: 'a@d.mx',
      responderA: 'x@y.mx',
      correo: { asunto: 'A', texto: 'T' },
    }
    const rechazo = vi.fn(async () => new Response('dominio sin verificar', { status: 403 }))
    expect(await enviarConResend(envio, rechazo as unknown as typeof fetch)).toMatch(/403: dominio/)
    const caida = vi.fn(async () => {
      throw new Error('sin red')
    })
    expect(await enviarConResend(envio, caida as unknown as typeof fetch)).toMatch(/sin red/)
  })
})
