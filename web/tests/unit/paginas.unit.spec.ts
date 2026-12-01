import { describe, expect, it } from 'vitest'

import { DIRECCIONES_RESERVADAS, Paginas } from '@/collections/Paginas'
import { ligaDelPie, type PaginaBreve } from '@/lib/paginas-pie'

// INBAL-37: páginas de texto del sitio.
const paginas: PaginaBreve[] = [
  { slug: 'aviso-de-privacidad', titulo: 'Aviso de privacidad', publicada: true },
  { slug: 'aviso-legal', titulo: 'Aviso legal', publicada: false },
]

describe('ligaDelPie', () => {
  it('una liga a una página sin publicar queda como Próximamente', () => {
    expect(ligaDelPie({ href: '/aviso-legal', label: 'Aviso legal' }, paginas)).toEqual({
      href: null,
      label: 'Aviso legal',
    })
  })

  it('una liga a una página que todavía no existe también queda como Próximamente', () => {
    expect(ligaDelPie({ href: '/accesibilidad', label: 'Accesibilidad' }, paginas).href).toBeNull()
    expect(ligaDelPie({ href: '/aviso-legal', label: 'Aviso legal' }, []).href).toBeNull()
  })

  it('una liga a una página publicada o a otra sección se queda igual', () => {
    const aviso = { href: '/aviso-de-privacidad', label: 'Aviso de privacidad' }
    expect(ligaDelPie(aviso, paginas)).toEqual(aviso)
    for (const href of ['/obras', '/investigacion', '/obras/123', 'https://inba.gob.mx'])
      expect(ligaDelPie({ href, label: 'x' }, paginas).href).toBe(href)
  })

  it('una liga sin dirección que se llama como una página publicada apunta a ella', () => {
    expect(ligaDelPie({ href: null, label: 'AVISO DE PRIVACIDAD' }, paginas)).toEqual({
      href: '/aviso-de-privacidad',
      label: 'AVISO DE PRIVACIDAD',
    })
    // Si la página no está publicada, sigue sin liga.
    expect(ligaDelPie({ href: null, label: 'Aviso legal' }, paginas).href).toBeNull()
    expect(ligaDelPie({ href: null, label: 'Acerca del proyecto' }, paginas).href).toBeNull()
  })
})

describe('dirección de una página', () => {
  const campo = Paginas.fields.find((f) => 'name' in f && f.name === 'slug') as {
    validate: (v: unknown) => true | string
  }

  it('acepta minúsculas, números y guiones', () => {
    expect(campo.validate('aviso-de-privacidad')).toBe(true)
    expect(campo.validate('acerca2')).toBe(true)
  })

  it('rechaza mayúsculas, espacios, diagonales y secciones que ya existen', () => {
    for (const mal of ['Aviso', 'aviso de', '/aviso', 'aviso--legal', '-aviso', ''])
      expect(campo.validate(mal)).toMatch(/minúsculas/)
    for (const d of DIRECCIONES_RESERVADAS) expect(campo.validate(d)).toMatch(/ya es una sección/)
  })
})
