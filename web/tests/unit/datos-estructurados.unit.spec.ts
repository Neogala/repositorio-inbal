import { describe, expect, it } from 'vitest'

import {
  autoresJsonLd,
  fechaCreacion,
  jsonLdAcervo,
  jsonLdCuraduria,
  jsonLdListadoObras,
  jsonLdMigas,
  jsonLdObra,
  jsonLdSitio,
  nombreNatural,
  serializarJsonLd,
  vidaAutor,
  type ObraJsonLd,
} from '@/lib/datos-estructurados'

const SITIO = 'https://x.mx'

const obra: ObraJsonLd = {
  url: 'https://x.mx/obras/13061',
  titulo: 'Paisaje',
  autor: 'Izquierdo, María',
  autorVida: '1902-1955',
  anioInicio: 1932,
  anioFin: 1932,
  disciplina: 'Pintura',
  tecnica: 'Óleo sobre tela',
  altoCm: 60,
  anchoCm: 45.5,
  identificador: { etiqueta: 'No. SIGROPAM', valor: '13061' },
  derechos: 'autorizada',
  textoDerechos: 'Uso autorizado por el INBAL',
  imagen: { src: '/api/media/file/13061-ficha.webp' },
  museo: { nombre: 'Museo de Arte Moderno', url: 'https://x.mx/acervos/mam' },
}

