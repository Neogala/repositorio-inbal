import { existsSync } from 'fs'
import path from 'path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { avisarAlSitio } from '@/lib/avisar-sitio'
import { errorDeContrasena, LARGO_MINIMO_CONTRASENA } from '@/lib/contrasena'
import { footerNav, mainNav } from '@/lib/navigation'

describe('errorDeContrasena', () => {
  it('el mínimo es exacto: 11 caracteres no, 12 sí', () => {
    expect(LARGO_MINIMO_CONTRASENA).toBe(12)
    expect(errorDeContrasena('a'.repeat(11))).toMatch(/al menos 12 caracteres/)
    expect(errorDeContrasena('a'.repeat(12))).toBeNull()
  })

  it('cuenta los espacios como caracteres', () => {
    expect(errorDeContrasena(' '.repeat(12))).toBeNull()
  })

  it('sin contraseña en los datos (una edición sin cambiarla) no hay error', () => {
    for (const v of [undefined, null, 123456789012, {}]) expect(errorDeContrasena(v)).toBeNull()
  })

  it('la cadena vacía sí es una contraseña corta', () => {
    expect(errorDeContrasena('')).not.toBeNull()
  })
})

describe('navegación', () => {
  // Cada enlace del menú y del pie lleva a una página que existe.
  const existe = (href: string) =>
    existsSync(path.resolve('src/app/(frontend)', `.${href}`, 'page.tsx'))

  it('el menú principal solo enlaza páginas que existen', () => {
    for (const { href } of mainNav) expect(existe(href), href).toBe(true)
  })

  it('en el pie, los enlaces son internos y existen', () => {
    const enlaces = footerNav.flatMap((s) => s.links)
    for (const { href, label } of enlaces) {
      if (href === null) continue
      expect(href.startsWith('/'), label).toBe(true)
      // Las páginas de texto (INBAL-37) las atiende /[pagina]; se editan en el panel.
      const pagina = /^\/[a-z0-9-]+$/.test(href) && existe('/[pagina]')
      expect(existe(href) || pagina, href).toBe(true)
    }
  })

  it('no repite rutas en el menú principal', () => {
    const rutas = mainNav.map((l) => l.href)
    expect(new Set(rutas).size).toBe(rutas.length)
  })
})

describe('avisarAlSitio', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sin token no llama al sitio y explica cómo ver los cambios', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost:3000')
    vi.stubEnv('REVALIDAR_TOKEN', '')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await avisarAlSitio()
    expect(fetch).not.toHaveBeenCalled()
    expect(log.mock.calls[0][0]).toMatch(/Sin REVALIDAR_TOKEN/)
  })

  it('manda el token como Bearer a /api/revalidar', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://coleccion.test')
    vi.stubEnv('REVALIDAR_TOKEN', 'secreto')
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetch)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await avisarAlSitio()
    expect(fetch).toHaveBeenCalledWith('https://coleccion.test/api/revalidar', {
      method: 'POST',
      headers: { authorization: 'Bearer secreto' },
    })
    expect(log).toHaveBeenCalledWith('Sitio actualizado.')
  })

  it('informa el estado si el sitio rechaza el aviso', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://coleccion.test')
    vi.stubEnv('REVALIDAR_TOKEN', 'secreto')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await avisarAlSitio()
    expect(log.mock.calls[0][0]).toMatch(/^El sitio respondió 401\./)
  })

  it('si el sitio no está arriba no truena el script de importación', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost:3999')
    vi.stubEnv('REVALIDAR_TOKEN', 'secreto')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(avisarAlSitio()).resolves.toBeUndefined()
    expect(log.mock.calls[0][0]).toMatch(/No se pudo contactar http:\/\/localhost:3999/)
  })
})
