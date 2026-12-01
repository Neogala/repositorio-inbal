import { describe, expect, it } from 'vitest'

import { aDatosSitio, TEXTOS_SITIO } from '@/lib/textos-sitio'

describe('aDatosSitio', () => {
  // INBAL-300: la localización es interna salvo que el INBAL la encienda.
  it('la localización en la ficha va apagada salvo que se encienda', () => {
    expect(aDatosSitio({}).fichaLocalizacion).toBe(false)
    expect(aDatosSitio({ fichaLocalizacion: null }).fichaLocalizacion).toBe(false)
    expect(aDatosSitio({ fichaLocalizacion: true }).fichaLocalizacion).toBe(true)
  })

  it('sin datos usa los textos, el menú y el pie de fábrica', () => {
    const d = aDatosSitio({})
    expect(d.textos.accesosTitulo).toBe(TEXTOS_SITIO.accesosTitulo)
    expect(d.menu[0]).toEqual({ href: '/obras', label: 'Obras' })
    // Las de texto apuntan a /[pagina] (INBAL-37); el pie las deja en "Próximamente" sin publicar.
    expect(d.pie[1].links.find((l) => l.label === 'Acerca del proyecto')?.href).toBe(
      '/acerca-del-proyecto',
    )
    expect(d.pie[1].links.find((l) => l.label === 'Aviso legal')?.href).toBe('/aviso-legal')
    // INBAL-331: Investigación va en Explorar y Accesibilidad ya no está en el pie.
    expect(d.pie[0].links.map((l) => l.label)).toContain('Investigación')
    expect(d.pie[1].links.map((l) => l.label)).not.toContain('Investigación')
    expect(d.pie.flatMap((c) => c.links).some((l) => l.label === 'Accesibilidad')).toBe(false)
  })

  it('un campo vacío o con espacios no deja un hueco', () => {
    expect(aDatosSitio({ accesosTitulo: '   ' }).textos.accesosTitulo).toBe(
      TEXTOS_SITIO.accesosTitulo,
    )
  })

  it('usa lo capturado en el panel', () => {
    const d = aDatosSitio({
      accesosTitulo: 'Otro título',
      menu: [{ etiqueta: 'Museos', enlace: '/acervos' }],
      pieColumnas: [{ titulo: 'Más', enlaces: [{ etiqueta: 'Prensa', enlace: '' }] }],
    })
    expect(d.textos.accesosTitulo).toBe('Otro título')
    expect(d.menu).toEqual([{ href: '/acervos', label: 'Museos' }])
    expect(d.pie).toEqual([{ title: 'Más', links: [{ href: null, label: 'Prensa' }] }])
  })
})

// INBAL-282: imagen de encabezado y enlaces de Investigación.
describe('aDatosSitio en Investigación', () => {
  it('sin datos no hay imagen ni enlaces', () => {
    expect(aDatosSitio({}).investigacion).toEqual({ imagen: null, enlaces: [] })
  })

  it('toma la URL de la imagen poblada y descarta enlaces incompletos', () => {
    const d = aDatosSitio({
      investigacionImagen: { url: '/api/media/file/fondo.jpg' } as never,
      investigacionEnlaces: [
        { etiqueta: ' Guía ', enlace: ' https://gob.mx ', descripcion: null },
        { etiqueta: '', enlace: '/obras' },
      ] as never,
    })
    expect(d.investigacion.imagen).toBe('/api/media/file/fondo.jpg')
    expect(d.investigacion.enlaces).toEqual([
      { etiqueta: 'Guía', enlace: 'https://gob.mx', descripcion: '' },
    ])
  })

  it('una imagen sin poblar (solo el id) no es URL', () => {
    expect(aDatosSitio({ investigacionImagen: 5 }).investigacion.imagen).toBeNull()
  })
})