describe('datos estructurados (INBAL-345)', () => {
  it('la ficha publica un VisualArtwork completo', () => {
    const d = jsonLdObra(obra, SITIO)
    expect(d).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'VisualArtwork',
      '@id': 'https://x.mx/obras/13061#obra',
      url: 'https://x.mx/obras/13061',
      name: 'Paisaje',
      identifier: { '@type': 'PropertyValue', propertyID: 'No. SIGROPAM', value: '13061' },
      creator: { '@type': 'Person', name: 'María Izquierdo', birthDate: '1902', deathDate: '1955' },
      dateCreated: '1932',
      artform: 'Pintura',
      artMedium: 'Óleo sobre tela',
      height: { '@type': 'QuantitativeValue', value: 60, unitCode: 'CMT' },
      width: { '@type': 'QuantitativeValue', value: 45.5, unitCode: 'CMT' },
      image: 'https://x.mx/api/media/file/13061-ficha.webp',
      license: 'https://x.mx/investigacion#licencias',
      copyrightNotice: 'Uso autorizado por el INBAL',
      holdingArchive: {
        '@type': 'Museum',
        name: 'Museo de Arte Moderno',
        url: 'https://x.mx/acervos/mam',
        parentOrganization: { '@type': 'GovernmentOrganization' },
      },
      isPartOf: { '@type': 'WebSite', '@id': 'https://x.mx/#sitio' },
    })
    expect(d).not.toHaveProperty('depth')
    expect(d).not.toHaveProperty('description')
  })

  it('sin imagen autorizada, sin autor identificado ni fecha clara, no inventa datos', () => {
    const d = jsonLdObra(
      { ...obra, imagen: null, autor: 'Autor no identificado', fechaAproximada: true, altoCm: null },
      SITIO,
    )
    expect(d).not.toHaveProperty('image')
    expect(d).not.toHaveProperty('creator')
    expect(d).not.toHaveProperty('dateCreated')
    expect(d).not.toHaveProperty('height')
    expect(JSON.stringify(d)).not.toContain('null')
  })

  it('la imagen solo va con derechos libres o autorizados', () => {
    expect(jsonLdObra({ ...obra, derechos: 'libre' }, SITIO)).toHaveProperty('image')
    const porConfirmar = jsonLdObra(
      { ...obra, derechos: 'por-confirmar', textoDerechos: 'Derechos reservados · consulta la política de uso' },
      SITIO,
    )
    expect(porConfirmar).not.toHaveProperty('image')
    expect(porConfirmar.copyrightNotice).toBe('Derechos reservados · consulta la política de uso')
  })

  it('varios autores van como varias personas, sin fechas de vida', () => {
    expect(autoresJsonLd('Anderson, Per; Flores, Demián', '1900-1990')).toEqual([
      { '@type': 'Person', name: 'Per Anderson' },
      { '@type': 'Person', name: 'Demián Flores' },
    ])
    expect(autoresJsonLd('Vlady', '1920-2005')).toEqual([
      { '@type': 'Person', name: 'Vlady', birthDate: '1920', deathDate: '2005' },
    ])
    expect(autoresJsonLd('Sin autor; Anónimo', null)).toEqual([])
    expect(nombreNatural('Posada, José Guadalupe')).toBe('José Guadalupe Posada')
  })

  it('solo interpreta vidas claras', () => {
    expect(vidaAutor('1949-')).toEqual({ nacimiento: '1949' })
    expect(vidaAutor('1854-1910')).toEqual({ nacimiento: '1854', muerte: '1910' })
    for (const v of ['activo en el siglo XX', 'ca. 1900-1950', '1950', '1990-1900', null])
      expect(vidaAutor(v)).toEqual({})
  })

  it('dateCreated con un año o un rango claro y posible', () => {
    const hoy = new Date('2026-11-25')
    expect(fechaCreacion({ anioInicio: 1932 }, hoy)).toBe('1932')
    expect(fechaCreacion({ anioInicio: 850, anioFin: 850 }, hoy)).toBe('0850')
    expect(fechaCreacion({ anioInicio: 1920, anioFin: 1925 }, hoy)).toBe('1920/1925')
    expect(fechaCreacion({ anioInicio: 1932, fechaAproximada: true }, hoy)).toBeNull()
    expect(fechaCreacion({ anioInicio: 1925, anioFin: 1920 }, hoy)).toBeNull()
    expect(fechaCreacion({ anioInicio: 1920, anioFin: 3000 }, hoy)).toBeNull()
    expect(fechaCreacion({ anioInicio: 0 }, hoy)).toBeNull()
    expect(fechaCreacion({ anioInicio: 3000 }, hoy)).toBeNull()
    expect(fechaCreacion({}, hoy)).toBeNull()
  })

  it('el JSON no puede cerrar el <script> y sigue siendo el mismo dato', () => {
    const d = { name: 'Fin </script><script>alert(1)</script> & <b>' + '\u2028' }
    const texto = serializarJsonLd(d)
    expect(texto).not.toMatch(/<|>/)
    expect(texto).not.toContain('\u2028')
    expect(JSON.parse(texto)).toEqual(d)
  })

  it('las migas replican las de la ficha; la última va sin enlace', () => {
    expect(
      jsonLdMigas([{ nombre: 'Inicio', ruta: '/' }, { nombre: 'Obras', ruta: '/obras' }, { nombre: 'Paisaje' }], SITIO),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://x.mx/' },
        { '@type': 'ListItem', position: 2, name: 'Obras', item: 'https://x.mx/obras' },
        { '@type': 'ListItem', position: 3, name: 'Paisaje' },
      ],
    })
  })

  it('el inicio publica WebSite con SearchAction hacia /obras?q=', () => {
    expect(jsonLdSitio(SITIO)).toMatchObject({
      '@type': 'WebSite',
      '@id': 'https://x.mx/#sitio',
      url: 'https://x.mx/',
      potentialAction: {
        '@type': 'SearchAction',
        target: 'https://x.mx/obras?q={search_term_string}',
        'query-input': 'required name=search_term_string',
      },
    })
    const listado = jsonLdListadoObras(SITIO, 'Explora')
    expect(listado).toMatchObject({ '@type': 'CollectionPage', url: 'https://x.mx/obras' })
    expect(listado).not.toHaveProperty('hasPart')
  })

  it('acervo y curaduría como CollectionPage', () => {
    const a = jsonLdAcervo(
      {
        url: 'https://x.mx/acervos/mam',
        nombre: 'Museo de Arte Moderno',
        semblanza: 'Fundado en 1964.',
        direccion: 'Paseo de la Reforma s/n',
        sitioWeb: 'https://mam.inba.gob.mx',
        imagen: '/api/media/file/mam.jpg',
      },
      SITIO,
    )
    expect(a).toMatchObject({
      '@type': 'CollectionPage',
      name: 'Museo de Arte Moderno',
      image: 'https://x.mx/api/media/file/mam.jpg',
      about: {
        '@type': 'Museum',
        address: 'Paseo de la Reforma s/n',
        sameAs: 'https://mam.inba.gob.mx',
      },
    })
    expect(
      (jsonLdAcervo({ url: 'u', nombre: 'n', sitioWeb: 'mam.inba.gob.mx' }, SITIO).about as object),
    ).not.toHaveProperty('sameAs')

    const c = jsonLdCuraduria(
      {
        url: 'https://x.mx/curadurias/paisaje',
        titulo: 'Paisaje',
        subtitulo: 'El paisaje como género',
        texto: 'Un recorrido por el paisaje.',
        curador: '',
        imagen: null,
        obras: [{ titulo: 'Valle de México', url: 'https://x.mx/obras/1' }],
      },
      SITIO,
    )
    expect(c).toMatchObject({
      '@type': 'CollectionPage',
      name: 'Paisaje',
      description: 'Un recorrido por el paisaje.',
      hasPart: [{ '@type': 'VisualArtwork', name: 'Valle de México', url: 'https://x.mx/obras/1' }],
    })
    expect(c).not.toHaveProperty('author')
    expect(c).not.toHaveProperty('image')
    expect(jsonLdCuraduria({ url: 'u', titulo: 't' }, SITIO)).not.toHaveProperty('hasPart')
    expect(jsonLdCuraduria({ url: 'u', titulo: 't', curador: 'Curaduría INBAL' }, SITIO).author).toEqual({
      '@type': 'Organization',
      name: 'Curaduría INBAL',
    })
    expect(jsonLdCuraduria({ url: 'u', titulo: 't', curador: 'Ana Garduño' }, SITIO).author).toEqual({
      '@type': 'Person',
      name: 'Ana Garduño',
    })
  })
})
